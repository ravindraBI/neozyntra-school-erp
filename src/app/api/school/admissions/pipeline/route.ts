import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatTenDigitIndianPhone } from "@/lib/attendance/format";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";

const ADMISSION_ROLES = ["school_admin", "clerk"] as const;
const VALID_STAGES = [
  "registered",
  "admitted",
  "enrolled",
  "rejected",
  "cancelled",
] as const;

export interface AdmissionApplicationItem {
  id: string;
  school_id: string;
  academic_session_id: string | null;
  reg_no: string;
  stage: string;
  student_name: string;
  gender: string | null;
  dob: string | null;
  applying_class_id: string | null;
  applying_class_label: string | null;
  father_name: string | null;
  mother_name: string | null;
  phone: string;
  whatsapp_number: string | null;
  village: string | null;
  previous_school: string | null;
  reg_fee_amount: number;
  reg_receipt_no: string | null;
  admission_fee_amount: number;
  admission_receipt_no: string | null;
  payment_mode: string | null;
  notes: string | null;
  converted_student_id: string | null;
  created_at: string;
  updated_at: string;
}

async function generateSequentialCode(
  supabase: Parameters<typeof resolveSchoolSession>[0],
  schoolId: string,
  column: "reg_no" | "reg_receipt_no",
  prefix: string,
  year: number
): Promise<string> {
  const stem = `${prefix}-${year}-`;
  const { data } = await supabase
    .from("admission_applications")
    .select(column)
    .eq("school_id", schoolId)
    .ilike(column, `${stem}%`)
    .returns<Record<string, string | null>[]>();

  let maxNum = 0;
  for (const row of data ?? []) {
    const raw = String(row[column] ?? "");
    const num = Number.parseInt(raw.slice(stem.length), 10);
    if (Number.isFinite(num) && num > maxNum) maxNum = num;
  }
  return `${stem}${String(maxNum + 1).padStart(3, "0")}`;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser(ADMISSION_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const stageFilter = (searchParams.get("stage") ?? "all").trim().toLowerCase();
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const schoolId = auth.school.id;

  const [sessionRes, classesRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
  ]);

  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }

  let q = auth.supabase
    .from("admission_applications")
    .select(
      "id, school_id, academic_session_id, reg_no, stage, student_name, gender, dob, applying_class_id, father_name, mother_name, phone, whatsapp_number, village, previous_school, reg_fee_amount, reg_receipt_no, admission_fee_amount, admission_receipt_no, payment_mode, notes, converted_student_id, created_at, updated_at"
    )
    .eq("school_id", schoolId)
    .order("created_at", { ascending: false });

  if (sessionRes.session) {
    q = q.or(
      `academic_session_id.eq.${sessionRes.session.id},academic_session_id.is.null`
    );
  }

  const { data: rows, error } = await q.returns<
    Omit<AdmissionApplicationItem, "applying_class_label">[]
  >();

  if (error) {
    return NextResponse.json(
      { error: `Failed to load admission pipeline: ${error.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );

  const stageCounts: Record<string, number> = {
    all: 0,
    registered: 0,
    admitted: 0,
    enrolled: 0,
    rejected: 0,
    cancelled: 0,
  };

  const allItems: AdmissionApplicationItem[] = (rows ?? []).map((r) => {
    stageCounts.all += 1;
    if (r.stage in stageCounts) stageCounts[r.stage] += 1;
    return {
      ...r,
      reg_fee_amount: Number(r.reg_fee_amount ?? 0),
      admission_fee_amount: Number(r.admission_fee_amount ?? 0),
      applying_class_label: r.applying_class_id
        ? classMap.get(r.applying_class_id) ?? null
        : null,
    };
  });

  const filtered = allItems.filter((item) => {
    if (
      stageFilter !== "all" &&
      (VALID_STAGES as readonly string[]).includes(stageFilter) &&
      item.stage !== stageFilter
    ) {
      return false;
    }
    if (search) {
      const hay = `${item.reg_no} ${item.student_name} ${item.father_name ?? ""} ${item.phone} ${item.village ?? ""} ${item.applying_class_label ?? ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return NextResponse.json(
    {
      applications: filtered,
      stageCounts,
      classes: classesRes.data ?? [],
      activeSessionId: sessionRes.session?.id ?? null,
      activeSessionName: sessionRes.session?.name ?? null,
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
  const auth = await requireSchoolUser(ADMISSION_ROLES);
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
  const studentName = String(body.student_name ?? "").trim().slice(0, 120);
  const fatherName = String(body.father_name ?? "").trim().slice(0, 120) || null;
  const motherName = String(body.mother_name ?? "").trim().slice(0, 120) || null;
  const rawPhone = String(body.phone ?? "").trim();
  const phone = formatTenDigitIndianPhone(rawPhone);
  const whatsappRaw = String(body.whatsapp_number ?? "").trim();
  const whatsappNumber = whatsappRaw ? formatTenDigitIndianPhone(whatsappRaw) : null;
  const gender = String(body.gender ?? "").trim() || null;
  const dobRaw = String(body.dob ?? "").trim();
  const dob = dobRaw && isValidIsoDate(dobRaw) ? dobRaw : null;
  const applyingClassId = String(body.applying_class_id ?? "").trim() || null;
  const village = String(body.village ?? "").trim().slice(0, 120) || null;
  const previousSchool =
    String(body.previous_school ?? "").trim().slice(0, 160) || null;
  const regFeeAmount = Math.max(0, Number(body.reg_fee_amount ?? 0) || 0);
  const paymentMode =
    String(body.payment_mode ?? "cash").trim().toLowerCase() || "cash";
  const notes = String(body.notes ?? "").trim().slice(0, 600) || null;
  const sessionParam =
    typeof body.academic_session_id === "string"
      ? body.academic_session_id
      : null;

  if (studentName.length < 2) {
    return NextResponse.json(
      { error: "Student name is required (min 2 characters)." },
      { status: 400 }
    );
  }
  if (!phone || !/^[6-9]\d{9}$/.test(phone)) {
    return NextResponse.json(
      { error: "A valid 10-digit Indian mobile number is required." },
      { status: 400 }
    );
  }
  if (applyingClassId && !isValidUuid(applyingClassId)) {
    return NextResponse.json(
      { error: "Invalid applying class ID." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    sessionParam
  );
  const yearMatch = sessionRes.session?.name.match(/\d{4}/);
  const year = yearMatch ? Number(yearMatch[0]) : new Date().getFullYear();

  const regNo = await generateSequentialCode(
    auth.supabase,
    schoolId,
    "reg_no",
    "REG",
    year
  );
  const regReceiptNo =
    regFeeAmount > 0
      ? await generateSequentialCode(
          auth.supabase,
          schoolId,
          "reg_receipt_no",
          "REGF",
          year
        )
      : null;

  const { data: inserted, error } = await auth.supabase
    .from("admission_applications")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionRes.session?.id ?? null,
      reg_no: regNo,
      stage: "registered",
      student_name: studentName,
      gender,
      dob,
      applying_class_id: applyingClassId,
      father_name: fatherName,
      mother_name: motherName,
      phone,
      whatsapp_number: whatsappNumber,
      village,
      previous_school: previousSchool,
      reg_fee_amount: regFeeAmount,
      reg_receipt_no: regReceiptNo,
      admission_fee_amount: 0,
      payment_mode: paymentMode,
      notes,
      created_by: auth.profile.id,
    })
    .select(
      "id, school_id, academic_session_id, reg_no, stage, student_name, gender, dob, applying_class_id, father_name, mother_name, phone, whatsapp_number, village, previous_school, reg_fee_amount, reg_receipt_no, admission_fee_amount, admission_receipt_no, payment_mode, notes, converted_student_id, created_at, updated_at"
    )
    .single();

  if (error || !inserted) {
    return NextResponse.json(
      { error: `Failed to register application: ${error?.message ?? "Unknown error"}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "ADMISSION_REGISTERED",
    entity_type: "admission_application",
    details: {
      application_id: inserted.id,
      reg_no: regNo,
      student_name: studentName,
      reg_fee_amount: regFeeAmount,
      reg_receipt_no: regReceiptNo,
    },
  });

  return NextResponse.json({ application: inserted }, { status: 201 });
}
