import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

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
    .select(
      "id, school_id, academic_session_id, student_id, tc_number, doc_type, issue_date, last_class_studied, date_of_leaving, reason_for_leaving, conduct, promoted_to, fee_dues_cleared, remarks, status, created_at"
    )
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      school_id: string;
      academic_session_id: string;
      student_id: string;
      tc_number: string;
      doc_type: string;
      issue_date: string;
      last_class_studied: string | null;
      date_of_leaving: string | null;
      reason_for_leaving: string | null;
      conduct: string;
      promoted_to: string | null;
      fee_dues_cleared: boolean;
      remarks: string | null;
      status: string;
      created_at: string;
    }>();

  if (error || !rec) {
    return NextResponse.json({ error: "Certificate not found." }, { status: 404 });
  }

  const [schoolRes, studentRes, sessionRes] = await Promise.all([
    auth.supabase
      .from("schools")
      .select("name, school_code, logo_url, address, phone")
      .eq("id", schoolId)
      .single(),
    auth.supabase
      .from("students")
      .select(
        "full_name, admission_no, father_name, mother_name, dob, admission_date, category, address"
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
      student: studentRes.data,
      sessionName: sessionRes.data?.name ?? "",
    },
    { status: 200 }
  );
}
