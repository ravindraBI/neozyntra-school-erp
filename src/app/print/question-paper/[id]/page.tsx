import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTeacherAssignedClassIds } from "@/lib/auth/require-teacher";
import { isValidUuid } from "@/lib/super-admin/validation";
import { PrintableQuestionPaperView } from "@/components/question-papers/PrintableQuestionPaperView";
import type {
  PrintableQuestionPaperPayload,
  QuestionPaperRecord,
} from "@/types/question-papers";

export const dynamic = "force-dynamic";

interface PrintQuestionPaperPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string }>;
}

const READ_ROLES = ["teacher", "school_admin", "supervisor", "clerk"] as const;

export default async function PrintQuestionPaperPage({
  params,
  searchParams,
}: PrintQuestionPaperPageProps) {
  const auth = await requireSchoolUser(READ_ROLES);
  if (!auth.authorized) {
    if (auth.response.status === 401) {
      redirect("/login");
    }
    return (
      <div className="flex min-h-screen items-center justify-center bg-white p-6 text-slate-900">
        <div className="max-w-md rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-rose-900">
          <AlertCircle className="mx-auto mb-2 h-6 w-6 text-rose-600" />
          <p className="text-sm font-bold">
            You do not have permission to view this question paper.
          </p>
          <Link href="/login" className="mt-3 inline-block text-xs underline">
            Return to Login
          </Link>
        </div>
      </div>
    );
  }

  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const defaultBack =
    auth.profile.role === "teacher"
      ? "/teacher/papers"
      : "/dashboard/exams?tab=papers";
  const backHref =
    sp.from === "teacher"
      ? "/teacher/papers"
      : sp.from === "admin"
        ? "/dashboard/exams?tab=papers"
        : defaultBack;

  if (!isValidUuid(id)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white p-6 text-slate-900">
        <div className="max-w-md rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-rose-900">
          <AlertCircle className="mx-auto mb-2 h-6 w-6 text-rose-600" />
          <p className="text-sm font-bold">Invalid question paper ID.</p>
          <Link href={backHref} className="mt-3 inline-block text-xs underline">
            ← Go Back
          </Link>
        </div>
      </div>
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

  if (error || !paper) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white p-6 text-slate-900">
        <div className="max-w-md rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-rose-900">
          <AlertCircle className="mx-auto mb-2 h-6 w-6 text-rose-600" />
          <p className="text-sm font-bold">Question paper not found.</p>
          <Link href={backHref} className="mt-3 inline-block text-xs underline">
            ← Go Back
          </Link>
        </div>
      </div>
    );
  }

  const isTeacher = auth.profile.role === "teacher";
  const isOfficeEditor =
    auth.profile.role === "school_admin" ||
    auth.profile.role === "supervisor";
  let isOwner = paper.created_by === auth.profile.id;

  if (isTeacher) {
    const { data: tRow } = await auth.supabase
      .from("teachers")
      .select("id")
      .eq("school_id", schoolId)
      .eq("user_profile_id", auth.profile.id)
      .eq("is_active", true)
      .maybeSingle<{ id: string }>();

    const teacherId = tRow?.id ?? null;
    isOwner =
      isOwner || (teacherId !== null && paper.teacher_id === teacherId);

    let assignedClassIds: string[] = [];
    if (teacherId && auth.activeSession?.id) {
      const assigned = await getTeacherAssignedClassIds(
        auth.supabase,
        schoolId,
        auth.activeSession.id,
        teacherId
      );
      assignedClassIds = assigned.classIds;
    }

    const classAllowed =
      paper.class_id !== null && assignedClassIds.includes(paper.class_id);
    if (!isOwner && !classAllowed) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-white p-6 text-slate-900">
          <div className="max-w-md rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-rose-900">
            <AlertCircle className="mx-auto mb-2 h-6 w-6 text-rose-600" />
            <p className="text-sm font-bold">
              You do not have access to print this question paper.
            </p>
            <Link
              href={backHref}
              className="mt-3 inline-block text-xs underline"
            >
              ← Go Back
            </Link>
          </div>
        </div>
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

  return <PrintableQuestionPaperView data={payload} backHref={backHref} />;
}
