import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { roundCurrency } from "@/lib/fees/calc";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";

const FINANCE_REPORTS = new Set([
  "fee_collection",
  "fee_defaulters",
  "cashbook",
]);

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const report = (searchParams.get("report") ?? "").trim().toLowerCase();
  const todayIst = getTodayDateString();
  const monthStart = `${todayIst.slice(0, 7)}-01`;
  const fromParam = (searchParams.get("from") ?? "").trim();
  const toParam = (searchParams.get("to") ?? "").trim();
  const from = isValidIsoDate(fromParam) ? fromParam : monthStart;
  const to = isValidIsoDate(toParam) ? toParam : todayIst;
  const classId = (searchParams.get("classId") ?? "").trim();
  const examId = (searchParams.get("examId") ?? "").trim();
  const schoolId = auth.school.id;

  if (FINANCE_REPORTS.has(report) && auth.profile.role === "teacher") {
    return NextResponse.json(
      { error: "Teachers cannot export financial reports." },
      { status: 403 }
    );
  }

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    searchParams.get("sessionId")
  );
  const sessionId = sessionRes.session?.id ?? null;

  if (report === "students") {
    const [studentsRes, enrollRes, classesRes] = await Promise.all([
      auth.supabase
        .from("students")
        .select(
          "id, admission_no, full_name, gender, dob, father_name, mother_name, phone, category, blood_group, status, admission_date"
        )
        .eq("school_id", schoolId)
        .order("full_name", { ascending: true }),
      sessionId
        ? auth.supabase
            .from("student_enrollments")
            .select("student_id, class_id, roll_no")
            .eq("school_id", schoolId)
            .eq("academic_session_id", sessionId)
        : Promise.resolve({ data: [] }),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId),
    ]);

    const classMap = new Map(
      (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
    );
    const enrollMap = new Map(
      ((enrollRes.data ?? []) as { student_id: string; class_id: string; roll_no: string | null }[]).map(
        (e) => [e.student_id, e]
      )
    );

    const rows = (studentsRes.data ?? [])
      .filter((s) => {
        if (classId && classId !== "all" && isValidUuid(classId)) {
          return enrollMap.get(s.id)?.class_id === classId;
        }
        return true;
      })
      .map((s) => {
        const enr = enrollMap.get(s.id);
        return {
          "Admission No": s.admission_no,
          Name: s.full_name,
          Class: enr ? classMap.get(enr.class_id) ?? "" : "",
          "Roll No": enr?.roll_no ?? "",
          Gender: s.gender ?? "",
          DOB: s.dob ?? "",
          "Father Name": s.father_name,
          "Mother Name": s.mother_name ?? "",
          Phone: s.phone,
          Category: s.category ?? "",
          "Blood Group": s.blood_group ?? "",
          Status: s.status,
          "Admission Date": s.admission_date,
        };
      });

    return NextResponse.json({ rows, filename: `Students_Report_${todayIst}.xlsx` });
  }

  if (report === "fee_collection") {
    const [txRes, studentsRes] = await Promise.all([
      auth.supabase
        .from("fee_transactions")
        .select("receipt_no, student_id, payment_date, total_amount, payment_mode, reference_no, status")
        .eq("school_id", schoolId)
        .gte("payment_date", from)
        .lte("payment_date", to)
        .order("payment_date", { ascending: false }),
      auth.supabase
        .from("students")
        .select("id, full_name, admission_no")
        .eq("school_id", schoolId),
    ]);
    const stMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
    const rows = (txRes.data ?? []).map((t) => ({
      "Receipt No": t.receipt_no,
      Date: t.payment_date,
      Student: stMap.get(t.student_id)?.full_name ?? "",
      "Admission No": stMap.get(t.student_id)?.admission_no ?? "",
      Mode: t.payment_mode,
      "Ref No": t.reference_no ?? "",
      Amount: Number(t.total_amount),
      Status: t.status,
    }));
    return NextResponse.json({ rows, filename: `Fee_Collection_${from}_${to}.xlsx` });
  }

  if (report === "fee_defaulters" && sessionId) {
    const [duesRes, studentsRes] = await Promise.all([
      auth.supabase
        .from("student_fee_dues")
        .select("student_id, billing_period, due_date, base_amount, concession_amount, net_amount, paid_amount")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .in("status", ["unpaid", "partial"]),
      auth.supabase
        .from("students")
        .select("id, full_name, admission_no, father_name, phone")
        .eq("school_id", schoolId)
        .eq("status", "active"),
    ]);
    const stMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
    const agg = new Map<string, { due: number; periods: Set<string> }>();
    for (const d of duesRes.data ?? []) {
      if (!stMap.has(d.student_id)) continue;
      const net =
        d.net_amount !== null && d.net_amount !== undefined
          ? Number(d.net_amount)
          : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
      const bal = Math.max(0, roundCurrency(net - Number(d.paid_amount)));
      if (bal <= 0) continue;
      const entry = agg.get(d.student_id) ?? { due: 0, periods: new Set<string>() };
      entry.due = roundCurrency(entry.due + bal);
      entry.periods.add(d.billing_period);
      agg.set(d.student_id, entry);
    }
    const rows = Array.from(agg.entries()).map(([sid, val]) => {
      const st = stMap.get(sid)!;
      return {
        "Admission No": st.admission_no,
        Student: st.full_name,
        "Father Name": st.father_name,
        Phone: st.phone,
        Periods: Array.from(val.periods).join(", "),
        "Pending Amount": val.due,
      };
    });
    return NextResponse.json({ rows, filename: `Fee_Defaulters_${todayIst}.xlsx` });
  }

  if (report === "attendance_summary" && sessionId) {
    const [attRes, studentsRes] = await Promise.all([
      auth.supabase
        .from("student_attendance")
        .select("student_id, status")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .gte("attendance_date", from)
        .lte("attendance_date", to),
      auth.supabase
        .from("students")
        .select("id, full_name, admission_no")
        .eq("school_id", schoolId)
        .eq("status", "active"),
    ]);
    const stMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
    const agg = new Map<string, { p: number; a: number; l: number; hd: number; lv: number }>();
    for (const row of attRes.data ?? []) {
      const e = agg.get(row.student_id) ?? { p: 0, a: 0, l: 0, hd: 0, lv: 0 };
      if (row.status === "present") e.p += 1;
      else if (row.status === "absent") e.a += 1;
      else if (row.status === "late") e.l += 1;
      else if (row.status === "half_day") e.hd += 1;
      else if (row.status === "leave") e.lv += 1;
      agg.set(row.student_id, e);
    }
    const rows = Array.from(agg.entries()).map(([sid, c]) => {
      const st = stMap.get(sid);
      const marked = c.p + c.a + c.l + c.hd + c.lv;
      const pct =
        marked > 0
          ? Math.round(((c.p + c.l + 0.5 * c.hd) / marked) * 1000) / 10
          : 0;
      return {
        "Admission No": st?.admission_no ?? "",
        Student: st?.full_name ?? "",
        Present: c.p,
        Absent: c.a,
        Late: c.l,
        "Half Day": c.hd,
        Leave: c.lv,
        "Marked Days": marked,
        "Attendance %": `${pct}%`,
      };
    });
    return NextResponse.json({ rows, filename: `Attendance_Summary_${from}_${to}.xlsx` });
  }

  if (report === "exam_results" && examId && isValidUuid(examId)) {
    const [marksRes, studentsRes, subjectsRes, classesRes] = await Promise.all([
      auth.supabase
        .from("exam_marks")
        .select("student_id, subject_id, class_id, theory_marks, practical_marks, total_marks, is_absent")
        .eq("school_id", schoolId)
        .eq("exam_id", examId),
      auth.supabase
        .from("students")
        .select("id, full_name, admission_no")
        .eq("school_id", schoolId),
      auth.supabase
        .from("subjects")
        .select("id, name")
        .eq("school_id", schoolId),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId),
    ]);
    const stMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
    const subMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s.name]));
    const clsMap = new Map(
      (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
    );
    const rows = (marksRes.data ?? []).map((m) => ({
      "Admission No": stMap.get(m.student_id)?.admission_no ?? "",
      Student: stMap.get(m.student_id)?.full_name ?? "",
      Class: clsMap.get(m.class_id) ?? "",
      Subject: subMap.get(m.subject_id) ?? "",
      Theory: m.is_absent ? "AB" : Number(m.theory_marks ?? 0),
      Practical: m.is_absent ? "AB" : Number(m.practical_marks ?? 0),
      Total: m.is_absent
        ? "AB"
        : Number(
            m.total_marks ??
              Number(m.theory_marks ?? 0) + Number(m.practical_marks ?? 0)
          ),
      Absent: m.is_absent ? "Yes" : "No",
    }));
    return NextResponse.json({ rows, filename: `Exam_Marks_${todayIst}.xlsx` });
  }

  if (report === "cashbook") {
    const [feeTxRes, manualRes] = await Promise.all([
      auth.supabase
        .from("fee_transactions")
        .select("receipt_no, payment_date, total_amount, payment_mode, status")
        .eq("school_id", schoolId)
        .eq("status", "completed")
        .gte("payment_date", from)
        .lte("payment_date", to),
      auth.supabase
        .from("account_transactions")
        .select("txn_date, txn_type, category, title, amount, payment_mode, party_name, status")
        .eq("school_id", schoolId)
        .eq("status", "completed")
        .gte("txn_date", from)
        .lte("txn_date", to),
    ]);
    const rows = [
      ...(feeTxRes.data ?? []).map((f) => ({
        Date: f.payment_date,
        Source: "Auto: Fee Receipt",
        Type: "INCOME",
        Category: "Fee Collection",
        Particulars: `Receipt ${f.receipt_no}`,
        Mode: f.payment_mode,
        Amount: Number(f.total_amount),
      })),
      ...(manualRes.data ?? []).map((m) => ({
        Date: m.txn_date,
        Source: "Manual",
        Type: m.txn_type.toUpperCase(),
        Category: m.category,
        Particulars: m.title,
        Mode: m.payment_mode,
        Amount: Number(m.amount),
      })),
    ].sort((a, b) => b.Date.localeCompare(a.Date));
    return NextResponse.json({ rows, filename: `Cashbook_${from}_${to}.xlsx` });
  }

  if (report === "tc_records") {
    const [tcRes, studentsRes] = await Promise.all([
      auth.supabase
        .from("tc_records")
        .select("tc_number, doc_type, student_id, issue_date, last_class_studied, conduct, fee_dues_cleared, status")
        .eq("school_id", schoolId)
        .order("issue_date", { ascending: false }),
      auth.supabase
        .from("students")
        .select("id, full_name, admission_no")
        .eq("school_id", schoolId),
    ]);
    const stMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
    const rows = (tcRes.data ?? []).map((t) => ({
      "Certificate No": t.tc_number,
      Type: t.doc_type.toUpperCase(),
      "Admission No": stMap.get(t.student_id)?.admission_no ?? "",
      Student: stMap.get(t.student_id)?.full_name ?? "",
      "Issue Date": t.issue_date,
      Class: t.last_class_studied ?? "",
      Conduct: t.conduct,
      "Fee Cleared": t.fee_dues_cleared ? "Yes" : "No",
      Status: t.status,
    }));
    return NextResponse.json({ rows, filename: `TC_Records_${todayIst}.xlsx` });
  }

  return NextResponse.json(
    { error: "Unknown report type or missing required parameter." },
    { status: 400 }
  );
}
