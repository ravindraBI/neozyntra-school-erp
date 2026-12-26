import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  LESSON_PLAN_STATUSES,
  LESSON_PLAN_TYPES,
  type LessonPlanItem,
  type LessonPlanStatus,
  type LessonPlanType,
} from "@/types/sprint4c";

interface PlanRow {
  id: string;
  teacher_id: string;
  class_id: string;
  subject_id: string;
  plan_type: string;
  start_date: string;
  end_date: string | null;
  title: string;
  objectives: string | null;
  status: string;
  review_status: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  reviewer_remarks: string | null;
  created_at: string;
  updated_at: string;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const teacherId = (searchParams.get("teacherId") ?? "").trim();
  const classId = (searchParams.get("classId") ?? "").trim();
  const subjectId = (searchParams.get("subjectId") ?? "").trim();
  const status = (searchParams.get("status") ?? "all").trim().toLowerCase();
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

  let planQuery = auth.supabase
    .from("lesson_plans")
    .select(
      "id, teacher_id, class_id, subject_id, plan_type, start_date, end_date, title, objectives, status, review_status, reviewed_by, reviewed_at, reviewer_remarks, created_at, updated_at"
    )
    .eq("school_id", schoolId)
    .order("start_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (sessionId) planQuery = planQuery.eq("academic_session_id", sessionId);
  if (isValidUuid(teacherId)) planQuery = planQuery.eq("teacher_id", teacherId);
  if (isValidUuid(classId)) planQuery = planQuery.eq("class_id", classId);
  if (isValidUuid(subjectId)) planQuery = planQuery.eq("subject_id", subjectId);

  const [plansRes, teachersRes, classesRes, subjectsRes, profilesRes] =
    await Promise.all([
      planQuery.returns<PlanRow[]>(),
      auth.supabase
        .from("teachers")
        .select("id, full_name, emp_code")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("full_name", { ascending: true })
        .returns<{ id: string; full_name: string; emp_code: string | null }[]>(),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("display_order", { ascending: true })
        .order("name", { ascending: true })
        .returns<{ id: string; name: string; section: string }[]>(),
      auth.supabase
        .from("subjects")
        .select("id, name")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("name", { ascending: true })
        .returns<{ id: string; name: string }[]>(),
      auth.supabase
        .from("user_profiles")
        .select("id, full_name")
        .eq("school_id", schoolId)
        .returns<{ id: string; full_name: string }[]>(),
    ]);

  if (plansRes.error) {
    return NextResponse.json(
      { error: `Failed to load lesson plans: ${plansRes.error.message}` },
      { status: 500 }
    );
  }

  const teacherMap = new Map(
    (teachersRes.data ?? []).map((t) => [t.id, t.full_name])
  );
  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );
  const subjectMap = new Map(
    (subjectsRes.data ?? []).map((s) => [s.id, s.name])
  );
  const profileMap = new Map(
    (profilesRes.data ?? []).map((pr) => [pr.id, pr.full_name])
  );

  const allPlans: LessonPlanItem[] = (plansRes.data ?? []).map((p) => ({
    ...p,
    review_status: p.review_status || "pending",
    reviewed_by_name: p.reviewed_by
      ? profileMap.get(p.reviewed_by) ?? null
      : null,
    teacher_name: teacherMap.get(p.teacher_id) ?? "Teacher",
    class_label: classMap.get(p.class_id) ?? "Class",
    subject_name: subjectMap.get(p.subject_id) ?? "Subject",
  }));

  const kpis = {
    total: allPlans.length,
    completed: allPlans.filter((p) => p.status === "completed").length,
    in_progress: allPlans.filter((p) => p.status === "in_progress").length,
    planned: allPlans.filter((p) => p.status === "planned").length,
    approved: allPlans.filter((p) => p.review_status === "approved").length,
    needs_revision: allPlans.filter((p) => p.review_status === "needs_revision")
      .length,
  };

  const filtered = LESSON_PLAN_STATUSES.includes(status as LessonPlanStatus)
    ? allPlans.filter((p) => p.status === status)
    : allPlans;

  return NextResponse.json(
    {
      plans: filtered,
      kpis,
      teachers: teachersRes.data ?? [],
      classes: classesRes.data ?? [],
      subjects: subjectsRes.data ?? [],
    },
    { status: 200 }
  );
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

  const teacherId = String(body.teacher_id ?? "").trim();
  const classId = String(body.class_id ?? "").trim();
  const subjectId = String(body.subject_id ?? "").trim();
  const planType = String(body.plan_type ?? "weekly").trim().toLowerCase();
  const startDate = String(body.start_date ?? "").trim();
  const rawEndDate = String(body.end_date ?? "").trim();
  const endDate = rawEndDate || null;
  const title = String(body.title ?? "").trim().slice(0, 160);
  const objectives = String(body.objectives ?? "").trim().slice(0, 1000) || null;
  const status = String(body.status ?? "planned").trim().toLowerCase();

  if (!isValidUuid(teacherId) || !isValidUuid(classId) || !isValidUuid(subjectId)) {
    return NextResponse.json(
      { error: "Teacher, Class, and Subject are required." },
      { status: 400 }
    );
  }
  if (!LESSON_PLAN_TYPES.includes(planType as LessonPlanType)) {
    return NextResponse.json({ error: "Invalid plan type." }, { status: 400 });
  }
  if (!LESSON_PLAN_STATUSES.includes(status as LessonPlanStatus)) {
    return NextResponse.json({ error: "Invalid status." }, { status: 400 });
  }
  if (!isValidIsoDate(startDate)) {
    return NextResponse.json(
      { error: "Valid start date is required." },
      { status: 400 }
    );
  }
  if (endDate && (!isValidIsoDate(endDate) || endDate < startDate)) {
    return NextResponse.json(
      { error: "End date must be valid and not before start date." },
      { status: 400 }
    );
  }
  if (title.length < 3) {
    return NextResponse.json(
      { error: "Plan title is required (min 3 characters)." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const [sessionRes, teacherRes, classRes, subjectRes] = await Promise.all([
    resolveSchoolSession(
      auth.supabase,
      schoolId,
      typeof body.academic_session_id === "string"
        ? body.academic_session_id
        : null
    ),
    auth.supabase
      .from("teachers")
      .select("id")
      .eq("id", teacherId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    auth.supabase
      .from("classes")
      .select("id")
      .eq("id", classId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    auth.supabase
      .from("subjects")
      .select("id")
      .eq("id", subjectId)
      .eq("school_id", schoolId)
      .maybeSingle(),
  ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  if (!teacherRes.data || !classRes.data || !subjectRes.data) {
    return NextResponse.json(
      { error: "Selected teacher, class, or subject not found in your school." },
      { status: 404 }
    );
  }

  const { data: inserted, error } = await auth.supabase
    .from("lesson_plans")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionRes.session.id,
      teacher_id: teacherId,
      class_id: classId,
      subject_id: subjectId,
      plan_type: planType,
      start_date: startDate,
      end_date: endDate,
      title,
      objectives,
      status,
    })
    .select(
      "id, teacher_id, class_id, subject_id, plan_type, start_date, end_date, title, objectives, status, review_status, reviewed_by, reviewed_at, reviewer_remarks, created_at, updated_at"
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to create lesson plan: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ plan: inserted }, { status: 201 });
}
