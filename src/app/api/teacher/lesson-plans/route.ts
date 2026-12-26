import { NextResponse } from "next/server";
import { getTodayDateString } from "@/lib/auth/routing";
import {
  getTeacherAssignedClassIds,
  requireTeacherApi,
} from "@/lib/auth/require-teacher";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  LESSON_PLAN_STATUSES,
  LESSON_PLAN_TYPES,
  type LessonPlanStatus,
  type LessonPlanType,
} from "@/types/sprint4c";

export async function GET() {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  const { supabase, school, teacher, session } = auth;
  const [plansRes, classesRes, subjectsRes, assigned, ttSubjectsRes, assignSubjectsRes] = await Promise.all([
    supabase
      .from("lesson_plans")
      .select(
        "id, class_id, subject_id, plan_type, start_date, end_date, title, objectives, status, review_status, reviewed_by, reviewed_at, reviewer_remarks, created_at"
      )
      .eq("school_id", school.id)
      .eq("academic_session_id", session.id)
      .eq("teacher_id", teacher.id)
      .order("start_date", { ascending: false })
      .returns<
        {
          id: string;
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
        }[]
      >(),
    supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", school.id)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
    supabase
      .from("subjects")
      .select("id, name")
      .eq("school_id", school.id)
      .eq("is_active", true)
      .order("name", { ascending: true })
      .returns<{ id: string; name: string }[]>(),
    getTeacherAssignedClassIds(supabase, school.id, session.id, teacher.id),
    supabase
      .from("timetable_entries")
      .select("class_id, subject_id")
      .eq("school_id", school.id)
      .eq("academic_session_id", session.id)
      .returns<{ class_id: string; subject_id: string }[]>(),
    supabase
      .from("teacher_assignments")
      .select("class_id, subject_id")
      .eq("school_id", school.id)
      .eq("academic_session_id", session.id)
      .not("subject_id", "is", null)
      .returns<{ class_id: string; subject_id: string }[]>(),
  ]);

  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );
  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s.name]));

  const plans = (plansRes.data ?? []).map((p) => ({
    ...p,
    class_label: classMap.get(p.class_id) ?? "Class",
    subject_name: subjectMap.get(p.subject_id) ?? "Subject",
  }));

  const classSubjectSets = new Map<string, Set<string>>();
  for (const row of [...(ttSubjectsRes.data ?? []), ...(assignSubjectsRes.data ?? [])]) {
    if (!row.class_id || !row.subject_id) continue;
    let set = classSubjectSets.get(row.class_id);
    if (!set) {
      set = new Set<string>();
      classSubjectSets.set(row.class_id, set);
    }
    set.add(row.subject_id);
  }
  const classSubjectIds: Record<string, string[]> = {};
  for (const [cid, set] of classSubjectSets.entries()) {
    classSubjectIds[cid] = Array.from(set);
  }

  return NextResponse.json(
    {
      plans,
      classes: (classesRes.data ?? []).filter((c) =>
        assigned.classIds.includes(c.id)
      ),
      subjects: subjectsRes.data ?? [],
      classSubjectIds,
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const classId = String(body.class_id ?? "").trim();
  const subjectId = String(body.subject_id ?? "").trim();
  const planType = String(body.plan_type ?? "weekly").trim().toLowerCase();
  const startDate = String(body.start_date ?? "").trim() || getTodayDateString();
  const endDate =
    typeof body.end_date === "string" && isValidIsoDate(body.end_date)
      ? body.end_date
      : null;
  const title = String(body.title ?? "").trim().slice(0, 160);
  const objectives = String(body.objectives ?? "").trim().slice(0, 1000) || null;

  if (!isValidUuid(classId) || !isValidUuid(subjectId) || title.length < 3) {
    return NextResponse.json(
      { error: "Class, Subject, and Plan Title are required." },
      { status: 400 }
    );
  }
  if (!LESSON_PLAN_TYPES.includes(planType as LessonPlanType)) {
    return NextResponse.json({ error: "Invalid plan type." }, { status: 400 });
  }

  const assigned = await getTeacherAssignedClassIds(
    auth.supabase,
    auth.school.id,
    auth.session.id,
    auth.teacher.id
  );
  if (!assigned.classIds.includes(classId)) {
    return NextResponse.json(
      { error: "You can only create plans for your assigned classes." },
      { status: 403 }
    );
  }

  const { data: inserted, error } = await auth.supabase
    .from("lesson_plans")
    .insert({
      school_id: auth.school.id,
      academic_session_id: auth.session.id,
      teacher_id: auth.teacher.id,
      class_id: classId,
      subject_id: subjectId,
      plan_type: planType,
      start_date: startDate,
      end_date: endDate,
      title,
      objectives,
      status: "planned",
    })
    .select("id")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ plan: inserted }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const id = String(body.id ?? "").trim();
  const status = String(body.status ?? "").trim().toLowerCase();

  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Valid plan id is required." }, { status: 400 });
  }
  if (!LESSON_PLAN_STATUSES.includes(status as LessonPlanStatus)) {
    return NextResponse.json({ error: "Invalid status." }, { status: 400 });
  }

  const { data: updated, error } = await auth.supabase
    .from("lesson_plans")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .eq("academic_session_id", auth.session.id)
    .eq("teacher_id", auth.teacher.id)
    .select("id, status")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!updated)
    return NextResponse.json({ error: "Plan not found." }, { status: 404 });

  return NextResponse.json({ plan: updated }, { status: 200 });
}

export async function DELETE(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") ?? "").trim();
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Valid plan id is required." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("lesson_plans")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .eq("academic_session_id", auth.session.id)
    .eq("teacher_id", auth.teacher.id)
    .select("id")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!deleted)
    return NextResponse.json({ error: "Plan not found." }, { status: 404 });

  return NextResponse.json({ deleted: true }, { status: 200 });
}
