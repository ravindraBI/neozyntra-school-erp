import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import type {
  ClassStrengthItem,
  DashboardStatsResponse,
} from "@/types/students";

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = auth.school.id;

  const [
    sessionRes,
    activeStudentsRes,
    tcDiscontinuedRes,
    teachersRes,
    classesRes,
  ] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
    auth.supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("status", "active"),
    auth.supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .in("status", ["tc_issued", "discontinued"]),
    auth.supabase
      .from("teachers")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("is_active", true),
    auth.supabase
      .from("classes")
      .select("id, name, section, wing")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<{ id: string; name: string; section: string; wing: string | null }[]>(),
  ]);

  if (classesRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch dashboard stats: ${classesRes.error.message}` },
      { status: 500 }
    );
  }

  const activeClasses = classesRes.data ?? [];
  const activeSession = sessionRes.session;
  const enrollCountByClass = new Map<string, number>();

  if (activeSession && activeClasses.length > 0) {
    const { data: enrollments } = await auth.supabase
      .from("student_enrollments")
      .select("class_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", activeSession.id)
      .eq("enrollment_status", "active")
      .returns<{ class_id: string }[]>();

    for (const e of enrollments ?? []) {
      enrollCountByClass.set(
        e.class_id,
        (enrollCountByClass.get(e.class_id) ?? 0) + 1
      );
    }
  }

  const classStrength: ClassStrengthItem[] = activeClasses.map((c) => ({
    id: c.id,
    name: c.name,
    section: c.section,
    wing: c.wing,
    enrolled_count: enrollCountByClass.get(c.id) ?? 0,
  }));

  const activeStudents = activeStudentsRes.count ?? 0;
  const teachersCount = teachersRes.count ?? 0;
  const classesCount = activeClasses.length;
  const tcDiscontinuedCount = tcDiscontinuedRes.count ?? 0;

  const payload: DashboardStatsResponse = {
    activeSessionId: activeSession?.id ?? null,
    activeSessionName: activeSession?.name ?? null,
    activeStudents,
    maxStudents: auth.school.max_students,
    teachersCount,
    classesCount,
    tcDiscontinuedCount,
    classStrength,
    readiness: {
      classesAdded: classesCount > 0,
      teachersAdded: teachersCount > 0,
      studentsAdded: activeStudents + tcDiscontinuedCount > 0,
    },
  };

  return NextResponse.json(payload, { status: 200 });
}
