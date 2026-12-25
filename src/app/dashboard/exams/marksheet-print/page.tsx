import { PrintableMarksheetView } from "@/components/exams/PrintableMarksheetView";

interface MarksheetPrintPageProps {
  searchParams: Promise<{
    examId?: string;
    classId?: string;
    allClasses?: string;
  }>;
}

export default async function MarksheetPrintPage({
  searchParams,
}: MarksheetPrintPageProps) {
  const params = await searchParams;
  return (
    <PrintableMarksheetView
      examId={params.examId ?? ""}
      classId={params.classId ?? null}
      allClasses={params.allClasses === "true"}
    />
  );
}
