import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidUuid } from "@/lib/super-admin/validation";
import type {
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
      "id, school_id, academic_session_id, student_id, family_id, receipt_no, payment_date, total_amount, payment_mode, reference_no, remarks, collected_by, status, cancelled_at, cancelled_by, cancelled_reason, created_at"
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
    sessionRes,
    studentRes,
    enrollRes,
    classesRes,
    txItemsRes,
    studentDuesRes,
    headsRes,
    collectorRes,
  ] = await Promise.all([
    auth.supabase
      .from("academic_sessions")
      .select("id, name")
      .eq("id", tx.academic_session_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; name: string }>(),
    auth.supabase
      .from("students")
      .select("id, full_name, admission_no, father_name, phone")
      .eq("id", tx.student_id)
      .eq("school_id", schoolId)
      .maybeSingle<{
        id: string;
        full_name: string;
        admission_no: string;
        father_name: string;
        phone: string;
      }>(),
    auth.supabase
      .from("student_enrollments")
      .select("class_id, roll_no")
      .eq("school_id", schoolId)
      .eq("academic_session_id", tx.academic_session_id)
      .eq("student_id", tx.student_id)
      .maybeSingle<{ class_id: string; roll_no: string | null }>(),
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
      .from("student_fee_dues")
      .select("id, fee_head_id, billing_period, base_amount, concession_amount, net_amount, paid_amount, status")
      .eq("school_id", schoolId)
      .eq("academic_session_id", tx.academic_session_id)
      .eq("student_id", tx.student_id)
      .returns<
        {
          id: string;
          fee_head_id: string;
          billing_period: string;
          base_amount: number;
          concession_amount: number;
          net_amount: number | null;
          paid_amount: number;
          status: string;
        }[]
      >(),
    auth.supabase
      .from("fee_heads")
      .select("id, name")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string }[]>(),
    tx.collected_by
      ? auth.supabase
          .from("user_profiles")
          .select("full_name")
          .eq("id", tx.collected_by)
          .eq("school_id", schoolId)
          .maybeSingle<{ full_name: string }>()
      : Promise.resolve({ data: null }),
  ]);

  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const headMap = new Map((headsRes.data ?? []).map((h) => [h.id, h.name]));
  const dueMap = new Map((studentDuesRes.data ?? []).map((d) => [d.id, d]));
  const cls = enrollRes.data ? classMap.get(enrollRes.data.class_id) : undefined;

  let remainingBalance = 0;
  for (const d of studentDuesRes.data ?? []) {
    if (d.status === "waived") continue;
    const net =
      d.net_amount !== null && d.net_amount !== undefined
        ? Number(d.net_amount)
        : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
    const bal = Math.max(0, roundCurrency(net - Number(d.paid_amount)));
    remainingBalance = roundCurrency(remainingBalance + bal);
  }

  const items = (txItemsRes.data ?? []).map((it) => {
    const due = dueMap.get(it.due_id);
    return {
      id: it.id,
      due_id: it.due_id,
      fee_head_name: due ? headMap.get(due.fee_head_id) ?? "Fee" : "Fee",
      billing_period: due?.billing_period ?? "—",
      allocated_amount: Number(it.allocated_amount),
    };
  });

  const payload: ReceiptPrintResponse = {
    school: {
      name: auth.school.name,
      school_code: auth.school.school_code,
      logo_url: auth.school.logo_url,
      address: auth.school.address,
      phone: auth.school.phone,
    },
    session: sessionRes.data ?? null,
    student: {
      id: studentRes.data?.id ?? tx.student_id,
      full_name: studentRes.data?.full_name ?? "Unknown Student",
      admission_no: studentRes.data?.admission_no ?? "",
      father_name: studentRes.data?.father_name ?? "",
      phone: studentRes.data?.phone ?? "",
      class_name: cls?.name ?? null,
      class_section: cls?.section ?? null,
      roll_no: enrollRes.data?.roll_no ?? null,
    },
    transaction: {
      ...tx,
      total_amount: Number(tx.total_amount),
      collector_name: collectorRes.data?.full_name ?? null,
    },
    items,
    remainingBalance,
  };

  return NextResponse.json(payload, { status: 200 });
}
