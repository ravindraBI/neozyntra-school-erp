import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { validateTeacherAssignmentCreate } from "@/lib/school/academics-validation";
import type { TeacherAssignmentItem } from "@/types/academics";

interface RawAssignmentRow {
  id: string;
  school_id: string;
  academic_session_id: string;
  teacher_id: string;
  class_id: string;
  subject_id: string | null;
  is_class_teacher: boolean;
  created_at: string;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const teacherId = searchParams.get("teacherId");
  const requestedSessionId = searchParams.get("sessionId");
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    requestedSessionId
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  if (!sessionRes.session) {
    return NextResponse.json(
      { assignments: [], activeSessionId: null, activeSessionName: null },
      { status: 200 }
    );
  }

  let query = auth.supabase
    .from("teacher_assignments")
    .select(
      "id, school_id, academic_session_id, teacher_id, class_id, subject_id, is_class_teacher, created_at"
    )
    .eq("school_id", schoolId)
    .eq("academic_session_id", sessionRes.session.id)
    .order("created_at", { ascending: true });

  if (teacherId) {
    query = query.eq("teacher_id", teacherId);
  }

  const [assignRes, classesRes, subjectsRes] = await Promise.all([
    query.returns<RawAssignmentRow[]>(),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string; section: string }[]>(),
    auth.supabase
      .from("subjects")
      .select("id, name, code")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string; code: string | null }[]>(),
  ]);

  if (assignRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch assignments: ${assignRes.error.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, c])
  );
  const subjectMap = new Map(
    (subjectsRes.data ?? []).map((s) => [s.id, s])
  );

  const items: TeacherAssignmentItem[] = (assignRes.data ?? []).map((row) => {
    const cls = classMap.get(row.class_id);
    const subj = row.subject_id ? subjectMap.get(row.subject_id) : undefined;
    return {
      ...row,
      class_name: cls?.name ?? "Unknown",
      class_section: cls?.section ?? "",
      subject_name: subj?.name ?? null,
      subject_code: subj?.code ?? null,
    };
  });

  return NextResponse.json(
    {
      assignments: items,
      activeSessionId: sessionRes.session.id,
      activeSessionName: sessionRes.session.name,
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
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

  const validation = validateTeacherAssignmentCreate(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    input.academic_session_id
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      {
        error:
          sessionRes.error ??
          "No active academic session found. Create one in School Settings first.",
      },
      { status: 400 }
    );
  }
  const sessionId = sessionRes.session.id;

  // Verify teacher, class, and optional subject all belong to this school.
  const [teacherRes, classRes, subjectRes] = await Promise.all([
    auth.supabase
      .from("teachers")
      .select("id")
      .eq("id", input.teacher_id)
      .eq("school_id", schoolId)
      .maybeSingle(),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("id", input.class_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; name: string; section: string }>(),
    input.subject_id
      ? auth.supabase
          .from("subjects")
          .select("id, name, code")
          .eq("id", input.subject_id)
          .eq("school_id", schoolId)
          .maybeSingle<{ id: string; name: string; code: string | null }>()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (!teacherRes.data) {
    return NextResponse.json(
      { error: "Selected teacher does not belong to your school." },
      { status: 404 }
    );
  }
  if (!classRes.data) {
    return NextResponse.json(
      { error: "Selected class does not belong to your school." },
      { status: 404 }
    );
  }
  if (input.subject_id && !subjectRes.data) {
    return NextResponse.json(
      { error: "Selected subject does not belong to your school." },
      { status: 404 }
    );
  }

  // Prevent duplicate mapping for the same teacher/class/subject in this session.
  let dupQuery = auth.supabase
    .from("teacher_assignments")
    .select("id, is_class_teacher")
    .eq("school_id", schoolId)
    .eq("academic_session_id", sessionId)
    .eq("teacher_id", input.teacher_id)
    .eq("class_id", input.class_id);

  dupQuery = input.subject_id
    ? dupQuery.eq("subject_id", input.subject_id)
    : dupQuery.is("subject_id", null);

  const { data: duplicate } = await dupQuery.maybeSingle<{
    id: string;
    is_class_teacher: boolean;
  }>();

  if (duplicate) {
    return NextResponse.json(
      {
        error: input.subject_id
          ? "This teacher is already assigned to this class and subject for the active session."
          : "This teacher already has a class-level assignment for this class in the active session.",
      },
      { status: 409 }
    );
  }

  if (input.is_class_teacher) {
    await auth.supabase
      .from("teacher_assignments")
      .update({ is_class_teacher: false })
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("class_id", input.class_id)
      .eq("is_class_teacher", true);
  }

  const { data: inserted, error: insertError } = await auth.supabase
    .from("teacher_assignments")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionId,
      teacher_id: input.teacher_id,
      class_id: input.class_id,
      subject_id: input.subject_id,
      is_class_teacher: input.is_class_teacher,
    })
    .select(
      "id, school_id, academic_session_id, teacher_id, class_id, subject_id, is_class_teacher, created_at"
    )
    .single<RawAssignmentRow>();

  if (insertError || !inserted) {
    return NextResponse.json(
      {
        error: `Failed to assign class: ${
          insertError?.message ?? "Unknown error"
        }`,
      },
      { status: insertError?.code === "23505" ? 409 : 500 }
    );
  }

  const item: TeacherAssignmentItem = {
    ...inserted,
    class_name: classRes.data.name,
    class_section: classRes.data.section,
    subject_name: subjectRes.data?.name ?? null,
    subject_code: subjectRes.data?.code ?? null,
  };

  return NextResponse.json({ assignment: item }, { status: 201 });
}
