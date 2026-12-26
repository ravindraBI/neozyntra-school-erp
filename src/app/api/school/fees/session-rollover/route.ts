import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { extractDateOnly } from "@/lib/auth/routing";
import { getTodayIstString } from "@/lib/attendance/format";
import { roundCurrency } from "@/lib/fees/calc";
import {
  isTuitionFeeHead,
  pickThirdChildWaiverTarget,
} from "@/lib/fees/family-policy";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";
import { normalizeFeePolicyConfig } from "@/types/fees";
import type { AcademicSessionRecord } from "@/types/school";

interface SessionRow {
  id: string;
  school_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  fee_rollover_completed_at: string | null;
  fee_rollover_by: string | null;
}

interface RawDueRow {
  id: string;
  student_id: string;
  fee_head_id: string;
  billing_period: string;
  base_amount: number;
  concession_amount: number;
  net_amount: number | null;
  paid_amount: number;
  status: string;
  remarks: string | null;
}

interface RawStudentRow {
  id: string;
  family_id: string | null;
  full_name: string;
  admission_no: string;
  status: string;
}

interface RawFamilyRow {
  id: string;
  family_code: string;
  father_name: string;
  primary_phone: string;
  village: string | null;
  old_fees_arrears: number;
  old_arrears_paid: number;
}

interface RolloverFamilyEntry {
  family_id: string;
  family_code: string;
  father_name: string;
  primary_phone: string;
  village: string | null;
  current_old_arrears: number;
  carry_forward_amount: number;
  new_old_arrears: number;
  students_count: number;
  student_names: string[];
  dues_rows_count: number;
  dues: {
    id: string;
    balance: number;
    prev_status: string;
    prev_remarks: string | null;
  }[];
}

interface RolloverUnlinkedEntry {
  student_id: string;
  full_name: string;
  admission_no: string;
  pending_amount: number;
  dues_rows_count: number;
}

interface RolloverPlanResult {
  ok: true;
  session: SessionRow;
  alreadyCompleted: boolean;
  rolledOverByName: string | null;
  roundingTolerance: number;
  autoWaiveThirdChild: boolean;
  familiesAffected: RolloverFamilyEntry[];
  unlinkedStudents: RolloverUnlinkedEntry[];
  totalCarryForwardAmount: number;
  totalDuesRowsToClose: number;
  unlinkedTotalAmount: number;
}

