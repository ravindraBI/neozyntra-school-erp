import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTeacherAssignedClassIds } from "@/lib/auth/require-teacher";
import { validateQuestionPaperCreate } from "@/lib/question-papers/validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import {
  computePaperAssignedMarks,
  computePaperQuestionCount,
  type QuestionPaperListItem,
  type QuestionPaperRecord,
  type QuestionPapersListResponse,
} from "@/types/question-papers";

const READ_ROLES = ["teacher", "school_admin", "supervisor", "clerk"] as const;
const WRITE_ROLES = ["teacher", "school_admin", "supervisor"] as const;

export async function GET(request: Request) {
  const auth = await requireSchoolUser(READ_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const classIdFilter = (searchParams.get("classId") ?? "").trim();
  const subjectIdFilter = (searchParams.get("subjectId") ?? "").trim();
  const statusFilter = (searchParams.get("status") ?? "").trim().toLowerCase();
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const includeMeta = searchParams.get("includeMeta") === "1";

  if (classIdFilter && !isValidUuid(classIdFilter)) {
    return NextResponse.json({ error: "Invalid classId." }, { status: 400 });
  }
  if (subjectIdFilter && !isValidUuid(subjectIdFilter)) {
    return NextResponse.json({ error: "Invalid subjectId." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const sessionId = auth.activeSession?.id ?? null;
  const role = auth.profile.role;
  const isTeacher = role === "teacher";
  const isOfficeEditor = role === "school_admin" || role === "supervisor";

  // Lookup teacher profile if caller is a teacher
  let teacherRow: { id: string } | null = null;
  let assignedClassIds: string[] = [];

  if (isTeacher) {
    const { data: tRow } = await auth.supabase
      .from("teachers")
      .select("id")
      .eq("school_id", schoolId)
      .eq("user_profile_id", auth.profile.id)
      .eq("is_active", true)
      .maybeSingle<{ id: string }>();
    teacherRow = tRow ?? null;

    if (teacherRow && sessionId) {
      const assigned = await getTeacherAssignedClassIds(
        auth.supabase,
        schoolId,
        sessionId,
        teacherRow.id
      );
      assignedClassIds = assigned.classIds;
    }
  }

  let query = auth.supabase
    .from("question_papers")
    .select(
      "id, school_id, academic_session_id, class_id, subject_id, teacher_id, created_by, title, exam_name, exam_date, duration_minutes, max_marks, instructions, sections, layout_mode, status, created_at, updated_at"
    )
    .eq("school_id", schoolId)
    .order("updated_at", { ascending: false });

  if (isTeacher) {
    const orParts = [`created_by.eq.${auth.profile.id}`];
    if (teacherRow) {
      orParts.push(`teacher_id.eq.${teacherRow.id}`);
    }
    if (assignedClassIds.length > 0) {
      orParts.push(`class_id.in.(${assignedClassIds.join(",")})`);
    }
    query = query.or(orParts.join(","));
  }

  if (classIdFilter) query = query.eq("class_id", classIdFilter);
  if (subjectIdFilter) query = query.eq("subject_id", subjectIdFilter);
  if (statusFilter === "draft" || statusFilter === "ready") {
    query = query.eq("status", statusFilter);
  }

  const [papersRes, classesRes, subjectsRes, teachersRes] = await Promise.all([
    query.returns<QuestionPaperRecord[]>(),
    auth.supabase
      .from("classes")
      .select("id, name, section, display_order, is_active")
      .eq("school_id", schoolId)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<
        {
          id: string;
          name: string;
          section: string;
          display_order: number;
          is_active: boolean;
        }[]
      >(),
    auth.supabase
      .from("subjects")
      .select("id, name, code, is_active")
      .eq("school_id", schoolId)
      .order("name", { ascending: true })
      .returns<
        { id: string; name: string; code: string | null; is_active: boolean }[]
      >(),
    auth.supabase
      .from("teachers")
      .select("id, full_name")
      .eq("school_id", schoolId)
      .returns<{ id: string; full_name: string }[]>(),
  ]);

  if (papersRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch question papers: ${papersRes.error.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );
  const subjectMap = new Map(
    (subjectsRes.data ?? []).map((s) => [s.id, s.name])
  );
  const teacherMap = new Map(
    (teachersRes.data ?? []).map((t) => [t.id, t.full_name])
  );

  let items: QuestionPaperListItem[] = (papersRes.data ?? []).map((p) => {
    const sections = Array.isArray(p.sections) ? p.sections : [];
    const isOwner =
      p.created_by === auth.profile.id ||
      (teacherRow !== null && p.teacher_id === teacherRow.id);
    return {
      ...p,
      max_marks: Number(p.max_marks),
      sections,
      class_label: p.class_id ? classMap.get(p.class_id) ?? null : null,
      subject_name: p.subject_id ? subjectMap.get(p.subject_id) ?? null : null,
      teacher_name: p.teacher_id ? teacherMap.get(p.teacher_id) ?? null : null,
      total_assigned_marks: computePaperAssignedMarks(sections),
      question_count: computePaperQuestionCount(sections),
      is_owner: isOwner,
      can_edit: isOfficeEditor || (isTeacher && isOwner),
      can_delete: isOfficeEditor || (isTeacher && isOwner),
    };
  });

  if (search) {
    items = items.filter((item) =>
      `${item.title} ${item.exam_name} ${item.class_label ?? ""} ${
        item.subject_name ?? ""
      } ${item.teacher_name ?? ""}`
        .toLowerCase()
        .includes(search)
    );
  }

  const response: QuestionPapersListResponse = { papers: items };

  if (includeMeta) {
    const assignedSet = new Set(assignedClassIds);
    const activeClasses = (classesRes.data ?? []).filter((c) => c.is_active);
    const visibleClasses = isTeacher
      ? activeClasses.filter((c) => assignedSet.has(c.id))
      : activeClasses;

    response.meta = {
      classes: visibleClasses.map((c) => ({
        id: c.id,
        name: c.name,
        section: c.section,
        label: `${c.name} - ${c.section}`,
      })),
      subjects: (subjectsRes.data ?? [])
        .filter((s) => s.is_active)
        .map((s) => ({ id: s.id, name: s.name, code: s.code })),
      teacherId: teacherRow?.id ?? null,
      role,
      canCreate: role !== "clerk",
    };
  }

  return NextResponse.json(response, { status: 200 });
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(WRITE_ROLES);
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

  const validation = validateQuestionPaperCreate(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }
  const input = validation.data;
  const schoolId = auth.school.id;
  const sessionId = auth.activeSession?.id ?? null;
  const isTeacher = auth.profile.role === "teacher";

  let teacherRow: { id: string } | null = null;
  if (isTeacher) {
    const { data: tRow } = await auth.supabase
      .from("teachers")
      .select("id")
      .eq("school_id", schoolId)
      .eq("user_profile_id", auth.profile.id)
      .eq("is_active", true)
      .maybeSingle<{ id: string }>();
    teacherRow = tRow ?? null;
  }

  if (input.class_id) {
    const { data: cls } = await auth.supabase
      .from("classes")
      .select("id")
      .eq("id", input.class_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string }>();
    if (!cls) {
      return NextResponse.json(
        { error: "Selected class not found in your school." },
        { status: 404 }
      );
    }

    if (isTeacher && teacherRow && sessionId) {
      const assigned = await getTeacherAssignedClassIds(
        auth.supabase,
        schoolId,
        sessionId,
        teacherRow.id
      );
      if (
        assigned.classIds.length > 0 &&
        !assigned.classIds.includes(input.class_id)
      ) {
        return NextResponse.json(
          { error: "Teachers can only create papers for assigned classes." },
          { status: 403 }
        );
      }
    }
  }

  if (input.subject_id) {
    const { data: sub } = await auth.supabase
      .from("subjects")
      .select("id")
      .eq("id", input.subject_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string }>();
    if (!sub) {
      return NextResponse.json(
        { error: "Selected subject not found in your school." },
        { status: 404 }
      );
    }
  }

  const { data: inserted, error: insertErr } = await auth.supabase
    .from("question_papers")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionId,
      class_id: input.class_id,
      subject_id: input.subject_id,
      teacher_id: teacherRow?.id ?? null,
      created_by: auth.profile.id,
      title: input.title,
      exam_name: input.exam_name,
      exam_date: input.exam_date,
      duration_minutes: input.duration_minutes,
      max_marks: input.max_marks,
      instructions: input.instructions,
      sections: input.sections,
      layout_mode: input.layout_mode,
      status: input.status,
    })
    .select(
      "id, school_id, academic_session_id, class_id, subject_id, teacher_id, created_by, title, exam_name, exam_date, duration_minutes, max_marks, instructions, sections, layout_mode, status, created_at, updated_at"
    )
    .single<QuestionPaperRecord>();

  if (insertErr || !inserted) {
    return NextResponse.json(
      {
        error: `Failed to save question paper: ${
          insertErr?.message ?? "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      paper: {
        ...inserted,
        max_marks: Number(inserted.max_marks),
        sections: Array.isArray(inserted.sections) ? inserted.sections : [],
      },
    },
    { status: 201 }
  );
}
