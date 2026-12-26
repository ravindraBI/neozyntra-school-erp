import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import { TC_DISCONTINUATION_CATEGORIES } from "@/types/sprint4b";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const VALID_DISCONTINUE_SET = new Set<string>(
  TC_DISCONTINUATION_CATEGORIES.map((c) => c.value)
);

const TC_SELECT_COLUMNS =
  "id, school_id, academic_session_id, student_id, tc_number, doc_type, issue_date, last_class_studied, date_of_leaving, reason_for_leaving, conduct, promoted_to, fee_dues_cleared, remarks, status, issued_by, created_at, book_no, sr_no, scholar_no, last_attendance_date, discontinuation_category, dob_in_words, reinstated_at, reinstated_by, reinstate_reason";

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid certificate ID." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const { data: rec, error } = await auth.supabase
    .from("tc_records")
    .select(TC_SELECT_COLUMNS)
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<Record<string, unknown> & { student_id: string; academic_session_id: string }>();

  if (error || !rec) {
    return NextResponse.json({ error: "Certificate not found." }, { status: 404 });
  }

  const [schoolRes, settingsRes, studentRes, sessionRes] = await Promise.all([
    auth.supabase
      .from("schools")
      .select("name, school_code, logo_url, address, phone, email")
      .eq("id", schoolId)
      .single(),
    auth.supabase
      .from("school_settings")
      .select("principal_signature_url, school_stamp_url, tagline, udise_code")
      .eq("school_id", schoolId)
      .maybeSingle<{
        principal_signature_url: string | null;
        school_stamp_url: string | null;
        tagline: string | null;
        udise_code: string | null;
      }>(),
    auth.supabase
      .from("students")
      .select(
        "full_name, admission_no, scholar_no, father_name, mother_name, gender, dob, admission_date, category, caste, religion, nationality, pen_no, apaar_id, samagra_id, aadhaar_no, address"
      )
      .eq("id", rec.student_id)
      .eq("school_id", schoolId)
      .single(),
    auth.supabase
      .from("academic_sessions")
      .select("name")
      .eq("id", rec.academic_session_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ name: string }>(),
  ]);

  return NextResponse.json(
    {
      record: rec,
      school: schoolRes.data,
      settings: settingsRes.data ?? {
        principal_signature_url: null,
        school_stamp_url: null,
        tagline: null,
        udise_code: null,
      },
      student: studentRes.data,
      sessionName: sessionRes.data?.name ?? "",
    },
    { status: 200 }
  );
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid certificate ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {};

  if ("book_no" in body) {
    updates.book_no = body.book_no ? String(body.book_no).trim().slice(0, 30) : null;
  }
  if ("sr_no" in body) {
    updates.sr_no = body.sr_no ? String(body.sr_no).trim().slice(0, 30) : null;
  }
  if ("scholar_no" in body) {
    updates.scholar_no = body.scholar_no
      ? String(body.scholar_no).trim().slice(0, 40)
      : null;
  }
  if ("issue_date" in body && body.issue_date) {
    const d = String(body.issue_date).trim();
    if (!isValidIsoDate(d)) {
      return NextResponse.json({ error: "Invalid issue_date." }, { status: 400 });
    }
    updates.issue_date = d;
  }
  if ("date_of_leaving" in body) {
    const d = String(body.date_of_leaving ?? "").trim();
    if (d && !isValidIsoDate(d)) {
      return NextResponse.json({ error: "Invalid date_of_leaving." }, { status: 400 });
    }
    updates.date_of_leaving = d || null;
  }
  if ("last_attendance_date" in body) {
    const d = String(body.last_attendance_date ?? "").trim();
    if (d && !isValidIsoDate(d)) {
      return NextResponse.json(
        { error: "Invalid last_attendance_date." },
        { status: 400 }
      );
    }
    updates.last_attendance_date = d || null;
  }
  if ("last_class_studied" in body) {
    updates.last_class_studied = body.last_class_studied
      ? String(body.last_class_studied).trim().slice(0, 60)
      : null;
  }
  if ("discontinuation_category" in body) {
    const cat = String(body.discontinuation_category ?? "").trim();
    if (cat && !VALID_DISCONTINUE_SET.has(cat)) {
      return NextResponse.json(
        { error: "Invalid discontinuation_category." },
        { status: 400 }
      );
    }
    updates.discontinuation_category = cat || null;
  }
  if ("reason_for_leaving" in body) {
    updates.reason_for_leaving = body.reason_for_leaving
      ? String(body.reason_for_leaving).trim().slice(0, 200)
      : null;
  }
  if ("dob_in_words" in body) {
    updates.dob_in_words = body.dob_in_words
      ? String(body.dob_in_words).trim().slice(0, 140)
      : null;
  }
  if ("conduct" in body && body.conduct) {
    updates.conduct = String(body.conduct).trim().slice(0, 40);
  }
  if ("promoted_to" in body) {
    updates.promoted_to = body.promoted_to
      ? String(body.promoted_to).trim().slice(0, 60)
      : null;
  }
  if ("fee_dues_cleared" in body) {
    updates.fee_dues_cleared = Boolean(body.fee_dues_cleared);
  }
  if ("remarks" in body) {
    updates.remarks = body.remarks
      ? String(body.remarks).trim().slice(0, 300)
      : null;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: "No valid fields provided to update." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const { data: updated, error } = await auth.supabase
    .from("tc_records")
    .update(updates)
    .eq("id", id)
    .eq("school_id", schoolId)
    .select(TC_SELECT_COLUMNS)
    .maybeSingle<{ id: string; tc_number: string }>();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update certificate: ${error.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json({ error: "Certificate not found." }, { status: 404 });
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "TC_UPDATED",
    entity_type: "tc_record",
    details: {
      tc_id: id,
      tc_number: updated.tc_number,
      changed_fields: Object.keys(updates),
    },
  });

  return NextResponse.json({ record: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid certificate ID." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const { data: rec } = await auth.supabase
    .from("tc_records")
    .select("id, tc_number, doc_type, student_id, status")
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      tc_number: string;
      doc_type: string;
      student_id: string;
      status: string;
    }>();

  if (!rec) {
    return NextResponse.json({ error: "Certificate not found." }, { status: 404 });
  }

  if (rec.status !== "cancelled" && rec.status !== "draft") {
    return NextResponse.json(
      {
        error:
          "Only cancelled or draft certificates can be deleted. Cancel or reinstate this certificate first.",
      },
      { status: 400 }
    );
  }

  const supabaseAdmin = createAdminClient();
  const { error: delErr } = await supabaseAdmin
    .from("tc_records")
    .delete()
    .eq("id", id)
    .eq("school_id", schoolId);

  if (delErr) {
    return NextResponse.json(
      { error: `Failed to delete certificate: ${delErr.message}` },
      { status: 500 }
    );
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "TC_DELETED",
    entity_type: "tc_record",
    details: {
      tc_id: rec.id,
      tc_number: rec.tc_number,
      doc_type: rec.doc_type,
      student_id: rec.student_id,
      previous_status: rec.status,
    },
  });

  return NextResponse.json({ deleted: true }, { status: 200 });
}
