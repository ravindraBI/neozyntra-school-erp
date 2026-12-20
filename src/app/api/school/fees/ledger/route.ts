import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidUuid } from "@/lib/super-admin/validation";
import type {
  FeeTransactionRecord,
  SiblingLedgerSummary,
  StudentFeeDueItem,
  StudentLedgerResponse,
} from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;

interface RawStudentJoinRow {
  id: string;
  admission_no: string;
  full_name: string;
  father_name: string;
  phone: string;
  status: string;
  family_id: string | null;
  families: { family_code: string } | { family_code: string }[] | null;
}

interface RawDueRow {
  id: string;
  school_id: string;
  academic_session_id: string;
  student_id: string;
  fee_head_id: string;
  billing_period: string;
  due_date: string;
  base_amount: number;
  concession_amount: number;
  net_amount: number | null;
  paid_amount: number;
  status: string;
  remarks: string | null;
  created_at: string;
  updated_at: string;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const studentId = (searchParams.get("studentId") ?? "").trim();
  const schoolId = auth.school.id;

  if (!isValidUuid(studentId)) {
    return NextResponse.json(
      { error: "Valid studentId query parameter is required." },
      { status: 400 }
    );
  }

  const [studentRes, sessionRes] = await Promise.all([
    auth.supabase
      .from("students")
      .select(
        "id, admission_no, full_name, father_name, phone, status, family_id, families(family_code)"
      )
      .eq("id", studentId)
      .eq("school_id", schoolId)
      .maybeSingle<RawStudentJoinRow>(),
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
  ]);

