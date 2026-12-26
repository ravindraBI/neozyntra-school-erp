import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { computeExamResults } from "@/lib/exams/results-server";
import { isValidUuid } from "@/lib/super-admin/validation";

const RESULTS_ROLES = ["school_admin", "supervisor", "teacher"] as const;

export async function GET(request: Request) {
  const auth = await requireSchoolUser(RESULTS_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const examId = (searchParams.get("examId") ?? "").trim();
  const classId = (searchParams.get("classId") ?? "").trim();
  const allClasses = searchParams.get("allClasses") === "true";

  if (!isValidUuid(examId)) {
    return NextResponse.json(
      { error: "A valid examId is required." },
      { status: 400 }
    );
  }
  if (!allClasses && !isValidUuid(classId)) {
    return NextResponse.json(
      { error: "A valid classId is required (or pass allClasses=true)." },
      { status: 400 }
    );
  }

  const res = await computeExamResults({
    supabase: auth.supabase,
    schoolId: auth.school.id,
    fallbackSchool: {
      school_code: auth.school.school_code,
      name: auth.school.name,
      logo_url: auth.school.logo_url,
      address: auth.school.address,
      phone: auth.school.phone,
    },
    examId,
    classId: allClasses ? null : classId,
    allClasses,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  if ("multi" in res) {
    return NextResponse.json(res.multi, { status: 200 });
  }
  return NextResponse.json(res.single, { status: 200 });
}
