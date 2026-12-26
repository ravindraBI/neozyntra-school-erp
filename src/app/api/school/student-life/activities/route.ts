import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  ACTIVITY_CATEGORIES,
  type StudentActivityItem,
} from "@/types/sprint4d";

interface ActivityRow {
  id: string;
  student_id: string;
  class_id: string | null;
  activity_name: string;
  category: string;
  activity_date: string;
  level: string;
  achievement: string | null;
  remarks: string | null;
  created_at: string;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const category = (searchParams.get("category") ?? "all").trim().toLowerCase();
  const level = (searchParams.get("level") ?? "all").trim();
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  const sessionId = sessionRes.session?.id ?? null;

  let query = auth.supabase
    .from("student_activities")
    .select(
      "id, student_id, class_id, activity_name, category, activity_date, level, achievement, remarks, created_at"
    )
    .eq("school_id", schoolId)
    .order("activity_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (sessionId) query = query.eq("academic_session_id", sessionId);
  if (
    ACTIVITY_CATEGORIES.includes(
      category as (typeof ACTIVITY_CATEGORIES)[number]
    )
  ) {
    query = query.eq("category", category);
  }
  if (level && level !== "all") query = query.eq("level", level);

  const [actRes, classesRes] = await Promise.all([
    query.returns<ActivityRow[]>(),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string; section: string }[]>(),
  ]);

  if (actRes.error) {
    return NextResponse.json(
      { error: `Failed to load activities: ${actRes.error.message}` },
      { status: 500 }
    );
  }

  const rows = actRes.data ?? [];
  const studentIds = Array.from(new Set(rows.map((r) => r.student_id)));
  const studentsRes =
    studentIds.length > 0
      ? await auth.supabase
          .from("students")
          .select("id, full_name, admission_no")
          .eq("school_id", schoolId)
          .in("id", studentIds)
          .returns<{ id: string; full_name: string; admission_no: string }[]>()
      : { data: [] };

  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );

  const activities: StudentActivityItem[] = rows.map((r) => {
    const st = studentMap.get(r.student_id);
    return {
      ...r,
      student_name: st?.full_name ?? "Student",
      admission_no: st?.admission_no ?? "-",
      class_label: r.class_id ? classMap.get(r.class_id) ?? "Class" : "-",
    };
  });

  return NextResponse.json({ activities }, { status: 200 });
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin", "supervisor", "teacher"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const studentId = String(body.student_id ?? "").trim();
  const activityName = String(body.activity_name ?? "").trim().slice(0, 140);
  const category = String(body.category ?? "sports").trim().toLowerCase();
  const activityDate =
    String(body.activity_date ?? "").trim() || getTodayDateString();
  const level = String(body.level ?? "School").trim().slice(0, 40) || "School";
  const achievement = String(body.achievement ?? "").trim().slice(0, 160) || null;
  const remarks = String(body.remarks ?? "").trim().slice(0, 500) || null;

  if (!isValidUuid(studentId) || activityName.length < 2) {
    return NextResponse.json(
      { error: "Student and activity name are required." },
      { status: 400 }
    );
  }
  if (
    !ACTIVITY_CATEGORIES.includes(
      category as (typeof ACTIVITY_CATEGORIES)[number]
    )
  ) {
    return NextResponse.json({ error: "Invalid category." }, { status: 400 });
  }
  if (!isValidIsoDate(activityDate)) {
    return NextResponse.json({ error: "Invalid activity date." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    typeof body.academic_session_id === "string"
      ? body.academic_session_id
      : null
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }

  const [studentRes, enrollRes] = await Promise.all([
    auth.supabase
      .from("students")
      .select("id")
      .eq("id", studentId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    auth.supabase
      .from("student_enrollments")
      .select("class_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionRes.session.id)
      .eq("student_id", studentId)
      .maybeSingle(),
  ]);

  if (!studentRes.data) {
    return NextResponse.json({ error: "Student not found." }, { status: 404 });
  }

  const { data: inserted, error } = await auth.supabase
    .from("student_activities")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionRes.session.id,
      student_id: studentId,
      class_id: enrollRes.data?.class_id ?? null,
      activity_name: activityName,
      category,
      activity_date: activityDate,
      level,
      achievement,
      remarks,
      recorded_by: auth.profile.id,
    })
    .select(
      "id, student_id, class_id, activity_name, category, activity_date, level, achievement, remarks, created_at"
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to save activity: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ activity: inserted }, { status: 201 });
}
