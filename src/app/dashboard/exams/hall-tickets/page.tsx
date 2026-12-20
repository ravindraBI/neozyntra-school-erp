import { PrintableHallTicketsView } from "@/components/exams/PrintableHallTicketsView";

interface HallTicketsPageProps {
  searchParams: Promise<{
    examId?: string;
    classId?: string;
    studentIds?: string;
  }>;
}

export default async function HallTicketsPage({
  searchParams,
}: HallTicketsPageProps) {
  const params = await searchParams;
  return (
    <PrintableHallTicketsView
      examId={params.examId ?? ""}
      classId={params.classId ?? ""}
      studentIdsParam={params.studentIds ?? null}
    />
  );
}
