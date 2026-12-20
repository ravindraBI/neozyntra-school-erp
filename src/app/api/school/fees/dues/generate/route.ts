import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import {
  computeConcessionAmount,
  roundCurrency,
  type ConcessionRule,
} from "@/lib/fees/calc";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";

const FEE_ROLES = ["school_admin", "accountant"] as const;
const INSERT_CHUNK_SIZE = 200;

export async function POST(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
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
  const billingPeriod = String(body.billing_period ?? "").trim();
  const dueDate = String(body.due_date ?? "").trim();
  const feeHeadIdRaw = String(body.fee_head_id ?? "").trim();
  const previewOnly = Boolean(body.previewOnly);
  const rawClassIds = Array.isArray(body.class_ids) ? body.class_ids : [];
  const requestedClassIds = rawClassIds
    .map((id) => String(id).trim())
    .filter((id) => isValidUuid(id));

  if (billingPeriod.length < 2 || billingPeriod.length > 40) {
    return NextResponse.json(
      {
        error:
          "Billing period must be between 2 and 40 characters (e.g. 'Apr 2026').",
      },
      { status: 400 }
    );
  }

  if (!isValidIsoDate(dueDate)) {
    return NextResponse.json(
      { error: "Due date must be a valid YYYY-MM-DD date." },
      { status: 400 }
    );
  }

  if (feeHeadIdRaw && !isValidUuid(feeHeadIdRaw)) {
    return NextResponse.json({ error: "Invalid fee_head_id." }, { status: 400 });
  }

  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    body.academic_session_id ? String(body.academic_session_id) : null
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      {
        error:
          sessionRes.error ??
          "No active academic session found. Select a session first.",
      },
      { status: 400 }
    );
  }
  const sessionId = sessionRes.session.id;

  // Determine target classes (empty array => all active classes in school).
  let classesQuery = auth.supabase
    .from("classes")
    .select("id")
    .eq("school_id", schoolId)
    .eq("is_active", true);

  if (requestedClassIds.length > 0) {
    classesQuery = classesQuery.in("id", requestedClassIds);
  }

  const [classesRes, headsRes, structuresRes, enrollmentsRes, concessionsRes, existingDuesRes] =
    await Promise.all([
      classesQuery.returns<{ id: string }[]>(),
      auth.supabase
        .from("fee_heads")
        .select("id, is_optional, is_active")
        .eq("school_id", schoolId)
        .returns<{ id: string; is_optional: boolean; is_active: boolean }[]>(),
      auth.supabase
        .from("fee_structures")
        .select("class_id, fee_head_id, amount, is_active")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .eq("is_active", true)
        .returns<
          {
            class_id: string;
            fee_head_id: string;
            amount: number;
            is_active: boolean;
          }[]
        >(),
      auth.supabase
        .from("student_enrollments")
        .select("student_id, class_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .eq("enrollment_status", "active")
        .returns<{ student_id: string; class_id: string }[]>(),
      auth.supabase
        .from("fee_concessions")
        .select("student_id, fee_head_id, concession_type, value, is_active")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .eq("is_active", true)
        .returns<(ConcessionRule & { student_id: string })[]>(),
      auth.supabase
        .from("student_fee_dues")
        .select("student_id, fee_head_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .eq("billing_period", billingPeriod)
        .returns<{ student_id: string; fee_head_id: string }[]>(),
    ]);

  if (
    classesRes.error ||
    headsRes.error ||
    structuresRes.error ||
    enrollmentsRes.error ||
    concessionsRes.error ||
    existingDuesRes.error
  ) {
    const errMsg =
      classesRes.error?.message ||
      headsRes.error?.message ||
      structuresRes.error?.message ||
      enrollmentsRes.error?.message ||
      concessionsRes.error?.message ||
      existingDuesRes.error?.message ||
      "Database query failed";
    return NextResponse.json(
      { error: `Failed to prepare fee due generation: ${errMsg}` },
      { status: 500 }
    );
  }

  const targetClassSet = new Set((classesRes.data ?? []).map((c) => c.id));
  const activeHeadMap = new Map(
    (headsRes.data ?? []).filter((h) => h.is_active).map((h) => [h.id, h])
  );

  // If explicit fee_head_id was supplied, verify it belongs to this school.
  if (feeHeadIdRaw && !activeHeadMap.has(feeHeadIdRaw)) {
    return NextResponse.json(
      { error: "Selected fee head is inactive or does not belong to your school." },
      { status: 404 }
    );
  }

  // Group structures by class_id, skipping optional heads unless explicitly selected.
  const structuresByClass = new Map<
    string,
    { fee_head_id: string; amount: number }[]
  >();
  for (const s of structuresRes.data ?? []) {
    if (!targetClassSet.has(s.class_id)) continue;
    const head = activeHeadMap.get(s.fee_head_id);
    if (!head) continue;
    if (feeHeadIdRaw) {
      if (s.fee_head_id !== feeHeadIdRaw) continue;
    } else if (head.is_optional) {
      continue;
    }
    const list = structuresByClass.get(s.class_id) ?? [];
    list.push({ fee_head_id: s.fee_head_id, amount: Number(s.amount) });
    structuresByClass.set(s.class_id, list);
  }

  const concessionsByStudent = new Map<string, ConcessionRule[]>();
  for (const c of concessionsRes.data ?? []) {
    const list = concessionsByStudent.get(c.student_id) ?? [];
    list.push({
      fee_head_id: c.fee_head_id,
      concession_type: c.concession_type,
      value: Number(c.value),
      is_active: c.is_active,
    });
    concessionsByStudent.set(c.student_id, list);
  }

  const existingDueKeys = new Set(
    (existingDuesRes.data ?? []).map((d) => `${d.student_id}||${d.fee_head_id}`)
  );

  const affectedStudents = new Set<string>();
  let skippedExistingCount = 0;
  let projectedNetAmount = 0;

  // NEVER pass `net_amount` — Postgres computes it automatically as a generated column.
  const rowsToInsert: {
    school_id: string;
    academic_session_id: string;
    student_id: string;
    fee_head_id: string;
    billing_period: string;
    due_date: string;
    base_amount: number;
    concession_amount: number;
    paid_amount: number;
    status: string;
  }[] = [];

  for (const enroll of enrollmentsRes.data ?? []) {
    if (!targetClassSet.has(enroll.class_id)) continue;
    const rules = structuresByClass.get(enroll.class_id);
    if (!rules || rules.length === 0) continue;

    affectedStudents.add(enroll.student_id);
    const studentConcessions = concessionsByStudent.get(enroll.student_id) ?? [];

    for (const rule of rules) {
      const dueKey = `${enroll.student_id}||${rule.fee_head_id}`;
      if (existingDueKeys.has(dueKey)) {
        skippedExistingCount += 1;
        continue;
      }

      const baseAmount = roundCurrency(rule.amount);
      const concessionAmount = computeConcessionAmount(
        baseAmount,
        rule.fee_head_id,
        studentConcessions
      );
      const net = Math.max(0, roundCurrency(baseAmount - concessionAmount));
      projectedNetAmount = roundCurrency(projectedNetAmount + net);

      rowsToInsert.push({
        school_id: schoolId,
        academic_session_id: sessionId,
        student_id: enroll.student_id,
        fee_head_id: rule.fee_head_id,
        billing_period: billingPeriod,
        due_date: dueDate,
        base_amount: baseAmount,
        concession_amount: concessionAmount,
        paid_amount: 0,
        status: "unpaid",
      });
    }
  }

  if (previewOnly) {
    return NextResponse.json(
      {
        preview: true,
        affectedStudentsCount: affectedStudents.size,
        toGenerateCount: rowsToInsert.length,
        skippedExistingCount,
        projectedNetAmount,
      },
      { status: 200 }
    );
  }

  if (rowsToInsert.length === 0) {
    return NextResponse.json(
      {
        generatedCount: 0,
        skippedExistingCount,
        totalNetAmount: 0,
        affectedStudentsCount: affectedStudents.size,
      },
      { status: 200 }
    );
  }

  let generatedCount = 0;
  let totalNetAmount = 0;

  for (let i = 0; i < rowsToInsert.length; i += INSERT_CHUNK_SIZE) {
    const chunk = rowsToInsert.slice(i, i + INSERT_CHUNK_SIZE);
    const { data: insertedRows, error: upsertErr } = await auth.supabase
      .from("student_fee_dues")
      .upsert(chunk, {
        onConflict:
          "school_id,academic_session_id,student_id,fee_head_id,billing_period",
        ignoreDuplicates: true,
      })
      .select("id, base_amount, concession_amount, net_amount")
      .returns<
        {
          id: string;
          base_amount: number;
          concession_amount: number;
          net_amount: number | null;
        }[]
      >();

    if (upsertErr) {
      return NextResponse.json(
        {
          error: `Failed while generating fee dues: ${upsertErr.message}`,
          partialGeneratedCount: generatedCount,
        },
        { status: 500 }
      );
    }

    const batchRows = insertedRows ?? [];
    generatedCount += batchRows.length;
    skippedExistingCount += chunk.length - batchRows.length;

    for (const r of batchRows) {
      const net =
        r.net_amount !== null && r.net_amount !== undefined
          ? Number(r.net_amount)
          : roundCurrency(Number(r.base_amount) - Number(r.concession_amount));
      totalNetAmount = roundCurrency(totalNetAmount + net);
    }
  }

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "BULK_FEE_DUES_GENERATED",
    entity_type: "student_fee_dues",
    details: {
      session_name: sessionRes.session.name,
      billing_period: billingPeriod,
      due_date: dueDate,
      class_count: targetClassSet.size,
      generated_count: generatedCount,
      skipped_existing_count: skippedExistingCount,
      total_net_amount: totalNetAmount,
    },
  });

  return NextResponse.json(
    {
      generatedCount,
      skippedExistingCount,
      totalNetAmount,
      affectedStudentsCount: affectedStudents.size,
      ...(auditError ? { auditWarning: auditError.message } : {}),
    },
    { status: 201 }
  );
}
