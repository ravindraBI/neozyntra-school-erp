import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { roundCurrency } from "@/lib/fees/calc";
import { fetchAllPaged } from "@/lib/supabase/pagination";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import type { DefaulterItem, DefaultersListResponse } from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;

export async function GET(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const classId = (searchParams.get("classId") ?? "").trim();
  const asOfParam = (searchParams.get("asOfDate") ?? "").trim();
  const asOfDate = isValidIsoDate(asOfParam) ? asOfParam : getTodayDateString();
  const includeUpcoming = searchParams.get("includeUpcoming") === "true";
  const minPending = Math.max(
    0,
    Number(searchParams.get("minPending") ?? "1") || 1
  );
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const schoolId = auth.school.id;

  const [sessionRes, classesRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
  ]);

  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  const classes = classesRes.data ?? [];
  const activeSession = sessionRes.session;

  if (!activeSession) {
    const empty: DefaultersListResponse = {
      defaulters: [],
      classes,
      totalOverdueAmount: 0,
      asOfDate,
      includeUpcoming,
      activeSessionId: null,
      activeSessionName: null,
    };
    return NextResponse.json(empty, { status: 200 });
  }

  const [duesRes, studentsRes, enrollRes, familiesRes] = await Promise.all([
    fetchAllPaged<{
      student_id: string;
      billing_period: string;
      due_date: string;
      base_amount: number;
      concession_amount: number;
      net_amount: number | null;
      paid_amount: number;
      status: string;
    }>((from, to) => {
      let q = auth.supabase
        .from("student_fee_dues")
        .select(
          "student_id, billing_period, due_date, base_amount, concession_amount, net_amount, paid_amount, status"
        )
        .eq("school_id", schoolId)
        .eq("academic_session_id", activeSession.id)
        .in("status", ["unpaid", "partial"]);
      if (!includeUpcoming) {
        q = q.lte("due_date", asOfDate);
      }
      return q.order("id", { ascending: true }).range(from, to);
    }),
    fetchAllPaged<{
      id: string;
      admission_no: string;
      full_name: string;
      father_name: string;
      phone: string;
      family_id: string | null;
      status: string;
    }>((from, to) =>
      auth.supabase
        .from("students")
        .select("id, admission_no, full_name, father_name, phone, family_id, status")
        .eq("school_id", schoolId)
        .eq("status", "active")
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllPaged<{ student_id: string; class_id: string }>((from, to) =>
      auth.supabase
        .from("student_enrollments")
        .select("student_id, class_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", activeSession.id)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllPaged<{ id: string; family_code: string }>((from, to) =>
      auth.supabase
        .from("families")
        .select("id, family_code")
        .eq("school_id", schoolId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);

  if (duesRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch overdue dues: ${duesRes.error.message}` },
      { status: 500 }
    );
  }

  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const familyCodeMap = new Map(
    (familiesRes.data ?? []).map((f) => [f.id, f.family_code])
  );
  const classByStudent = new Map<
    string,
    { id: string; name: string; section: string }
  >();
  for (const e of enrollRes.data ?? []) {
    const cls = classMap.get(e.class_id);
    if (cls) classByStudent.set(e.student_id, cls);
  }

  const agg = new Map<
    string,
    {
      periods: Set<string>;
      pending: number;
      oldestDueDate: string;
    }
  >();

  for (const d of duesRes.data ?? []) {
    if (!studentMap.has(d.student_id)) continue;
    const net =
      d.net_amount !== null && d.net_amount !== undefined
        ? Number(d.net_amount)
        : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
    const bal = Math.max(0, roundCurrency(net - Number(d.paid_amount)));
    if (bal <= 0) continue;

    const current = agg.get(d.student_id) ?? {
      periods: new Set<string>(),
      pending: 0,
      oldestDueDate: d.due_date,
    };
    current.periods.add(d.billing_period);
    current.pending = roundCurrency(current.pending + bal);
    if (d.due_date < current.oldestDueDate) {
      current.oldestDueDate = d.due_date;
    }
    agg.set(d.student_id, current);
  }

  const defaulters: DefaulterItem[] = [];
  let totalOverdueAmount = 0;

  for (const [studentId, entry] of agg.entries()) {
    if (entry.pending < minPending) continue;
    const st = studentMap.get(studentId)!;
    const cls = classByStudent.get(studentId);

    if (classId && classId !== "all") {
      if (!isValidUuid(classId) || cls?.id !== classId) continue;
    }
    if (search) {
      const hay = `${st.full_name} ${st.admission_no} ${st.father_name} ${st.phone}`.toLowerCase();
      if (!hay.includes(search)) continue;
    }

    totalOverdueAmount = roundCurrency(totalOverdueAmount + entry.pending);
    defaulters.push({
      student_id: st.id,
      admission_no: st.admission_no,
      full_name: st.full_name,
      father_name: st.father_name,
      phone: st.phone,
      class_id: cls?.id ?? null,
      class_name: cls?.name ?? "—",
      section: cls?.section ?? "",
      overdue_periods: Array.from(entry.periods),
      pending_amount: entry.pending,
      oldest_due_date: entry.oldestDueDate,
      family_code: st.family_id ? familyCodeMap.get(st.family_id) ?? null : null,
    });
  }

  defaulters.sort((a, b) => b.pending_amount - a.pending_amount);

  const response: DefaultersListResponse = {
    defaulters,
    classes,
    totalOverdueAmount,
    asOfDate,
    includeUpcoming,
    activeSessionId: activeSession.id,
    activeSessionName: activeSession.name,
  };

  return NextResponse.json(response, { status: 200 });
}
