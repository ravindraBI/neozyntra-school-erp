import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { normalizeIndianPhone } from "@/lib/school/academics-validation";
import { resolveSchoolSession } from "@/lib/school/active-session";
import type { FamilyRecord, StudentSiblingSummary } from "@/types/students";

const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const rawPhone = searchParams.get("phone") ?? "";
  const phone = normalizeIndianPhone(rawPhone);

  if (!INDIAN_MOBILE_RE.test(phone)) {
    return NextResponse.json(
      { error: "Provide a valid 10-digit Indian mobile number." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;

  const { data: family, error: familyError } = await auth.supabase
    .from("families")
    .select(
      "id, school_id, family_code, father_name, mother_name, primary_phone, alt_phone, address, created_at"
    )
    .eq("school_id", schoolId)
    .eq("primary_phone", phone)
    .maybeSingle<FamilyRecord>();

  if (familyError) {
    return NextResponse.json(
      { error: `Failed to lookup family: ${familyError.message}` },
      { status: 500 }
    );
  }

  if (!family) {
    return NextResponse.json(
      { found: false, family: null, siblings: [] },
      { status: 200 }
    );
  }

  const [studentsRes, sessionRes] = await Promise.all([
    auth.supabase
      .from("students")
      .select("id, admission_no, full_name, status")
      .eq("school_id", schoolId)
      .eq("family_id", family.id)
      .order("admission_date", { ascending: true })
      .returns<
        { id: string; admission_no: string; full_name: string; status: string }[]
      >(),
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
  ]);

  if (studentsRes.error) {
    return NextResponse.json(
      { error: `Failed to load family students: ${studentsRes.error.message}` },
      { status: 500 }
    );
  }

  const siblingRows = studentsRes.data ?? [];
  const enrollmentMap = new Map<string, { name: string; section: string }>();

  if (siblingRows.length > 0 && sessionRes.session) {
    const siblingIds = siblingRows.map((s) => s.id);
    const [enrollRes, classesRes] = await Promise.all([
      auth.supabase
        .from("student_enrollments")
        .select("student_id, class_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionRes.session.id)
        .in("student_id", siblingIds)
        .returns<{ student_id: string; class_id: string }[]>(),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string; section: string }[]>(),
    ]);

    const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
    for (const e of enrollRes.data ?? []) {
      const cls = classMap.get(e.class_id);
      if (cls) {
        enrollmentMap.set(e.student_id, { name: cls.name, section: cls.section });
      }
    }
  }

  const siblings: StudentSiblingSummary[] = siblingRows.map((s) => {
    const cls = enrollmentMap.get(s.id);
    return {
      id: s.id,
      admission_no: s.admission_no,
      full_name: s.full_name,
      status: s.status,
      class_name: cls?.name ?? null,
      class_section: cls?.section ?? null,
    };
  });

  return NextResponse.json(
    { found: true, family, siblings },
    { status: 200 }
  );
}
