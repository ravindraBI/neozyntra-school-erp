import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidUuid } from "@/lib/super-admin/validation";
import type {
  FeeRefundRecord,
  FeeTransactionRecord,
  ReceiptPrintResponse,
} from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid receipt ID." }, { status: 400 });
  }

  const schoolId = auth.school.id;

  const { data: tx, error: txErr } = await auth.supabase
    .from("fee_transactions")
    .select(
      "id, school_id, academic_session_id, student_id, family_id, receipt_no, payment_date, total_amount, payment_mode, cash_amount, online_amount, late_fee, gst_amount, old_arrears_paid, current_fee_paid, physical_slip_no, installment_label, refunded_amount, allocation_breakdown, reference_no, remarks, collected_by, status, cancelled_at, cancelled_by, cancelled_reason, created_at"
    )
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<FeeTransactionRecord>();

  if (txErr) {
    return NextResponse.json(
      { error: `Failed to fetch receipt: ${txErr.message}` },
      { status: 500 }
    );
  }
  if (!tx) {
    return NextResponse.json({ error: "Receipt not found." }, { status: 404 });
  }

  const [
    settingsRes,
    sessionRes,
    studentRes,
    enrollRes,
    classesRes,
    txItemsRes,
    headsRes,
    profilesRes,
    refundsRes,
    familyRes,
  ] = await Promise.all([
    auth.supabase
      .from("school_settings")
      .select("tagline, principal_signature_url, school_stamp_url")
      .eq("school_id", schoolId)
      .maybeSingle<{
        tagline: string | null;
        principal_signature_url: string | null;
        school_stamp_url: string | null;
      }>(),
    auth.supabase
      .from("academic_sessions")
      .select("id, name")
      .eq("id", tx.academic_session_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; name: string }>(),
    auth.supabase
      .from("students")
      .select("id, full_name, admission_no, scholar_no, father_name, phone, family_id")
      .eq("id", tx.student_id)
      .eq("school_id", schoolId)
      .maybeSingle<{
        id: string;
        full_name: string;
        admission_no: string;
        scholar_no: string | null;
        father_name: string;
        phone: string;
        family_id: string | null;
      }>(),
    auth.supabase
      .from("student_enrollments")
      .select("student_id, class_id, roll_no")
      .eq("school_id", schoolId)
      .eq("academic_session_id", tx.academic_session_id)
      .returns<{ student_id: string; class_id: string; roll_no: string | null }[]>(),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string; section: string }[]>(),
    auth.supabase
      .from("fee_transaction_items")
      .select("id, due_id, allocated_amount")
      .eq("school_id", schoolId)
      .eq("transaction_id", tx.id)
      .returns<{ id: string; due_id: string; allocated_amount: number }[]>(),
    auth.supabase
      .from("fee_heads")
      .select("id, name")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string }[]>(),
    auth.supabase
      .from("user_profiles")
      .select("id, full_name")
      .eq("school_id", schoolId)
      .returns<{ id: string; full_name: string }[]>(),
    auth.supabase
      .from("fee_refunds")
      .select(
        "id, school_id, transaction_id, family_id, student_id, refund_amount, refund_mode, reference_no, reason, refunded_by, created_at"
      )
      .eq("school_id", schoolId)
      .eq("transaction_id", tx.id)
      .order("created_at", { ascending: false })
      .returns<FeeRefundRecord[]>(),
    tx.family_id
      ? auth.supabase
          .from("families")
          .select(
            "id, family_code, father_name, mother_name, primary_phone, whatsapp_number, village, address, old_fees_arrears, old_arrears_paid, concession_amount"
          )
          .eq("id", tx.family_id)
          .eq("school_id", schoolId)
          .maybeSingle<{
            id: string;
            family_code: string;
            father_name: string;
            mother_name: string | null;
            primary_phone: string;
            whatsapp_number: string | null;
            village: string | null;
            address: string | null;
            old_fees_arrears: number;
            old_arrears_paid: number;
            concession_amount: number;
          }>()
      : Promise.resolve({ data: null }),
  ]);

  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const headMap = new Map((headsRes.data ?? []).map((h) => [h.id, h.name]));
  const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p.full_name]));
  const enrollByStudent = new Map(
    (enrollRes.data ?? []).map((e) => [e.student_id, e])
  );

  // Load either all family siblings (for family receipt) or just this student
  const effectiveFamilyId = tx.family_id ?? studentRes.data?.family_id ?? null;
  let siblingRows: {
    id: string;
    full_name: string;
    admission_no: string;
    scholar_no: string | null;
  }[] = [];
  if (effectiveFamilyId && familyRes.data) {
    const { data: kids } = await auth.supabase
      .from("students")
      .select("id, full_name, admission_no, scholar_no")
      .eq("school_id", schoolId)
      .eq("family_id", effectiveFamilyId)
      .eq("status", "active")
      .order("full_name", { ascending: true })
      .returns<
        { id: string; full_name: string; admission_no: string; scholar_no: string | null }[]
      >();
    siblingRows = kids ?? [];
  }

  const scopedStudentIds =
    siblingRows.length > 0 ? siblingRows.map((s) => s.id) : [tx.student_id];

  const { data: scopedDues } = await auth.supabase
    .from("student_fee_dues")
    .select(
      "id, student_id, fee_head_id, billing_period, base_amount, concession_amount, net_amount, paid_amount, status"
    )
    .eq("school_id", schoolId)
    .eq("academic_session_id", tx.academic_session_id)
    .in("student_id", scopedStudentIds)
    .returns<
      {
        id: string;
        student_id: string;
        fee_head_id: string;
        billing_period: string;
        base_amount: number;
        concession_amount: number;
        net_amount: number | null;
        paid_amount: number;
        status: string;
      }[]
    >();

  const dueMap = new Map((scopedDues ?? []).map((d) => [d.id, d]));
  const siblingMap = new Map(siblingRows.map((s) => [s.id, s]));

  let currentDuesRemaining = 0;
  for (const d of scopedDues ?? []) {
    if (d.status === "waived") continue;
    const net =
      d.net_amount !== null && d.net_amount !== undefined
        ? Number(d.net_amount)
        : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
    const bal = Math.max(0, roundCurrency(net - Number(d.paid_amount)));
    currentDuesRemaining = roundCurrency(currentDuesRemaining + bal);
  }

  const oldArrearsRemaining = familyRes.data
    ? Math.max(
        0,
        roundCurrency(
          Number(familyRes.data.old_fees_arrears || 0) -
            Number(familyRes.data.old_arrears_paid || 0)
        )
      )
    : 0;
  const famConcession = familyRes.data
    ? Math.max(0, roundCurrency(Number(familyRes.data.concession_amount || 0)))
    : 0;

  const remainingBalance = Math.max(
    0,
    roundCurrency(oldArrearsRemaining + currentDuesRemaining - famConcession)
  );

  const primaryEnroll = enrollByStudent.get(tx.student_id);
  const primaryCls = primaryEnroll
    ? classMap.get(primaryEnroll.class_id)
    : undefined;

  // Prefer enriched allocation_breakdown.items if available, fallback to fee_transaction_items
  const breakdownItems = Array.isArray(tx.allocation_breakdown?.items)
    ? tx.allocation_breakdown.items
    : null;

  const items: ReceiptPrintResponse["items"] =
    breakdownItems && breakdownItems.length > 0
      ? breakdownItems.map((b, idx) => ({
          id: b.due_id || String(idx),
          due_id: b.due_id,
          student_id: b.student_id,
          student_name: b.student_name,
          admission_no: b.admission_no,
          class_label: b.class_label,
          fee_head_name: b.fee_head_name,
          billing_period: b.billing_period,
          allocated_amount: Number(b.allocated_amount) || 0,
        }))
      : (txItemsRes.data ?? []).map((it) => {
          const due = dueMap.get(it.due_id);
          const sib = due ? siblingMap.get(due.student_id) : undefined;
          const sibEnroll = due ? enrollByStudent.get(due.student_id) : undefined;
          const sibCls = sibEnroll ? classMap.get(sibEnroll.class_id) : undefined;
          return {
            id: it.id,
            due_id: it.due_id,
            student_id: due?.student_id,
            student_name: sib?.full_name ?? studentRes.data?.full_name,
            admission_no: sib?.admission_no ?? studentRes.data?.admission_no,
            class_label: sibCls ? `${sibCls.name} - ${sibCls.section}` : undefined,
            fee_head_name: due ? headMap.get(due.fee_head_id) ?? "Fee" : "Fee",
            billing_period: due?.billing_period ?? "—",
            allocated_amount: Number(it.allocated_amount),
          };
        });

  const totalAmt = Number(tx.total_amount) || 0;
  let cashAmt = Number(tx.cash_amount) || 0;
  let onlineAmt = Number(tx.online_amount) || 0;
  if (cashAmt === 0 && onlineAmt === 0 && totalAmt > 0) {
    if (tx.payment_mode === "cash") cashAmt = totalAmt;
    else onlineAmt = totalAmt;
  }

  const payload: ReceiptPrintResponse = {
    school: {
      name: auth.school.name,
      school_code: auth.school.school_code,
      logo_url: auth.school.logo_url,
      address: auth.school.address,
      phone: auth.school.phone,
      tagline: settingsRes.data?.tagline ?? null,
      principal_signature_url: settingsRes.data?.principal_signature_url ?? null,
      school_stamp_url: settingsRes.data?.school_stamp_url ?? null,
    },
    session: sessionRes.data ?? null,
    student: {
      id: studentRes.data?.id ?? tx.student_id,
      full_name: studentRes.data?.full_name ?? "Unknown Student",
      admission_no: studentRes.data?.admission_no ?? "",
      scholar_no: studentRes.data?.scholar_no ?? null,
      father_name: studentRes.data?.father_name ?? "",
      phone: studentRes.data?.phone ?? "",
      class_name: primaryCls?.name ?? null,
      class_section: primaryCls?.section ?? null,
      roll_no: primaryEnroll?.roll_no ?? null,
    },
    family: familyRes.data
      ? {
          id: familyRes.data.id,
          family_code: familyRes.data.family_code,
          father_name: familyRes.data.father_name,
          mother_name: familyRes.data.mother_name,
          primary_phone: familyRes.data.primary_phone,
          whatsapp_number: familyRes.data.whatsapp_number,
          village: familyRes.data.village,
          address: familyRes.data.address,
          old_fees_arrears: Number(familyRes.data.old_fees_arrears || 0),
          old_arrears_paid: Number(familyRes.data.old_arrears_paid || 0),
          concession_amount: famConcession,
          siblings: siblingRows.map((s) => {
            const e = enrollByStudent.get(s.id);
            const c = e ? classMap.get(e.class_id) : undefined;
            return {
              student_id: s.id,
              full_name: s.full_name,
              admission_no: s.admission_no,
              scholar_no: s.scholar_no,
              class_label: c ? `${c.name} - ${c.section}` : "Unassigned",
            };
          }),
        }
      : null,
    transaction: {
      ...tx,
      total_amount: totalAmt,
      cash_amount: cashAmt,
      online_amount: onlineAmt,
      late_fee: Number(tx.late_fee) || 0,
      gst_amount: Number(tx.gst_amount) || 0,
      old_arrears_paid: Number(tx.old_arrears_paid) || 0,
      current_fee_paid: Number(tx.current_fee_paid) || 0,
      refunded_amount: Number(tx.refunded_amount) || 0,
      collector_name: tx.collected_by
        ? profileMap.get(tx.collected_by) ?? null
        : null,
    },
    items,
    refunds: (refundsRes.data ?? []).map((r) => ({
      ...r,
      refund_amount: Number(r.refund_amount) || 0,
      refunded_by_name: r.refunded_by
        ? profileMap.get(r.refunded_by) ?? null
        : null,
    })),
    remainingBalance,
    oldArrearsRemaining,
    currentDuesRemaining,
  };

  return NextResponse.json(payload, { status: 200 });
}
