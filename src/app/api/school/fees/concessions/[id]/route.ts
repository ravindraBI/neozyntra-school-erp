import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { recalculateStudentUnpaidDues } from "@/lib/fees/dues-sync";
import { isConcessionType } from "@/types/fees";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { FeeConcessionRecord } from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid concession ID." },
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

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const schoolId = auth.school.id;

  const { data: existing, error: fetchErr } = await auth.supabase
    .from("fee_concessions")
    .select(
      "id, school_id, academic_session_id, student_id, fee_head_id, concession_type, value, reason, approved_by, is_active, created_at"
    )
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<FeeConcessionRecord>();

  if (fetchErr || !existing) {
    return NextResponse.json(
      { error: "Fee concession not found." },
      { status: 404 }
    );
  }

  const updates: Record<string, unknown> = {};
  const effectiveType =
    "concession_type" in body && isConcessionType(body.concession_type)
      ? body.concession_type
      : existing.concession_type;

  if ("concession_type" in body && body.concession_type !== undefined) {
    if (!isConcessionType(body.concession_type)) {
      return NextResponse.json(
        { error: "Concession type must be 'fixed' or 'percentage'." },
        { status: 400 }
      );
    }
    updates.concession_type = body.concession_type;
  }

  if ("value" in body && body.value !== undefined) {
    const val = Number(body.value);
    if (!Number.isFinite(val) || val <= 0) {
      return NextResponse.json(
        { error: "Concession value must be greater than 0." },
        { status: 400 }
      );
    }
    if (effectiveType === "percentage" && val > 100) {
      return NextResponse.json(
        { error: "Percentage concession cannot exceed 100%." },
        { status: 400 }
      );
    }
    updates.value = Math.round(val * 100) / 100;
  }

  if ("reason" in body && body.reason !== undefined) {
    const reason = String(body.reason).trim();
    if (reason.length < 2 || reason.length > 160) {
      return NextResponse.json(
        { error: "Reason must be 2-160 characters." },
        { status: 400 }
      );
    }
    updates.reason = reason;
  }

  if ("is_active" in body && body.is_active !== undefined) {
    updates.is_active = Boolean(body.is_active);
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: "No valid fields provided." },
      { status: 400 }
    );
  }

  const { data: updated, error: updErr } = await auth.supabase
    .from("fee_concessions")
    .update(updates)
    .eq("id", id)
    .eq("school_id", schoolId)
    .select(
      "id, school_id, academic_session_id, student_id, fee_head_id, concession_type, value, reason, approved_by, is_active, created_at"
    )
    .single<FeeConcessionRecord>();

  if (updErr || !updated) {
    return NextResponse.json(
      { error: `Failed to update concession: ${updErr?.message ?? "Unknown"}` },
      { status: 500 }
    );
  }

  let recalculatedDues = 0;
  if (body.applyToUnpaidDues === true) {
    const syncRes = await recalculateStudentUnpaidDues(
      auth.supabase,
      schoolId,
      existing.academic_session_id,
      existing.student_id
    );
    recalculatedDues = syncRes.updatedCount;
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "FEE_CONCESSION_SAVED",
    entity_type: "fee_concession",
    details: {
      concession_id: updated.id,
      student_id: updated.student_id,
      is_active: updated.is_active,
      concession_type: updated.concession_type,
      value: Number(updated.value),
      reason: updated.reason,
      recalculated_unpaid_dues: recalculatedDues,
    },
  });

  return NextResponse.json(
    { concession: { ...updated, value: Number(updated.value) }, recalculatedDues },
    { status: 200 }
  );
}

export async function DELETE(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid concession ID." },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(request.url);
  const applyToUnpaid = searchParams.get("applyToUnpaidDues") === "true";

  const { data: deleted, error } = await auth.supabase
    .from("fee_concessions")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id, student_id, academic_session_id")
    .maybeSingle<{
      id: string;
      student_id: string;
      academic_session_id: string;
    }>();

  if (error) {
    return NextResponse.json(
      { error: `Failed to delete concession: ${error.message}` },
      { status: 500 }
    );
  }
  if (!deleted) {
    return NextResponse.json(
      { error: "Fee concession not found." },
      { status: 404 }
    );
  }

  let recalculatedDues = 0;
  if (applyToUnpaid) {
    const syncRes = await recalculateStudentUnpaidDues(
      auth.supabase,
      auth.school.id,
      deleted.academic_session_id,
      deleted.student_id
    );
    recalculatedDues = syncRes.updatedCount;
  }

  return NextResponse.json(
    { success: true, id, recalculatedDues },
    { status: 200 }
  );
}
