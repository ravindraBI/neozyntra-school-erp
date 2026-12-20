import { NextResponse } from "next/server";
import { requireSuperAdminApi } from "@/lib/auth/require-super-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { type RawSchoolRecord } from "@/lib/super-admin/schools-data";
import {
  isValidUuid,
  validateUpdateSchoolPayload,
} from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSuperAdminApi();
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid school ID format." },
      { status: 400 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const validation = validateUpdateSchoolPayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const updates = validation.data;
  const supabaseAdmin = createAdminClient();

  const { data: existing, error: fetchError } = await supabaseAdmin
    .from("schools")
    .select(
      "id, school_code, name, logo_url, address, phone, email, plan_type, max_students, subscription_status, valid_until, created_at, updated_at"
    )
    .eq("id", id)
    .maybeSingle<RawSchoolRecord>();

  if (fetchError) {
    return NextResponse.json(
      { error: `Failed to fetch school record: ${fetchError.message}` },
      { status: 500 }
    );
  }

  if (!existing) {
    return NextResponse.json({ error: "School not found." }, { status: 404 });
  }

  const { data: updated, error: updateError } = await supabaseAdmin
    .from("schools")
    .update({
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(
      "id, school_code, name, logo_url, address, phone, email, plan_type, max_students, subscription_status, valid_until, created_at, updated_at"
    )
    .single<RawSchoolRecord>();

  if (updateError || !updated) {
    return NextResponse.json(
      {
        error: `Failed to update school: ${
          updateError?.message ?? "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }

  const changedFields: string[] = [];
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};

  for (const key of Object.keys(updates) as (keyof typeof updates)[]) {
    if (existing[key] !== updated[key]) {
      changedFields.push(key);
      before[key] = existing[key];
      after[key] = updated[key];
    }
  }

  const statusChanged =
    "subscription_status" in updates &&
    existing.subscription_status !== updated.subscription_status;

  const action = statusChanged
    ? "SUBSCRIPTION_STATUS_CHANGED"
    : "SCHOOL_UPDATED";

  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: id,
    user_id: auth.user.id,
    action,
    entity_type: "school",
    details: {
      school_code: updated.school_code,
      school_name: updated.name,
      changed_fields: changedFields,
      before,
      after,
    },
  });

  return NextResponse.json(
    {
      school: updated,
      action,
      ...(auditError
        ? {
            auditWarning: `School updated, but writing the audit log failed: ${auditError.message}`,
          }
        : {}),
    },
    { status: 200 }
  );
}
