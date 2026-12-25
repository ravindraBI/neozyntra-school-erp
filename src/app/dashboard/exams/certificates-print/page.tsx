import { PrintableCertificatesView } from "@/components/exams/PrintableCertificatesView";

interface CertificatesPrintPageProps {
  searchParams: Promise<{
    examId?: string;
    classId?: string;
  }>;
}

export default async function CertificatesPrintPage({
  searchParams,
}: CertificatesPrintPageProps) {
  const params = await searchParams;
  return (
    <PrintableCertificatesView
      examId={params.examId ?? ""}
      classId={params.classId ?? ""}
    />
  );
}
