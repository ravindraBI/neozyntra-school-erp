import { PrintableReportCardView } from "@/components/exams/PrintableReportCardView";
import {
  getTeacherAssignedClassIds,
  loadTeacherContext,
} from "@/lib/auth/require-teacher";
import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";

interface TeacherReportCardsPageProps {
  searchParams: Promise<{
    examId?: string;
    classId?: string;
    studentId?: string;
  }>;
}

export default async function TeacherReportCardsPage({
  searchParams,
}: TeacherReportCardsPageProps) {
  const params = await searchParams;
  const examId = params.examId ?? "";
  const classId = params.classId ?? "";
  const studentId = params.studentId ?? null;

  const ctx = await loadTeacherContext();
  if (ctx.status !== "ok") {
    return (
      <div className="erp-card rounded-2xl p-6 text-center text-xs text-slate-600">
        Unauthorized access.
      </div>
    );
  }

  const assigned = await getTeacherAssignedClassIds(
    ctx.supabase,
    ctx.school.id,
    ctx.session.id,
    ctx.teacher.id
  );

  if (classId && !assigned.classIds.includes(classId)) {
    return (
      <div className="erp-card space-y-3 rounded-2xl p-6 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-amber-500" />
        <p className="text-sm font-bold text-slate-900">Class Not Assigned</p>
        <p className="text-xs text-slate-500">
          You can only view report cards for classes assigned to you.
        </p>
        <Link
          href="/teacher/marks"
          className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Marks Entry
        </Link>
      </div>
    );
  }

  return (
    <PrintableReportCardView
      examId={examId}
      classId={classId}
      studentId={studentId}
      backHref="/teacher/marks"
      backLabel="Back to Marks"
    />
  );
}