async function computeRolloverPlan(params: {
  supabaseAdmin: ReturnType<typeof createAdminClient>;
  schoolId: string;
  sourceSessionId: string;
}): Promise<RolloverPlanResult | { ok: false; status: number; error: string }> {
  const { supabaseAdmin, schoolId, sourceSessionId } = params;

  const { data: sessionRow, error: sessionErr } = await supabaseAdmin
    .from("academic_sessions")
    .select(
      "id, school_id, name, start_date, end_date, is_current, fee_rollover_completed_at, fee_rollover_by"
    )
    .eq("id", sourceSessionId)
    .eq("school_id", schoolId)
    .maybeSingle<SessionRow>();

  if (sessionErr) {
    return {
      ok: false,
      status: 500,
      error: `Failed to verify academic session: ${sessionErr.message}`,
    };
  }
  if (!sessionRow) {
    return {
      ok: false,
      status: 404,
      error: "Selected academic session not found in your school.",
    };
  }

  let rolledOverByName: string | null = null;
  if (sessionRow.fee_rollover_by) {
    const { data: actor } = await supabaseAdmin
      .from("user_profiles")
      .select("full_name")
      .eq("id", sessionRow.fee_rollover_by)
      .eq("school_id", schoolId)
      .maybeSingle<{ full_name: string }>();
    rolledOverByName = actor?.full_name ?? null;
  }

  const [
    settingsRes,
    classesRes,
    headsRes,
    enrollRes,
    familiesRes,
    studentsRes,
    duesRes,
  ] = await Promise.all([
    supabaseAdmin
      .from("school_settings")
      .select("fee_config")
      .eq("school_id", schoolId)
      .maybeSingle<{ fee_config: Record<string, unknown> | null }>(),
    supabaseAdmin
      .from("classes")
      .select("id, name, display_order")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string; display_order: number }[]>(),
    supabaseAdmin
      .from("fee_heads")
      .select("id, name, code")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string; code: string | null }[]>(),
    supabaseAdmin
      .from("student_enrollments")
      .select("student_id, class_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sourceSessionId)
      .returns<{ student_id: string; class_id: string }[]>(),
    supabaseAdmin
      .from("families")
      .select(
        "id, family_code, father_name, primary_phone, village, old_fees_arrears, old_arrears_paid"
      )
      .eq("school_id", schoolId)
      .returns<RawFamilyRow[]>(),
    supabaseAdmin
      .from("students")
      .select("id, family_id, full_name, admission_no, status")
      .eq("school_id", schoolId)
      .returns<RawStudentRow[]>(),
    supabaseAdmin
      .from("student_fee_dues")
      .select(
        "id, student_id, fee_head_id, billing_period, base_amount, concession_amount, net_amount, paid_amount, status, remarks"
      )
      .eq("school_id", schoolId)
      .eq("academic_session_id", sourceSessionId)
      .in("status", ["unpaid", "partial"])
      .returns<RawDueRow[]>(),
  ]);

  const firstErr =
    settingsRes.error ||
    classesRes.error ||
    headsRes.error ||
    enrollRes.error ||
    familiesRes.error ||
    studentsRes.error ||
    duesRes.error;
  if (firstErr) {
    return {
      ok: false,
      status: 500,
      error: `Failed to compute rollover preview: ${firstErr.message}`,
    };
  }

  const feeConfig = normalizeFeePolicyConfig(settingsRes.data?.fee_config);
  const tolerance = Math.max(0, Number(feeConfig.roundingTolerance) || 0);

  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const headMap = new Map((headsRes.data ?? []).map((h) => [h.id, h]));
  const familyMap = new Map((familiesRes.data ?? []).map((f) => [f.id, f]));
  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));

  const enrollClassByStudent = new Map<string, string>();
  for (const e of enrollRes.data ?? []) {
    enrollClassByStudent.set(e.student_id, e.class_id);
  }

  // Group all pending dues by student_id
  const duesByStudent = new Map<string, RawDueRow[]>();
  for (const d of duesRes.data ?? []) {
    const arr = duesByStudent.get(d.student_id) ?? [];
    arr.push(d);
    duesByStudent.set(d.student_id, arr);
  }

  // Determine 3rd-child auto-waived students (matching family-ledger-server.ts)
  const waivedStudentIds = new Set<string>();
  if (feeConfig.autoWaiveThirdChild) {
    const activeByFamily = new Map<string, RawStudentRow[]>();
    for (const st of studentsRes.data ?? []) {
      if (st.status !== "active" || !st.family_id) continue;
      const arr = activeByFamily.get(st.family_id) ?? [];
      arr.push(st);
      activeByFamily.set(st.family_id, arr);
    }
    for (const [, kids] of activeByFamily.entries()) {
      if (kids.length < 3) continue;
      const candidates = kids.map((k) => {
        const cid = enrollClassByStudent.get(k.id);
        const cls = cid ? classMap.get(cid) : undefined;
        let tuitionTotal = 0;
        let duesTotal = 0;
        for (const d of duesByStudent.get(k.id) ?? []) {
          const net =
            d.net_amount !== null && d.net_amount !== undefined
              ? Number(d.net_amount)
              : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
          duesTotal = roundCurrency(duesTotal + net);
          const head = headMap.get(d.fee_head_id);
          if (isTuitionFeeHead(head?.name, head?.code)) {
            tuitionTotal = roundCurrency(tuitionTotal + net);
          }
        }
        return {
          student_id: k.id,
          class_name: cls?.name ?? "Unassigned",
          display_order: cls?.display_order ?? 999,
          tuition_total: tuitionTotal,
          dues_total: duesTotal,
        };
      });
      const target = pickThirdChildWaiverTarget(candidates, feeConfig);
      if (target) waivedStudentIds.add(target.student_id);
    }
  }

  const familyAgg = new Map<
    string,
    {
      carryForward: number;
      studentIds: Set<string>;
      studentNames: Set<string>;
      dues: RolloverFamilyEntry["dues"];
    }
  >();
  const unlinkedAgg = new Map<
    string,
    { pending: number; duesCount: number }
  >();

  for (const d of duesRes.data ?? []) {
    const st = studentMap.get(d.student_id);
    if (!st) continue;

    // Respect 3rd-child auto-waiver policy so waived tuition is never turned into arrears
    const head = headMap.get(d.fee_head_id);
    if (
      waivedStudentIds.has(st.id) &&
      isTuitionFeeHead(head?.name, head?.code)
    ) {
      continue;
    }

    const net =
      d.net_amount !== null && d.net_amount !== undefined
        ? Number(d.net_amount)
        : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
    const paid = Number(d.paid_amount) || 0;
    const balance = Math.max(0, roundCurrency(net - paid));
    if (balance <= 0.004) continue;

    const fam = st.family_id ? familyMap.get(st.family_id) : undefined;
    if (!fam) {
      const prev = unlinkedAgg.get(st.id) ?? { pending: 0, duesCount: 0 };
      prev.pending = roundCurrency(prev.pending + balance);
      prev.duesCount += 1;
      unlinkedAgg.set(st.id, prev);
      continue;
    }

    const entry = familyAgg.get(fam.id) ?? {
      carryForward: 0,
      studentIds: new Set<string>(),
      studentNames: new Set<string>(),
      dues: [],
    };
    entry.carryForward = roundCurrency(entry.carryForward + balance);
    entry.studentIds.add(st.id);
    entry.studentNames.add(st.full_name);
    entry.dues.push({
      id: d.id,
      balance,
      prev_status: d.status,
      prev_remarks: d.remarks,
    });
    familyAgg.set(fam.id, entry);
  }

  const familiesAffected: RolloverFamilyEntry[] = [];
  let totalCarryForwardAmount = 0;
  let totalDuesRowsToClose = 0;

  for (const [famId, agg] of familyAgg.entries()) {
    // Strictly ignore net balances <= roundingTolerance
    if (agg.carryForward <= tolerance) continue;
    const fam = familyMap.get(famId);
    if (!fam) continue;
    const currentOld = Math.max(
      0,
      roundCurrency(Number(fam.old_fees_arrears) || 0)
    );
    const newOld = roundCurrency(currentOld + agg.carryForward);

    totalCarryForwardAmount = roundCurrency(
      totalCarryForwardAmount + agg.carryForward
    );
    totalDuesRowsToClose += agg.dues.length;

    familiesAffected.push({
      family_id: fam.id,
      family_code: fam.family_code,
      father_name: fam.father_name,
      primary_phone: fam.primary_phone,
      village: fam.village,
      current_old_arrears: currentOld,
      carry_forward_amount: agg.carryForward,
      new_old_arrears: newOld,
      students_count: agg.studentIds.size,
      student_names: Array.from(agg.studentNames),
      dues_rows_count: agg.dues.length,
      dues: agg.dues,
    });
  }

  familiesAffected.sort((a, b) => {
    if (b.carry_forward_amount !== a.carry_forward_amount) {
      return b.carry_forward_amount - a.carry_forward_amount;
    }
    return a.father_name.localeCompare(b.father_name);
  });

  const unlinkedStudents: RolloverUnlinkedEntry[] = [];
  let unlinkedTotalAmount = 0;
  for (const [sid, agg] of unlinkedAgg.entries()) {
    if (agg.pending <= tolerance) continue;
    const st = studentMap.get(sid);
    if (!st) continue;
    unlinkedTotalAmount = roundCurrency(unlinkedTotalAmount + agg.pending);
    unlinkedStudents.push({
      student_id: sid,
      full_name: st.full_name,
      admission_no: st.admission_no,
      pending_amount: agg.pending,
      dues_rows_count: agg.duesCount,
    });
  }

  unlinkedStudents.sort((a, b) => b.pending_amount - a.pending_amount);

  return {
    ok: true,
    session: {
      ...sessionRow,
      start_date: extractDateOnly(sessionRow.start_date) ?? sessionRow.start_date,
      end_date: extractDateOnly(sessionRow.end_date) ?? sessionRow.end_date,
    },
    alreadyCompleted: Boolean(sessionRow.fee_rollover_completed_at),
    rolledOverByName,
    roundingTolerance: tolerance,
    autoWaiveThirdChild: feeConfig.autoWaiveThirdChild,
    familiesAffected,
    unlinkedStudents,
    totalCarryForwardAmount,
    totalDuesRowsToClose,
    unlinkedTotalAmount,
  };
}

