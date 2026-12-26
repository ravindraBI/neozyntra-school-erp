import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { extractDateOnly } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateUpdateSessionPayload } from "@/lib/school/validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { AcademicSessionRecord } from "@/types/school";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid session ID format." },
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

  const validation = validateUpdateSessionPayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const updates = validation.data;
  const schoolId = auth.school.id;
  const supabaseAdmin = createAdminClient();

  const { data: existing, error: fetchError } = await supabaseAdmin
    .from("academic_sessions")
    .select("id, school_id, name, start_date, end_date, is_current, fee_rollover_completed_at, fee_rollover_by, created_at")
    .eq("id", id)
    .maybeSingle<AcademicSessionRecord>();

  if (fetchError) {
    return NextResponse.json(
      { error: `Failed to verify academic session: ${fetchError.message}` },
      { status: 500 }
    );
  }

  if (!existing) {
    return NextResponse.json(
      { error: "Academic session not found." },
      { status: 404 }
    );
  }

  if (existing.school_id !== schoolId) {
    return NextResponse.json(
      { error: "Forbidden. Session does not belong to your school." },
      { status: 403 }
    );
  }

  const effectiveStart =
    updates.start_date ?? extractDateOnly(existing.start_date) ?? existing.start_date;
  const effectiveEnd =
    updates.end_date ?? extractDateOnly(existing.end_date) ?? existing.end_date;

  if (effectiveEnd <= effectiveStart) {
    return NextResponse.json(
      { error: "Session end date must be after start date." },
      { status: 400 }
    );
  }

  const { data: updated, error: updateError } = await supabaseAdmin
    .from("academic_sessions")
    .update(updates)
    .eq("id", id)
    .eq("school_id", schoolId)
    .select("id, school_id, name, start_date, end_date, is_current, fee_rollover_completed_at, fee_rollover_by, created_at")
    .single<AcademicSessionRecord>();

  if (updateError || !updated) {
    return NextResponse.json(
      {
        error: `Failed to update academic session: ${
          updateError?.message ?? "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }

  if (updates.is_current === true) {
    const { error: resetError } = await supabaseAdmin
      .from("academic_sessions")
      .update({ is_current: false })
      .eq("school_id", schoolId)
      .neq("id", id);

    if (resetError) {
      return NextResponse.json(
        {
          error: `Session activated, but failed to unset other current sessions: ${resetError.message}`,
        },
        { status: 500 }
      );
    }
  }

  const { data: allSessions, error: listError } = await supabaseAdmin
    .from("academic_sessions")
    .select("id, school_id, name, start_date, end_date, is_current, fee_rollover_completed_at, fee_rollover_by, created_at")
    .eq("school_id", schoolId)
    .order("start_date", { ascending: false })
    .order("created_at", { ascending: false })
    .returns<AcademicSessionRecord[]>();

  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action:
      updates.is_current === true
        ? "CURRENT_SESSION_SWITCHED"
        : "ACADEMIC_SESSION_UPDATED",
    entity_type: "academic_session",
    details: {
      session_id: updated.id,
      session_name: updated.name,
      before: {
        name: existing.name,
        start_date: existing.start_date,
        end_date: existing.end_date,
        is_current: existing.is_current,
      },
      after: {
        name: updated.name,
        start_date: updated.start_date,
        end_date: updated.end_date,
        is_current: updated.is_current,
      },
    },
  });

  const normalizeSession = (row: AcademicSessionRecord): AcademicSessionRecord => ({
    ...row,
    start_date: extractDateOnly(row.start_date) ?? row.start_date,
    end_date: extractDateOnly(row.end_date) ?? row.end_date,
  });

  return NextResponse.json(
    {
      session: normalizeSession(updated),
      sessions: listError
        ? undefined
        : (allSessions ?? []).map(normalizeSession),
      ...(auditError
        ? {
            auditWarning: `Session updated, but audit log write failed: ${auditError.message}`,
          }
        : {}),
    },
    { status: 200 }
  );
}