  if (studentRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch student: ${studentRes.error.message}` },
      { status: 500 }
    );
  }
  if (!studentRes.data) {
    return NextResponse.json({ error: "Student not found." }, { status: 404 });
  }
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }

  const joinedFam = Array.isArray(studentRes.data.families)
    ? studentRes.data.families[0]
    : studentRes.data.families;
  const familyCode = joinedFam?.family_code ?? null;
  const student = {
    id: studentRes.data.id,
    admission_no: studentRes.data.admission_no,
    full_name: studentRes.data.full_name,
    father_name: studentRes.data.father_name,
    phone: studentRes.data.phone,
    status: studentRes.data.status,
    family_id: studentRes.data.family_id,
  };
  const session = sessionRes.session;

  if (!session) {
    const empty: StudentLedgerResponse = {
      activeSessionId: null,
      activeSessionName: null,
      student: {
        ...student,
        family_code: familyCode,
        class_id: null,
        class_name: null,
        class_section: null,
        roll_no: null,
      },
      dues: [],
      transactions: [],
      summary: { totalNet: 0, totalPaid: 0, totalPending: 0 },
      familyLedger: null,
    };
    return NextResponse.json(empty, { status: 200 });
  }

  const [enrollRes, classesRes, headsRes, duesRes, txRes, sibRowsRes] =
    await Promise.all([
      auth.supabase
        .from("student_enrollments")
        .select("class_id, roll_no")
        .eq("school_id", schoolId)
        .eq("academic_session_id", session.id)
        .eq("student_id", student.id)
        .maybeSingle<{ class_id: string; roll_no: string | null }>(),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string; section: string }[]>(),
      auth.supabase
        .from("fee_heads")
        .select("id, name")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string }[]>(),
      auth.supabase
        .from("student_fee_dues")
        .select(
          "id, school_id, academic_session_id, student_id, fee_head_id, billing_period, due_date, base_amount, concession_amount, net_amount, paid_amount, status, remarks, created_at, updated_at"
        )
        .eq("school_id", schoolId)
        .eq("academic_session_id", session.id)
        .eq("student_id", student.id)
        .order("due_date", { ascending: true })
        .order("created_at", { ascending: true })
        .returns<RawDueRow[]>(),
      auth.supabase
        .from("fee_transactions")
        .select(
          "id, school_id, academic_session_id, student_id, family_id, receipt_no, payment_date, total_amount, payment_mode, reference_no, remarks, collected_by, status, cancelled_at, cancelled_by, cancelled_reason, created_at"
        )
        .eq("school_id", schoolId)
        .eq("academic_session_id", session.id)
        .eq("student_id", student.id)
        .order("payment_date", { ascending: false })
        .order("created_at", { ascending: false })
        .returns<FeeTransactionRecord[]>(),
      student.family_id
        ? auth.supabase
            .from("students")
            .select("id, admission_no, full_name")
            .eq("school_id", schoolId)
            .eq("family_id", student.family_id)
            .order("full_name", { ascending: true })
            .returns<{ id: string; admission_no: string; full_name: string }[]>()
        : Promise.resolve({
            data: [] as { id: string; admission_no: string; full_name: string }[],
          }),
    ]);

  if (duesRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch student dues: ${duesRes.error.message}` },
      { status: 500 }
    );
  }
  if (txRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch student receipts: ${txRes.error.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const headMap = new Map((headsRes.data ?? []).map((h) => [h.id, h.name]));
  const studentClass = enrollRes.data
    ? classMap.get(enrollRes.data.class_id)
    : undefined;
  const classLabel = studentClass
    ? `${studentClass.name} - ${studentClass.section}`
    : "—";

  let totalNet = 0;
  let totalPaid = 0;
  let totalPending = 0;

  const dues: StudentFeeDueItem[] = (duesRes.data ?? []).map((row) => {
    const base = Number(row.base_amount);
    const concession = Number(row.concession_amount);
    const net =
      row.net_amount !== null && row.net_amount !== undefined
        ? Number(row.net_amount)
        : roundCurrency(base - concession);
    const paid = Number(row.paid_amount);
    const balance = Math.max(0, roundCurrency(net - paid));

    if (row.status !== "waived") {
      totalNet = roundCurrency(totalNet + net);
      totalPaid = roundCurrency(totalPaid + paid);
      totalPending = roundCurrency(totalPending + balance);
    }

    return {
      ...row,
      base_amount: base,
      concession_amount: concession,
      net_amount: net,
      paid_amount: paid,
      balance_amount: balance,
      student_name: student.full_name,
      admission_no: student.admission_no,
      class_id: enrollRes.data?.class_id ?? null,
      class_label: classLabel,
      fee_head_name: headMap.get(row.fee_head_id) ?? "Fee",
    };
  });

  const transactions: FeeTransactionRecord[] = (txRes.data ?? []).map((tx) => ({
    ...tx,
    total_amount: Number(tx.total_amount),
  }));

  // Build Family / Sibling Ledger if student belongs to a family
  let familyLedger: StudentLedgerResponse["familyLedger"] = null;
  if (student.family_id) {
    const siblingsList = sibRowsRes.data ?? [];
    if (siblingsList.length > 1) {
      const siblingIds = siblingsList.map((s) => s.id);
      const [sibEnrollRes, sibDuesRes] = await Promise.all([
        auth.supabase
          .from("student_enrollments")
          .select("student_id, class_id")
          .eq("school_id", schoolId)
          .eq("academic_session_id", session.id)
          .in("student_id", siblingIds)
          .returns<{ student_id: string; class_id: string }[]>(),
        auth.supabase
          .from("student_fee_dues")
          .select("student_id, base_amount, concession_amount, net_amount, paid_amount, status")
          .eq("school_id", schoolId)
          .eq("academic_session_id", session.id)
          .in("student_id", siblingIds)
          .in("status", ["unpaid", "partial"])
          .returns<
            {
              student_id: string;
              base_amount: number;
              concession_amount: number;
              net_amount: number | null;
              paid_amount: number;
              status: string;
            }[]
          >(),
      ]);

      const sibClassMap = new Map<string, string>();
      for (const e of sibEnrollRes.data ?? []) {
        const cls = classMap.get(e.class_id);
        if (cls) sibClassMap.set(e.student_id, `${cls.name} - ${cls.section}`);
      }

      const pendingByStudent = new Map<string, number>();
      for (const d of sibDuesRes.data ?? []) {
        const net =
          d.net_amount !== null && d.net_amount !== undefined
            ? Number(d.net_amount)
            : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
        const bal = Math.max(0, roundCurrency(net - Number(d.paid_amount)));
        pendingByStudent.set(
          d.student_id,
          roundCurrency((pendingByStudent.get(d.student_id) ?? 0) + bal)
        );
      }

      let combinedPending = 0;
      const summaries: SiblingLedgerSummary[] = siblingsList.map((sib) => {
        const pending = pendingByStudent.get(sib.id) ?? 0;
        combinedPending = roundCurrency(combinedPending + pending);
        return {
          student_id: sib.id,
          admission_no: sib.admission_no,
          full_name: sib.full_name,
          class_label: sibClassMap.get(sib.id) ?? "—",
          pending_amount: pending,
          is_current: sib.id === student.id,
        };
      });

      familyLedger = {
        familyCode,
        combinedPending,
        siblings: summaries,
      };
    }
  }

  const response: StudentLedgerResponse = {
    activeSessionId: session.id,
    activeSessionName: session.name,
    student: {
      ...student,
      family_code: familyCode,
      class_id: enrollRes.data?.class_id ?? null,
      class_name: studentClass?.name ?? null,
      class_section: studentClass?.section ?? null,
      roll_no: enrollRes.data?.roll_no ?? null,
    },
    dues,
    transactions,
    summary: { totalNet, totalPaid, totalPending },
    familyLedger,
  };

  return NextResponse.json(response, { status: 200 });
}