/**
 * GET /api/school/fees/session-rollover?sourceSessionId=...
 * Dry-run preview strictly for school_admin. NEVER mutates database state.
 */
export async function GET(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const sourceSessionId = (searchParams.get("sourceSessionId") ?? "").trim();

  if (!isValidUuid(sourceSessionId)) {
    return NextResponse.json(
      { error: "Please select a valid closing academic session." },
      { status: 400 }
    );
  }

  const supabaseAdmin = createAdminClient();
  const plan = await computeRolloverPlan({
    supabaseAdmin,
    schoolId: auth.school.id,
    sourceSessionId,
  });

  if (!plan.ok) {
    return NextResponse.json({ error: plan.error }, { status: plan.status });
  }

  const previewFamilies = plan.familiesAffected.map((f) => ({
    family_id: f.family_id,
    family_code: f.family_code,
    father_name: f.father_name,
    primary_phone: f.primary_phone,
    village: f.village,
    current_old_arrears: f.current_old_arrears,
    carry_forward_amount: f.carry_forward_amount,
    new_old_arrears: f.new_old_arrears,
    students_count: f.students_count,
    student_names: f.student_names,
    dues_rows_count: f.dues_rows_count,
  }));

  return NextResponse.json(
    {
      sourceSession: {
        ...plan.session,
        rolled_over_by_name: plan.rolledOverByName,
      },
      alreadyCompleted: plan.alreadyCompleted,
      roundingTolerance: plan.roundingTolerance,
      autoWaiveThirdChild: plan.autoWaiveThirdChild,
      summary: {
        totalFamiliesAffected: plan.familiesAffected.length,
        totalCarryForwardAmount: plan.totalCarryForwardAmount,
        totalDuesRowsToClose: plan.totalDuesRowsToClose,
        unlinkedStudentsCount: plan.unlinkedStudents.length,
        unlinkedAmount: plan.unlinkedTotalAmount,
      },
      families: previewFamilies,
      unlinkedStudents: plan.unlinkedStudents,
    },
    {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    }
  );
}

