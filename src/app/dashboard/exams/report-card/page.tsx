import { PrintableReportCardView } from "@/components/exams/PrintableReportCardView";

interface ReportCardPageProps {
  searchParams: Promise<{ examId?: string; classId?: string; studentId?: string }>;
}

export default async function ReportCardPage({
  searchParams,
}: ReportCardPageProps) {
  const params = await searchParams;
  return (
    <PrintableReportCardView
      examId={params.examId ?? ""}
      classId={params.classId ?? ""}
      studentId={params.studentId ?? null}
    />
  );
}
