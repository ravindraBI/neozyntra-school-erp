import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { roundCurrency } from "@/lib/fees/calc";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate } from "@/lib/super-admin/validation";
import type { AccountLedgerItem } from "@/types/sprint4b";

const FINANCE_ROLES = ["school_admin", "accountant"] as const;

export async function GET(request: Request) {
  const auth = await requireSchoolUser(FINANCE_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const todayIst = getTodayDateString();
  const monthStart = `${todayIst.slice(0, 7)}-01`;
  const fromParam = (searchParams.get("from") ?? "").trim();
  const toParam = (searchParams.get("to") ?? "").trim();
  const from = isValidIsoDate(fromParam) ? fromParam : monthStart;
  const to = isValidIsoDate(toParam) ? toParam : todayIst;
  const typeFilter = (searchParams.get("type") ?? "all").trim().toLowerCase();
  const modeFilter = (searchParams.get("mode") ?? "all").trim().toLowerCase();
  const schoolId = auth.school.id;

  const [feeTxRes, manualRes, studentsRes] = await Promise.all([
    auth.supabase
      .from("fee_transactions")
      .select(
        "id, receipt_no, student_id, payment_date, total_amount, cash_amount, online_amount, refunded_amount, payment_mode, reference_no, remarks, status"
      )
      .eq("school_id", schoolId)
      .neq("status", "cancelled")
      .gte("payment_date", from)
      .lte("payment_date", to)
      .returns<
        {
          id: string;
          receipt_no: string;
          student_id: string;
          payment_date: string;
          total_amount: number;
          cash_amount: number;
          online_amount: number;
          refunded_amount: number;
          payment_mode: string;
          reference_no: string | null;
          remarks: string | null;
          status: string;
        }[]
      >(),
    auth.supabase
      .from("account_transactions")
      .select(
        "id, txn_date, txn_type, category, title, amount, payment_mode, party_name, reference_no, remarks, status"
      )
      .eq("school_id", schoolId)
      .gte("txn_date", from)
      .lte("txn_date", to)
      .order("txn_date", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<
        {
          id: string;
          txn_date: string;
          txn_type: "income" | "expense";
          category: string;
          title: string;
          amount: number;
          payment_mode: string;
          party_name: string | null;
          reference_no: string | null;
          remarks: string | null;
          status: string;
        }[]
      >(),
    auth.supabase
      .from("students")
      .select("id, full_name, admission_no")
      .eq("school_id", schoolId)
      .returns<{ id: string; full_name: string; admission_no: string }[]>(),
  ]);

  if (feeTxRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch fee collections: ${feeTxRes.error.message}` },
      { status: 500 }
    );
  }
  if (manualRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch cashbook entries: ${manualRes.error.message}` },
      { status: 500 }
    );
  }

  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));

  const combined: AccountLedgerItem[] = [];

  for (const ft of feeTxRes.data ?? []) {
    const st = studentMap.get(ft.student_id);
    const gross = Number(ft.total_amount) || 0;
    const refunded = Number(ft.refunded_amount) || 0;
    const netAmt = Math.max(0, roundCurrency(gross - refunded));
    if (netAmt <= 0) continue;

    if (ft.payment_mode === "split") {
      const cashAmt = Number(ft.cash_amount) || 0;
      const onlineAmt = Number(ft.online_amount) || 0;
      const ratio = gross > 0 ? netAmt / gross : 1;
      if (cashAmt > 0) {
        combined.push({
          id: `fee-${ft.id}-cash`,
          receipt_id: ft.id,
          source: "fee_receipt",
          txn_date: ft.payment_date,
          txn_type: "income",
          category: "Fee Collection (Cash)",
          title: `Fee Receipt ${ft.receipt_no}${st ? ` · ${st.full_name}` : ""} (Split Cash)`,
          amount: roundCurrency(cashAmt * ratio),
          payment_mode: "cash",
          party_name: st ? `${st.full_name} (${st.admission_no})` : null,
          reference_no: ft.reference_no,
          remarks: ft.remarks,
          status: "completed",
        });
      }
      if (onlineAmt > 0) {
        combined.push({
          id: `fee-${ft.id}-online`,
          receipt_id: ft.id,
          source: "fee_receipt",
          txn_date: ft.payment_date,
          txn_type: "income",
          category: "Fee Collection (Online)",
          title: `Fee Receipt ${ft.receipt_no}${st ? ` · ${st.full_name}` : ""} (Split Online)`,
          amount: roundCurrency(onlineAmt * ratio),
          payment_mode: "online",
          party_name: st ? `${st.full_name} (${st.admission_no})` : null,
          reference_no: ft.reference_no,
          remarks: ft.remarks,
          status: "completed",
        });
      }
      continue;
    }

    combined.push({
      id: `fee-${ft.id}`,
      receipt_id: ft.id,
      source: "fee_receipt",
      txn_date: ft.payment_date,
      txn_type: "income",
      category: "Fee Collection",
      title: `Fee Receipt ${ft.receipt_no}${st ? ` · ${st.full_name}` : ""}`,
      amount: netAmt,
      payment_mode: ft.payment_mode,
      party_name: st ? `${st.full_name} (${st.admission_no})` : null,
      reference_no: ft.reference_no,
      remarks: ft.remarks,
      status: "completed",
    });
  }

  for (const m of manualRes.data ?? []) {
    combined.push({
      id: m.id,
      source: "manual",
      txn_date: m.txn_date,
      txn_type: m.txn_type,
      category: m.category,
      title: m.title,
      amount: Number(m.amount),
      payment_mode: m.payment_mode,
      party_name: m.party_name,
      reference_no: m.reference_no,
      remarks: m.remarks,
      status: m.status,
    });
  }

  combined.sort((a, b) => b.txn_date.localeCompare(a.txn_date));

  let totalIncome = 0;
  let totalExpenses = 0;
  let cashIncome = 0;
  let cashExpense = 0;
  let digitalIncome = 0;
  let digitalExpense = 0;

  const dailyMap = new Map<
    string,
    { date: string; income: number; expense: number }
  >();

  for (const row of combined) {
    if (row.status !== "completed") continue;
    const isCash = row.payment_mode === "cash";
    const day = dailyMap.get(row.txn_date) ?? {
      date: row.txn_date,
      income: 0,
      expense: 0,
    };

    if (row.txn_type === "income") {
      totalIncome = roundCurrency(totalIncome + row.amount);
      day.income = roundCurrency(day.income + row.amount);
      if (isCash) cashIncome = roundCurrency(cashIncome + row.amount);
      else digitalIncome = roundCurrency(digitalIncome + row.amount);
    } else {
      totalExpenses = roundCurrency(totalExpenses + row.amount);
      day.expense = roundCurrency(day.expense + row.amount);
      if (isCash) cashExpense = roundCurrency(cashExpense + row.amount);
      else digitalExpense = roundCurrency(digitalExpense + row.amount);
    }
    dailyMap.set(row.txn_date, day);
  }

  const filtered = combined.filter((row) => {
    if (typeFilter !== "all" && row.txn_type !== typeFilter) return false;
    if (modeFilter !== "all") {
      if (modeFilter === "digital") {
        if (row.payment_mode === "cash") return false;
      } else if (row.payment_mode !== modeFilter) {
        return false;
      }
    }
    return true;
  });

  const dailySeries = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      ...d,
      label: d.date.slice(5),
    }));

  return NextResponse.json(
    {
      from,
      to,
      entries: filtered,
      summary: {
        totalIncome,
        totalExpenses,
        netBalance: roundCurrency(totalIncome - totalExpenses),
        cashInHand: roundCurrency(cashIncome - cashExpense),
        bankUpiBalance: roundCurrency(digitalIncome - digitalExpense),
      },
      dailySeries,
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(FINANCE_ROLES);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const txnDate = String(body.txn_date ?? getTodayDateString()).trim();
  const txnType = String(body.txn_type ?? "").trim().toLowerCase();
  const category = String(body.category ?? "Other").trim().slice(0, 60);
  const title = String(body.title ?? "").trim().slice(0, 140);
  const amount = Number(body.amount);
  const paymentMode = String(body.payment_mode ?? "cash").trim().toLowerCase();

  if (!isValidIsoDate(txnDate)) {
    return NextResponse.json({ error: "Invalid date." }, { status: 400 });
  }
  if (!["income", "expense"].includes(txnType)) {
    return NextResponse.json(
      { error: "txn_type must be income or expense." },
      { status: 400 }
    );
  }
  if (title.length < 2) {
    return NextResponse.json({ error: "Enter a short title." }, { status: 400 });
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
    return NextResponse.json(
      { error: "Amount must be greater than 0." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    body.academic_session_id ? String(body.academic_session_id) : null
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active session found." },
      { status: 400 }
    );
  }

  const { data: inserted, error: insertErr } = await auth.supabase
    .from("account_transactions")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionRes.session.id,
      txn_date: txnDate,
      txn_type: txnType,
      category,
      title,
      amount: roundCurrency(amount),
      payment_mode: paymentMode || "cash",
      party_name: body.party_name
        ? String(body.party_name).trim().slice(0, 120)
        : null,
      reference_no: body.reference_no
        ? String(body.reference_no).trim().slice(0, 80)
        : null,
      remarks: body.remarks
        ? String(body.remarks).trim().slice(0, 250)
        : null,
      recorded_by: auth.profile.id,
      status: "completed",
    })
    .select("id")
    .single<{ id: string }>();

  if (insertErr || !inserted) {
    return NextResponse.json(
      { error: `Failed to save entry: ${insertErr?.message ?? "Unknown"}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: txnType === "income" ? "ACCOUNT_INCOME_ADDED" : "ACCOUNT_EXPENSE_ADDED",
    entity_type: "account_transaction",
    details: {
      id: inserted.id,
      txn_date: txnDate,
      category,
      title,
      amount: roundCurrency(amount),
      payment_mode: paymentMode,
    },
  });

  return NextResponse.json({ id: inserted.id }, { status: 201 });
}
