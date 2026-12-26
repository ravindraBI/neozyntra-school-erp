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
  "income_expense",
]);

function formatIstTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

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
  const stageFilter = (searchParams.get("stage") ?? "all").trim().toLowerCase();
  const actionFilter = (searchParams.get("action") ?? "all").trim();
  const schoolId = auth.school.id;

  if (FINANCE_REPORTS.has(report) && auth.profile.role === "teacher") {
    return NextResponse.json(
      { error: "Teachers cannot export financial reports." },
      { status: 403 }
    );
  }

  if (report === "activity_log" && auth.profile.role !== "school_admin") {
    return NextResponse.json(
      { error: "Admin & Staff Audit Trail export is restricted to School Admin only." },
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

  // 1. Income & Expense Statement (Fees Cash/Online - Refunds + account_transactions)
  if (report === "income_expense") {
    const [feeTxRes, refundsRes, accTxRes] = await Promise.all([
      auth.supabase
        .from("fee_transactions")
        .select(
          "receipt_no, payment_date, payment_mode, total_amount, cash_amount, online_amount, status"
        )
        .eq("school_id", schoolId)
        .neq("status", "cancelled")
        .gte("payment_date", from)
        .lte("payment_date", to)
        .returns<
          {
            receipt_no: string;
            payment_date: string;
            payment_mode: string;
            total_amount: number;
            cash_amount: number;
            online_amount: number;
            status: string;
          }[]
        >(),
      auth.supabase
        .from("fee_refunds")
        .select("refund_amount, refund_mode, reason, created_at")
        .eq("school_id", schoolId)
        .gte("created_at", `${from}T00:00:00+05:30`)
        .lte("created_at", `${to}T23:59:59+05:30`)
        .returns<
          {
            refund_amount: number;
            refund_mode: string;
            reason: string;
            created_at: string;
          }[]
        >(),
      auth.supabase
        .from("account_transactions")
        .select("txn_date, txn_type, category, title, amount, payment_mode, status")
        .eq("school_id", schoolId)
        .eq("status", "completed")
        .gte("txn_date", from)
        .lte("txn_date", to)
        .returns<
          {
            txn_date: string;
            txn_type: string;
            category: string;
            title: string;
            amount: number;
            payment_mode: string;
            status: string;
          }[]
        >(),
    ]);

    const firstErr = feeTxRes.error || refundsRes.error || accTxRes.error;
    if (firstErr) {
      return NextResponse.json(
        { error: `Failed to generate Income & Expense statement: ${firstErr.message}` },
        { status: 500 }
      );
    }

    let feeCashGross = 0;
    let feeOnlineGross = 0;
    let feeReceiptCount = 0;
    for (const tx of feeTxRes.data ?? []) {
      feeReceiptCount += 1;
      const total = Number(tx.total_amount) || 0;
      let cash = Number(tx.cash_amount) || 0;
      let online = Number(tx.online_amount) || 0;
      if (cash === 0 && online === 0 && total > 0) {
        if (tx.payment_mode === "cash") cash = total;
        else online = total;
      }
      feeCashGross = roundCurrency(feeCashGross + cash);
      feeOnlineGross = roundCurrency(feeOnlineGross + online);
    }

    let refundsCash = 0;
    let refundsOnline = 0;
    let refundCount = 0;
    for (const rf of refundsRes.data ?? []) {
      refundCount += 1;
      const amt = Number(rf.refund_amount) || 0;
      if (rf.refund_mode === "cash") {
        refundsCash = roundCurrency(refundsCash + amt);
      } else {
        refundsOnline = roundCurrency(refundsOnline + amt);
      }
    }

    const otherIncomeByCat = new Map<string, { cash: number; online: number; count: number }>();
    const expenseByCat = new Map<string, { cash: number; online: number; count: number }>();

    for (const m of accTxRes.data ?? []) {
      const cat = (m.category || "General").trim();
      const amt = Number(m.amount) || 0;
      const isCash = m.payment_mode === "cash";
      const targetMap = m.txn_type === "expense" ? expenseByCat : otherIncomeByCat;
      const prev = targetMap.get(cat) ?? { cash: 0, online: 0, count: 0 };
      if (isCash) prev.cash = roundCurrency(prev.cash + amt);
      else prev.online = roundCurrency(prev.online + amt);
      prev.count += 1;
      targetMap.set(cat, prev);
    }

    const rows: Record<string, unknown>[] = [];
    rows.push({
      Section: "INCOME",
      Category: "Fee Collections (Cash)",
      Entries: feeReceiptCount,
      Cash: feeCashGross,
      Online: 0,
      Total: feeCashGross,
    });
    rows.push({
      Section: "INCOME",
      Category: "Fee Collections (Online / UPI / Bank)",
      Entries: feeReceiptCount,
      Cash: 0,
      Online: feeOnlineGross,
      Total: feeOnlineGross,
    });
    if (refundsCash > 0 || refundsOnline > 0) {
      rows.push({
        Section: "INCOME (LESS)",
        Category: "Less: Fee Refunds",
        Entries: refundCount,
        Cash: -refundsCash,
        Online: -refundsOnline,
        Total: -roundCurrency(refundsCash + refundsOnline),
      });
    }

    let otherIncomeTotal = 0;
    for (const [cat, v] of Array.from(otherIncomeByCat.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      const t = roundCurrency(v.cash + v.online);
      otherIncomeTotal = roundCurrency(otherIncomeTotal + t);
      rows.push({
        Section: "INCOME",
        Category: cat,
        Entries: v.count,
        Cash: v.cash,
        Online: v.online,
        Total: t,
      });
    }

    let totalExpense = 0;
    for (const [cat, v] of Array.from(expenseByCat.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      const t = roundCurrency(v.cash + v.online);
      totalExpense = roundCurrency(totalExpense + t);
      rows.push({
        Section: "EXPENSE",
        Category: cat,
        Entries: v.count,
        Cash: v.cash,
        Online: v.online,
        Total: t,
      });
    }

    const netFeeIncome = roundCurrency(
      feeCashGross + feeOnlineGross - refundsCash - refundsOnline
    );
    const totalIncome = roundCurrency(netFeeIncome + otherIncomeTotal);
    const netSurplus = roundCurrency(totalIncome - totalExpense);

    return NextResponse.json({
      title: "Income & Expense Statement",
      period: `${from} to ${to}`,
      summary: [
        { label: "Fee Cash / Online", value: `₹${feeCashGross.toLocaleString("en-IN")} / ₹${feeOnlineGross.toLocaleString("en-IN")}` },
        { label: "Less: Refunds", value: `₹${roundCurrency(refundsCash + refundsOnline).toLocaleString("en-IN")}` },
        { label: "Total Income", value: `₹${totalIncome.toLocaleString("en-IN")}` },
        { label: "Total Expense", value: `₹${totalExpense.toLocaleString("en-IN")}` },
        {
          label: netSurplus >= 0 ? "Net Surplus" : "Net Deficit",
          value: `₹${Math.abs(netSurplus).toLocaleString("en-IN")}`,
        },
      ],
      rows,
      filename: `Income_Expense_Statement_${from}_${to}.xlsx`,
    });
  }

  // 2. Complete Staff & Teachers Directory
  if (report === "staff_list") {
    const [teachersRes, profilesRes] = await Promise.all([
      auth.supabase
        .from("teachers")
        .select(
          "id, user_profile_id, emp_code, full_name, designation, specialization, phone, email, joining_date, is_active"
        )
        .eq("school_id", schoolId)
        .order("full_name", { ascending: true })
        .returns<
          {
            id: string;
            user_profile_id: string | null;
            emp_code: string | null;
            full_name: string;
            designation: string | null;
            specialization: string | null;
            phone: string | null;
            email: string | null;
            joining_date: string | null;
            is_active: boolean;
          }[]
        >(),
      auth.supabase
        .from("user_profiles")
        .select(
          "id, full_name, emp_code, designation, role, phone, email, is_active, created_at"
        )
        .eq("school_id", schoolId)
        .in("role", ["school_admin", "accountant", "supervisor", "clerk"])
        .order("full_name", { ascending: true })
        .returns<
          {
            id: string;
            full_name: string;
            emp_code: string | null;
            designation: string | null;
            role: string;
            phone: string | null;
            email: string | null;
            is_active: boolean;
            created_at: string;
          }[]
        >(),
    ]);

    if (teachersRes.error || profilesRes.error) {
      return NextResponse.json(
        {
          error: `Failed to load staff directory: ${
            teachersRes.error?.message || profilesRes.error?.message
          }`,
        },
        { status: 500 }
      );
    }

    const teacherProfileIds = new Set(
      (teachersRes.data ?? [])
        .map((t) => t.user_profile_id)
        .filter((v): v is string => Boolean(v))
    );

    const teachingRows = (teachersRes.data ?? []).map((t) => ({
      Name: t.full_name,
      "Emp Code": t.emp_code ?? "",
      Group: "Teaching",
      Role: "teacher",
      Designation: t.designation || "Teacher",
      Phone: t.phone ?? "",
      Email: t.email ?? "",
      "Joining Date": t.joining_date ?? "",
      Status: t.is_active ? "Active" : "Inactive",
    }));

    const officeRows = (profilesRes.data ?? [])
      .filter((p) => !teacherProfileIds.has(p.id))
      .map((p) => ({
        Name: p.full_name,
        "Emp Code": p.emp_code ?? "",
        Group: "Office Staff",
        Role: p.role,
        Designation: p.designation || p.role.replace("_", " "),
        Phone: p.phone ?? "",
        Email: p.email ?? "",
        "Joining Date": p.created_at ? p.created_at.slice(0, 10) : "",
        Status: p.is_active ? "Active" : "Inactive",
      }));

    const rows = [...officeRows, ...teachingRows];
    const activeCount = rows.filter((r) => r.Status === "Active").length;

    return NextResponse.json({
      title: "Complete Staff & Teachers Directory",
      period: `As of ${todayIst}`,
      summary: [
        { label: "Total Personnel", value: String(rows.length) },
        { label: "Teaching Staff", value: String(teachingRows.length) },
        { label: "Office Staff", value: String(officeRows.length) },
        { label: "Active", value: String(activeCount) },
      ],
      rows,
      filename: `Staff_Directory_${todayIst}.xlsx`,
    });
  }

  // 3. Admissions Pipeline & Enrollments
  if (report === "admissions_report") {
    const validStages = new Set([
      "registered",
      "admitted",
      "enrolled",
      "rejected",
      "cancelled",
    ]);

    let query = auth.supabase
      .from("admission_applications")
      .select(
        "reg_no, stage, student_name, father_name, phone, village, applying_class_id, reg_fee_amount, reg_receipt_no, admission_fee_amount, admission_receipt_no, payment_mode, created_at"
      )
      .eq("school_id", schoolId)
      .gte("created_at", `${from}T00:00:00+05:30`)
      .lte("created_at", `${to}T23:59:59+05:30`)
      .order("created_at", { ascending: false });

    if (stageFilter && stageFilter !== "all" && validStages.has(stageFilter)) {
      query = query.eq("stage", stageFilter);
    }

    const [appsRes, classesRes] = await Promise.all([
      query.returns<
        {
          reg_no: string;
          stage: string;
          student_name: string;
          father_name: string | null;
          phone: string;
          village: string | null;
          applying_class_id: string | null;
          reg_fee_amount: number;
          reg_receipt_no: string | null;
          admission_fee_amount: number;
          admission_receipt_no: string | null;
          payment_mode: string | null;
          created_at: string;
        }[]
      >(),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string; section: string }[]>(),
    ]);

    if (appsRes.error) {
      return NextResponse.json(
        { error: `Failed to generate admissions report: ${appsRes.error.message}` },
        { status: 500 }
      );
    }

    const classMap = new Map(
      (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
    );

    const apps = appsRes.data ?? [];
    let totalRegFee = 0;
    let totalAdmFee = 0;
    let enrolledCount = 0;

    const rows = apps.map((a) => {
      const regFee = roundCurrency(Number(a.reg_fee_amount) || 0);
      const admFee = roundCurrency(Number(a.admission_fee_amount) || 0);
      totalRegFee = roundCurrency(totalRegFee + regFee);
      totalAdmFee = roundCurrency(totalAdmFee + admFee);
      if (a.stage === "enrolled") enrolledCount += 1;
      return {
        "Reg No": a.reg_no,
        Date: a.created_at ? a.created_at.slice(0, 10) : "",
        Student: a.student_name,
        "Father Name": a.father_name ?? "",
        Phone: a.phone,
        Village: a.village ?? "",
        Class: a.applying_class_id ? classMap.get(a.applying_class_id) ?? "" : "",
        Stage: a.stage.toUpperCase(),
        "Reg Fee": regFee,
        "Reg Receipt": a.reg_receipt_no ?? "",
        "Admission Fee": admFee,
        "Adm Receipt": a.admission_receipt_no ?? "",
        "Total Fee": roundCurrency(regFee + admFee),
        Mode: a.payment_mode ?? "",
      };
    });

    const convRate =
      apps.length > 0
        ? Math.round((enrolledCount / apps.length) * 1000) / 10
        : 0;

    return NextResponse.json({
      title: "Admissions Pipeline & Enrollments Report",
      period: `${from} to ${to}${stageFilter !== "all" ? ` · Stage: ${stageFilter.toUpperCase()}` : ""}`,
      summary: [
        { label: "Total Applications", value: String(apps.length) },
        { label: "Enrolled", value: String(enrolledCount) },
        { label: "Conversion Rate", value: `${convRate}%` },
        { label: "Reg Fee Collected", value: `₹${totalRegFee.toLocaleString("en-IN")}` },
        { label: "Adm Fee Collected", value: `₹${totalAdmFee.toLocaleString("en-IN")}` },
        {
          label: "Total Collected",
          value: `₹${roundCurrency(totalRegFee + totalAdmFee).toLocaleString("en-IN")}`,
        },
      ],
      rows,
      filename: `Admissions_Report_${from}_${to}.xlsx`,
    });
  }

  // 4. Admin & Staff Audit Trail (strictly school_admin only)
  if (report === "activity_log") {
    let query = auth.supabase
      .from("audit_logs")
      .select("id, user_id, action, entity_type, details, created_at")
      .eq("school_id", schoolId)
      .gte("created_at", `${from}T00:00:00+05:30`)
      .lte("created_at", `${to}T23:59:59+05:30`)
      .order("created_at", { ascending: false })
      .limit(500);

    if (actionFilter && actionFilter !== "all") {
      query = query.eq("action", actionFilter);
    }

    const [logsRes, profilesRes] = await Promise.all([
      query.returns<
        {
          id: string;
          user_id: string | null;
          action: string;
          entity_type: string | null;
          details: Record<string, unknown> | null;
          created_at: string;
        }[]
      >(),
      auth.supabase
        .from("user_profiles")
        .select("id, full_name, role")
        .eq("school_id", schoolId)
        .returns<{ id: string; full_name: string; role: string }[]>(),
    ]);

    if (logsRes.error) {
      return NextResponse.json(
        { error: `Failed to fetch audit trail: ${logsRes.error.message}` },
        { status: 500 }
      );
    }

    const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
    const actionSet = new Set<string>();

    const rows = (logsRes.data ?? []).map((l) => {
      actionSet.add(l.action);
      const actor = l.user_id ? profileMap.get(l.user_id) : undefined;
      return {
        "Timestamp (IST)": formatIstTimestamp(l.created_at),
        Action: l.action,
        Actor: actor?.full_name ?? "System / Super Admin",
        Role: actor?.role ?? "",
        Entity: l.entity_type ?? "",
        Details: JSON.stringify(l.details ?? {}).slice(0, 240),
      };
    });

    return NextResponse.json({
      title: "Admin & Staff Activity Audit Trail",
      period: `${from} to ${to}${actionFilter !== "all" ? ` · Action: ${actionFilter}` : ""}`,
      actions: Array.from(actionSet).sort(),
      summary: [
        { label: "Total Events", value: String(rows.length) },
        { label: "Distinct Actions", value: String(actionSet.size) },
      ],
      rows,
      filename: `Audit_Trail_${from}_${to}.xlsx`,
    });
  }

  return NextResponse.json(
    { error: "Unknown report type or missing required parameter." },
    { status: 400 }
  );
}
