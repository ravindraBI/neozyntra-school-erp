import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { roundCurrency } from "@/lib/fees/calc";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import { dateToIndianWords } from "@/lib/utils/date-to-words";
import {
  TC_DISCONTINUATION_CATEGORIES,
  TC_DOC_TYPES,
  type TcDocType,
  type TcRecordItem,
} from "@/types/sprint4b";

const VALID_DISCONTINUE_SET = new Set<string>(
  TC_DISCONTINUATION_CATEGORIES.map((c) => c.value)
);

const TC_SELECT_COLUMNS =
  "id, school_id, academic_session_id, student_id, tc_number, doc_type, issue_date, last_class_studied, date_of_leaving, reason_for_leaving, conduct, promoted_to, fee_dues_cleared, remarks, status, issued_by, created_at, book_no, sr_no, scholar_no, last_attendance_date, discontinuation_category, dob_in_words, reinstated_at, reinstated_by, reinstate_reason";

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const docType = (searchParams.get("docType") ?? "all").trim().toLowerCase();
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const schoolId = auth.school.id;

  let query = auth.supabase
    .from("tc_records")
    .select(TC_SELECT_COLUMNS)
    .eq("school_id", schoolId)
    .order("created_at", { ascending: false });

  if (docType !== "all" && (TC_DOC_TYPES as readonly string[]).includes(docType)) {
    query = query.eq("doc_type", docType);
  }

  const [recordsRes, studentsRes, duesRes] = await Promise.all([
    query.returns<
      Omit<
        TcRecordItem,
        | "student_name"
        | "admission_no"
        | "student_scholar_no"
        | "father_name"
        | "mother_name"
        | "dob"
        | "pending_fee_amount"
      >[]
    >(),
    auth.supabase
      .from("students")
      .select("id, full_name, admission_no, scholar_no, father_name, mother_name, dob")
      .eq("school_id", schoolId)
      .returns<
        {
          id: string;
          full_name: string;
          admission_no: string;
          scholar_no: string | null;
          father_name: string;
          mother_name: string | null;
          dob: string | null;
        }[]
      >(),
    auth.supabase
      .from("student_fee_dues")
      .select("student_id, base_amount, concession_amount, net_amount, paid_amount")
      .eq("school_id", schoolId)
      .in("status", ["unpaid", "partial"])
      .returns<
        {
          student_id: string;
          base_amount: number;
          concession_amount: number;
          net_amount: number | null;
          paid_amount: number;
        }[]
      >(),
  ]);

  if (recordsRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch certificates: ${recordsRes.error.message}` },
      { status: 500 }
    );
  }

  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
  const pendingMap = new Map<string, number>();
  for (const d of duesRes.data ?? []) {
    const net =
      d.net_amount !== null && d.net_amount !== undefined
        ? Number(d.net_amount)
        : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
    const bal = Math.max(0, roundCurrency(net - Number(d.paid_amount)));
    pendingMap.set(
      d.student_id,
      roundCurrency((pendingMap.get(d.student_id) ?? 0) + bal)
    );
  }

  const allItems: TcRecordItem[] = (recordsRes.data ?? []).map((row) => {
    const st = studentMap.get(row.student_id);
    return {
      ...row,
      student_name: st?.full_name ?? "Unknown",
      admission_no: st?.admission_no ?? "",
      student_scholar_no: st?.scholar_no ?? null,
      father_name: st?.father_name ?? "",
      mother_name: st?.mother_name ?? null,
      dob: st?.dob ?? null,
      pending_fee_amount: pendingMap.get(row.student_id) ?? 0,
    };
  });

  const filtered = search
    ? allItems.filter((item) => {
        const hay = [
          item.tc_number,
          item.book_no ?? "",
          item.sr_no ?? "",
          item.scholar_no ?? "",
          item.student_name,
          item.admission_no,
          item.father_name,
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(search);
      })
    : allItems;

  return NextResponse.json(
    {
      records: filtered,
      counts: {
        tc: allItems.filter((r) => r.doc_type === "tc" && r.status === "issued")
          .length,
        bonafide: allItems.filter(
          (r) => r.doc_type === "bonafide" && r.status === "issued"
        ).length,
        character: allItems.filter(
          (r) => r.doc_type === "character" && r.status === "issued"
        ).length,
        reinstated: allItems.filter((r) => Boolean(r.reinstated_at)).length,
      },
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
      },
    }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin", "clerk"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const schoolId = auth.school.id;
  const studentId = String(body.student_id ?? "").trim();
  const docTypeRaw = String(body.doc_type ?? "tc").trim().toLowerCase();
  const issueDate = String(body.issue_date ?? getTodayDateString()).trim();
  const dateOfLeaving = body.date_of_leaving
    ? String(body.date_of_leaving).trim()
    : null;
  const lastAttDate = body.last_attendance_date
    ? String(body.last_attendance_date).trim()
    : null;

  if (!isValidUuid(studentId)) {
    return NextResponse.json({ error: "Select a valid student." }, { status: 400 });
  }
  if (!(TC_DOC_TYPES as readonly string[]).includes(docTypeRaw)) {
    return NextResponse.json(
      { error: "doc_type must be tc, bonafide, or character." },
      { status: 400 }
    );
  }
  const docType = docTypeRaw as TcDocType;
  if (!isValidIsoDate(issueDate)) {
    return NextResponse.json({ error: "Invalid issue_date." }, { status: 400 });
  }
  if (dateOfLeaving && !isValidIsoDate(dateOfLeaving)) {
    return NextResponse.json(
      { error: "Invalid date_of_leaving." },
      { status: 400 }
    );
  }
  if (lastAttDate && !isValidIsoDate(lastAttDate)) {
    return NextResponse.json(
      { error: "Invalid last_attendance_date." },
      { status: 400 }
    );
  }

  const rawCategory = body.discontinuation_category
    ? String(body.discontinuation_category).trim()
    : null;
  const discontinuationCategory =
    rawCategory && VALID_DISCONTINUE_SET.has(rawCategory)
      ? rawCategory
      : docType === "tc"
        ? "2. Left School With T.C"
        : null;

  const [sessionRes, studentRes, settingsRes, duesRes, existingTcRes] =
    await Promise.all([
      resolveSchoolSession(
        auth.supabase,
        schoolId,
        body.academic_session_id ? String(body.academic_session_id) : null
      ),
      auth.supabase
        .from("students")
        .select("id, full_name, admission_no, scholar_no, dob, status")
        .eq("id", studentId)
        .eq("school_id", schoolId)
        .maybeSingle<{
          id: string;
          full_name: string;
          admission_no: string;
          scholar_no: string | null;
          dob: string | null;
          status: string;
        }>(),
      auth.supabase
        .from("school_settings")
        .select("tc_prefix")
        .eq("school_id", schoolId)
        .maybeSingle<{ tc_prefix: string }>(),
      auth.supabase
        .from("student_fee_dues")
        .select("base_amount, concession_amount, net_amount, paid_amount")
        .eq("school_id", schoolId)
        .eq("student_id", studentId)
        .in("status", ["unpaid", "partial"])
        .returns<
          {
            base_amount: number;
            concession_amount: number;
            net_amount: number | null;
            paid_amount: number;
          }[]
        >(),
      auth.supabase
        .from("tc_records")
        .select("tc_number")
        .eq("school_id", schoolId)
        .eq("doc_type", docType)
        .returns<{ tc_number: string }[]>(),
    ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  if (!studentRes.data) {
    return NextResponse.json({ error: "Student not found." }, { status: 404 });
  }

  const pendingAmount = (duesRes.data ?? []).reduce((sum, d) => {
    const net =
      d.net_amount !== null && d.net_amount !== undefined
        ? Number(d.net_amount)
        : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
    return roundCurrency(sum + Math.max(0, net - Number(d.paid_amount)));
  }, 0);

  const feeCleared = pendingAmount <= 0 ? true : Boolean(body.fee_dues_cleared);

  const basePrefix = (settingsRes.data?.tc_prefix || "TC").trim().toUpperCase();
  const prefix =
    docType === "bonafide" ? "BON" : docType === "character" ? "CHR" : basePrefix;
  const year = issueDate.slice(0, 4);
  const existingSet = new Set((existingTcRes.data ?? []).map((r) => r.tc_number));

  const bookNo = body.book_no ? String(body.book_no).trim().slice(0, 30) : null;
  const srNo = body.sr_no ? String(body.sr_no).trim().slice(0, 30) : null;
  const scholarNo = body.scholar_no
    ? String(body.scholar_no).trim().slice(0, 40)
    : studentRes.data.scholar_no ?? null;
  const dobInWords = body.dob_in_words
    ? String(body.dob_in_words).trim().slice(0, 140)
    : dateToIndianWords(studentRes.data.dob) || null;

  let seq = existingSet.size + 1;
  let inserted: { id: string; tc_number: string } | null = null;
  let lastError: string | null = null;

  for (let attempt = 0; attempt < 15; attempt++) {
    const candidate = `${prefix}-${year}-${String(seq).padStart(4, "0")}`;
    if (existingSet.has(candidate)) {
      seq += 1;
      continue;
    }

    const { data, error } = await auth.supabase
      .from("tc_records")
      .insert({
        school_id: schoolId,
        academic_session_id: sessionRes.session.id,
        student_id: studentId,
        tc_number: candidate,
        doc_type: docType,
        issue_date: issueDate,
        last_class_studied: body.last_class_studied
          ? String(body.last_class_studied).trim().slice(0, 60)
          : null,
        date_of_leaving: dateOfLeaving,
        reason_for_leaving: body.reason_for_leaving
          ? String(body.reason_for_leaving).trim().slice(0, 200)
          : null,
        conduct: String(body.conduct ?? "Good").trim().slice(0, 40) || "Good",
        promoted_to: body.promoted_to
          ? String(body.promoted_to).trim().slice(0, 60)
          : null,
        fee_dues_cleared: feeCleared,
        remarks: body.remarks
          ? String(body.remarks).trim().slice(0, 300)
          : pendingAmount > 0 && !feeCleared
            ? `Issued with pending fee balance of ₹${pendingAmount}`
            : null,
        status: "issued",
        issued_by: auth.profile.id,
        book_no: bookNo,
        sr_no: srNo,
        scholar_no: scholarNo,
        last_attendance_date: lastAttDate,
        discontinuation_category: discontinuationCategory,
        dob_in_words: dobInWords,
      })
      .select("id, tc_number")
      .single<{ id: string; tc_number: string }>();

    if (!error && data) {
      inserted = data;
      break;
    }
    if (error?.code === "23505") {
      seq += 1;
      lastError = error.message;
      continue;
    }
    lastError = error?.message ?? "Insert failed";
    break;
  }

  if (!inserted) {
    return NextResponse.json(
      { error: `Failed to issue certificate: ${lastError ?? "Unknown error"}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();

  if (docType === "tc") {
    const nextStatus =
      discontinuationCategory === "1. Absent of Many Days" ||
      discontinuationCategory === "3. Left School Without T.C"
        ? "discontinued"
        : "tc_issued";
    await Promise.all([
      supabaseAdmin
        .from("students")
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq("id", studentId)
        .eq("school_id", schoolId),
      supabaseAdmin
        .from("student_enrollments")
        .update({ enrollment_status: nextStatus })
        .eq("student_id", studentId)
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionRes.session.id),
    ]);
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "TC_ISSUED",
    entity_type: "tc_record",
    details: {
      tc_id: inserted.id,
      tc_number: inserted.tc_number,
      doc_type: docType,
      student_id: studentId,
      student_name: studentRes.data.full_name,
      admission_no: studentRes.data.admission_no,
      scholar_no: scholarNo,
      book_no: bookNo,
      sr_no: srNo,
      discontinuation_category: discontinuationCategory,
      pending_fee_amount: pendingAmount,
    },
  });

  return NextResponse.json(
    { id: inserted.id, tc_number: inserted.tc_number, pendingAmount },
    { status: 201 }
  );
}
