import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTeacherAssignedClassIds } from "@/lib/auth/require-teacher";
import { validateQuestionPaperPatch } from "@/lib/question-papers/validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import type {
  PrintableQuestionPaperPayload,
  QuestionPaperRecord,
} from "@/types/question-papers";

const READ_ROLES = ["teacher", "school_admin", "supervisor", "clerk"] as const;
const WRITE_ROLES = ["teacher", "school_admin", "supervisor"] as const;

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function resolveTeacherAccess(
  supabase: Parameters<typeof getTeacherAssignedClassIds>[0],
  schoolId: string,
  sessionId: string | null,
  profileId: string
): Promise<{ teacherId: string | null; assignedClassIds: string[] }> {
  const { data: tRow } = await supabase
    .from("teachers")
    .select("id")
    .eq("school_id", schoolId)
    .eq("user_profile_id", profileId)
    .eq("is_active", true)
    .maybeSingle<{ id: string }>();

  const teacherId = tRow?.id ?? null;
  let assignedClassIds: string[] = [];
  if (teacherId && sessionId) {
    const assigned = await getTeacherAssignedClassIds(
      supabase,
      schoolId,
      sessionId,
      teacherId
    );
    assignedClassIds = assigned.classIds;
  }
  return { teacherId, assignedClassIds };
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(READ_ROLES);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid question paper ID." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const { data: paper, error } = await auth.supabase
    .from("question_papers")
    .select(
      "id, school_id, academic_session_id, class_id, subject_id, teacher_id, created_by, title, exam_name, exam_date, duration_minutes, max_marks, instructions, sections, layout_mode, status, created_at, updated_at"
    )
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<QuestionPaperRecord>();

  if (error) {
    return NextResponse.json(
      { error: `Failed to fetch question paper: ${error.message}` },
      { status: 500 }
    );
  }
  if (!paper) {
    return NextResponse.json(
      { error: "Question paper not found." },
      { status: 404 }
    );
  }

  const isTeacher = auth.profile.role === "teacher";
  const isOfficeEditor =
    auth.profile.role === "school_admin" ||
    auth.profile.role === "supervisor";
  let isOwner = paper.created_by === auth.profile.id;

  if (isTeacher) {
    const access = await resolveTeacherAccess(
      auth.supabase,
      schoolId,
      auth.activeSession?.id ?? null,
      auth.profile.id
    );
    isOwner =
      isOwner ||
      (access.teacherId !== null && paper.teacher_id === access.teacherId);
    const classAllowed =
      paper.class_id !== null &&
      access.assignedClassIds.includes(paper.class_id);
    if (!isOwner && !classAllowed) {
      return NextResponse.json(
        { error: "Forbidden. You do not have access to this question paper." },
        { status: 403 }
      );
    }
  }

  const [classRes, subjectRes, teacherRes, sessionRes, settingsRes] =
    await Promise.all([
      paper.class_id
        ? auth.supabase
            .from("classes")
            .select("name, section")
            .eq("id", paper.class_id)
            .eq("school_id", schoolId)
            .maybeSingle<{ name: string; section: string }>()
        : Promise.resolve({ data: null }),
      paper.subject_id
        ? auth.supabase
            .from("subjects")
            .select("name")
            .eq("id", paper.subject_id)
            .eq("school_id", schoolId)
            .maybeSingle<{ name: string }>()
        : Promise.resolve({ data: null }),
      paper.teacher_id
        ? auth.supabase
            .from("teachers")
            .select("full_name")
            .eq("id", paper.teacher_id)
            .eq("school_id", schoolId)
            .maybeSingle<{ full_name: string }>()
        : Promise.resolve({ data: null }),
      paper.academic_session_id
        ? auth.supabase
            .from("academic_sessions")
            .select("name")
            .eq("id", paper.academic_session_id)
            .eq("school_id", schoolId)
            .maybeSingle<{ name: string }>()
        : Promise.resolve({ data: null }),
      auth.supabase
        .from("school_settings")
        .select("tagline, udise_code, short_name")
        .eq("school_id", schoolId)
        .maybeSingle<{
          tagline: string | null;
          udise_code: string | null;
          short_name: string | null;
        }>(),
    ]);

  const payload: PrintableQuestionPaperPayload = {
    paper: {
      ...paper,
      max_marks: Number(paper.max_marks),
      sections: Array.isArray(paper.sections) ? paper.sections : [],
    },
    class_label: classRes.data
      ? `${classRes.data.name} - ${classRes.data.section}`
      : null,
    subject_name: subjectRes.data?.name ?? null,
    teacher_name: teacherRes.data?.full_name ?? null,
    session_name: sessionRes.data?.name ?? auth.activeSession?.name ?? null,
    school: {
      name: auth.school.name,
      school_code: auth.school.school_code,
      logo_url: auth.school.logo_url,
      address: auth.school.address,
      phone: auth.school.phone,
      email: auth.school.email,
    },
    settings: settingsRes.data ?? {
      tagline: null,
      udise_code: null,
      short_name: null,
    },
    can_edit: isOfficeEditor || (isTeacher && isOwner),
  };

  return NextResponse.json(payload, { status: 200 });
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(WRITE_ROLES);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid question paper ID." },
      { status: 400 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const validation = validateQuestionPaperPatch(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }
  const updates = validation.data;
  const schoolId = auth.school.id;

  const { data: existing, error: fetchErr } = await auth.supabase
    .from("question_papers")
    .select("id, created_by, teacher_id, class_id")
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      created_by: string | null;
      teacher_id: string | null;
      class_id: string | null;
    }>();

  if (fetchErr) {
    return NextResponse.json(
      { error: `Failed to verify question paper: ${fetchErr.message}` },
      { status: 500 }
    );
  }
  if (!existing) {
    return NextResponse.json(
      { error: "Question paper not found." },
      { status: 404 }
    );
  }

  const isTeacher = auth.profile.role === "teacher";
  if (isTeacher) {
    const access = await resolveTeacherAccess(
      auth.supabase,
      schoolId,
      auth.activeSession?.id ?? null,
      auth.profile.id
    );
    const isOwner =
      existing.created_by === auth.profile.id ||
      (access.teacherId !== null && existing.teacher_id === access.teacherId);
    if (!isOwner) {
      return NextResponse.json(
        { error: "Teachers can only edit their own question papers." },
        { status: 403 }
      );
    }

    if (
      updates.class_id &&
      access.assignedClassIds.length > 0 &&
      !access.assignedClassIds.includes(updates.class_id)
    ) {
      return NextResponse.json(
        { error: "Teachers can only assign papers to their assigned classes." },
        { status: 403 }
      );
    }
  }

  if (updates.class_id) {
    const { data: cls } = await auth.supabase
      .from("classes")
      .select("id")
      .eq("id", updates.class_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string }>();
    if (!cls) {
      return NextResponse.json(
        { error: "Selected class not found in your school." },
        { status: 404 }
      );
    }
  }

  if (updates.subject_id) {
    const { data: sub } = await auth.supabase
      .from("subjects")
      .select("id")
      .eq("id", updates.subject_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string }>();
    if (!sub) {
      return NextResponse.json(
        { error: "Selected subject not found in your school." },
        { status: 404 }
      );
    }
  }

  const { data: updated, error: updateErr } = await auth.supabase
    .from("question_papers")
    .update({
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("school_id", schoolId)
    .select(
      "id, school_id, academic_session_id, class_id, subject_id, teacher_id, created_by, title, exam_name, exam_date, duration_minutes, max_marks, instructions, sections, layout_mode, status, created_at, updated_at"
    )
    .maybeSingle<QuestionPaperRecord>();

  if (updateErr) {
    return NextResponse.json(
      { error: `Failed to update question paper: ${updateErr.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json(
      { error: "Question paper not found." },
      { status: 404 }
    );
  }

  return NextResponse.json(
    {
      paper: {
        ...updated,
        max_marks: Number(updated.max_marks),
        sections: Array.isArray(updated.sections) ? updated.sections : [],
      },
    },
    { status: 200 }
  );
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(WRITE_ROLES);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid question paper ID." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const { data: existing, error: fetchErr } = await auth.supabase
    .from("question_papers")
    .select("id, created_by, teacher_id")
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      created_by: string | null;
      teacher_id: string | null;
    }>();

  if (fetchErr) {
    return NextResponse.json(
      { error: `Failed to verify question paper: ${fetchErr.message}` },
      { status: 500 }
    );
  }
  if (!existing) {
    return NextResponse.json(
      { error: "Question paper not found." },
      { status: 404 }
    );
  }

  if (auth.profile.role === "teacher") {
    const access = await resolveTeacherAccess(
      auth.supabase,
      schoolId,
      auth.activeSession?.id ?? null,
      auth.profile.id
    );
    const isOwner =
      existing.created_by === auth.profile.id ||
      (access.teacherId !== null && existing.teacher_id === access.teacherId);
    if (!isOwner) {
      return NextResponse.json(
        { error: "Teachers can only delete their own question papers." },
        { status: 403 }
      );
    }
  }

  const { error: delErr } = await auth.supabase
    .from("question_papers")
    .delete()
    .eq("id", id)
    .eq("school_id", schoolId);

  if (delErr) {
    return NextResponse.json(
      { error: `Failed to delete question paper: ${delErr.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