/**
 * POST /api/school/fees/session-rollover
 * Executes idempotent, single-shot end-of-year fee rollover into families.old_fees_arrears.
 */
export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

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
  const sourceSessionId = String(body.sourceSessionId ?? "").trim();
  const confirm = body.confirm === true;
  const confirmationText =
    typeof body.confirmationText === "string"
      ? body.confirmationText.trim()
      : null;

  if (!isValidUuid(sourceSessionId)) {
    return NextResponse.json(
      { error: "Valid sourceSessionId is required." },
      { status: 400 }
    );
  }
  if (!confirm) {
    return NextResponse.json(
      { error: "Explicit confirmation (confirm: true) is required." },
      { status: 400 }
    );
  }
  if (confirmationText !== null && confirmationText !== "ROLLOVER") {
    return NextResponse.json(
      { error: 'Please type "ROLLOVER" exactly to confirm execution.' },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const supabaseAdmin = createAdminClient();

  const plan = await computeRolloverPlan({
    supabaseAdmin,
    schoolId,
    sourceSessionId,
  });
  if (!plan.ok) {
    return NextResponse.json({ error: plan.error }, { status: plan.status });
  }

  if (plan.alreadyCompleted) {
    return NextResponse.json(
      {
        error: `Fee rollover for session "${plan.session.name}" was already completed on ${plan.session.fee_rollover_completed_at}. Duplicate rollover is blocked.`,
        alreadyCompleted: true,
        completedAt: plan.session.fee_rollover_completed_at,
      },
      { status: 409 }
    );
  }

  if (plan.familiesAffected.length === 0) {
    return NextResponse.json(
      {
        error:
          "No families have pending unpaid dues above the rounding tolerance for this session.",
      },
      { status: 400 }
    );
  }

  // Atomic lock claim: only ONE concurrent request can set fee_rollover_completed_at from NULL
  const completedAt = new Date().toISOString();
  const { data: lockedSession, error: lockErr } = await supabaseAdmin
    .from("academic_sessions")
    .update({
      fee_rollover_completed_at: completedAt,
      fee_rollover_by: auth.profile.id,
    })
    .eq("id", sourceSessionId)
    .eq("school_id", schoolId)
    .is("fee_rollover_completed_at", null)
    .select("id")
    .maybeSingle<{ id: string }>();

  if (lockErr) {
    return NextResponse.json(
      { error: `Failed to lock session for rollover: ${lockErr.message}` },
      { status: 500 }
    );
  }
  if (!lockedSession) {
    return NextResponse.json(
      {
        error:
          "Fee rollover for this session has already been executed or is currently in progress.",
        alreadyCompleted: true,
      },
      { status: 409 }
    );
  }

  const todayIst = getTodayIstString();
  const updatedFamiliesUndo: { family_id: string; previous_old_arrears: number }[] = [];
  let duesClosedCount = 0;

  try {
    // 1. Add closing session unpaid balances to each affected family's old_fees_arrears
    for (const fam of plan.familiesAffected) {
      const { error: famUpdErr } = await supabaseAdmin
        .from("families")
        .update({ old_fees_arrears: fam.new_old_arrears })
        .eq("id", fam.family_id)
        .eq("school_id", schoolId);

      if (famUpdErr) {
        throw new Error(
          `Failed to update arrears for family ${fam.family_code}: ${famUpdErr.message}`
        );
      }
      updatedFamiliesUndo.push({
        family_id: fam.family_id,
        previous_old_arrears: fam.current_old_arrears,
      });
    }

    // 2. Mark closing student_fee_dues rows as closed ('waived' complies with DB CHECK constraint)
    //    while preserving paid_amount, base_amount, and full audit remark.
    const allDueUpdates = plan.familiesAffected.flatMap((f) => f.dues);
    for (let i = 0; i < allDueUpdates.length; i += 25) {
      const chunk = allDueUpdates.slice(i, i + 25);
      await Promise.all(
        chunk.map(async (due) => {
          const note = `[Rolled Over ₹${due.balance.toFixed(2)} to Old Arrears on ${todayIst} | Session: ${plan.session.name} | prev: ${due.prev_status}]`;
          const nextRemarks = due.prev_remarks
            ? `${due.prev_remarks} ${note}`.slice(0, 500)
            : note;
          const { error: dueErr } = await supabaseAdmin
            .from("student_fee_dues")
            .update({
              status: "waived",
              remarks: nextRemarks,
              updated_at: completedAt,
            })
            .eq("id", due.id)
            .eq("school_id", schoolId);
          if (dueErr) {
            throw new Error(
              `Failed to close rolled-over due ${due.id}: ${dueErr.message}`
            );
          }
          duesClosedCount += 1;
        })
      );
    }
  } catch (err) {
    // Compensating rollback of family arrears and session lock if family step failed
    if (duesClosedCount === 0) {
      for (const u of updatedFamiliesUndo) {
        await supabaseAdmin
          .from("families")
          .update({ old_fees_arrears: u.previous_old_arrears })
          .eq("id", u.family_id)
          .eq("school_id", schoolId);
      }
      await supabaseAdmin
        .from("academic_sessions")
        .update({
          fee_rollover_completed_at: null,
          fee_rollover_by: null,
        })
        .eq("id", sourceSessionId)
        .eq("school_id", schoolId);
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Fee rollover failed: ${err.message}`
            : "Unexpected error during fee rollover.",
      },
      { status: 500 }
    );
  }

  // 3. Detailed immutable audit log
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "SESSION_FEE_ROLLOVER",
    entity_type: "academic_session",
    details: {
      source_session_id: sourceSessionId,
      source_session_name: plan.session.name,
      completed_at: completedAt,
      rounding_tolerance: plan.roundingTolerance,
      auto_waive_third_child: plan.autoWaiveThirdChild,
      families_affected: plan.familiesAffected.length,
      total_carry_forward_amount: plan.totalCarryForwardAmount,
      dues_rows_closed: duesClosedCount,
      unlinked_students_skipped: plan.unlinkedStudents.length,
      unlinked_amount_skipped: plan.unlinkedTotalAmount,
      top_families: plan.familiesAffected.slice(0, 20).map((f) => ({
        family_code: f.family_code,
        father_name: f.father_name,
        previous_old_arrears: f.current_old_arrears,
        carry_forward: f.carry_forward_amount,
        new_old_arrears: f.new_old_arrears,
      })),
    },
  });

  // Return fresh sessions list so UI context stays synced without reload
  const { data: sessionsRows } = await supabaseAdmin
    .from("academic_sessions")
    .select(
      "id, school_id, name, start_date, end_date, is_current, fee_rollover_completed_at, fee_rollover_by, created_at"
    )
    .eq("school_id", schoolId)
    .order("start_date", { ascending: false })
    .order("created_at", { ascending: false })
    .returns<AcademicSessionRecord[]>();

  const normalizedSessions = (sessionsRows ?? []).map((row) => ({
    ...row,
    start_date: extractDateOnly(row.start_date) ?? row.start_date,
    end_date: extractDateOnly(row.end_date) ?? row.end_date,
  }));

  return NextResponse.json(
    {
      success: true,
      sourceSessionId,
      sourceSessionName: plan.session.name,
      completedAt,
      familiesAffected: plan.familiesAffected.length,
      totalCarryForwardAmount: plan.totalCarryForwardAmount,
      duesClosed: duesClosedCount,
      unlinkedSkippedCount: plan.unlinkedStudents.length,
      unlinkedAmountSkipped: plan.unlinkedTotalAmount,
      sessions: normalizedSessions,
    },
    { status: 200 }
  );
}
