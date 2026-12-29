import { PrintableIdCardsView } from "@/components/id-cards/PrintableIdCardsView";

interface IdCardsPrintPageProps {
  searchParams: Promise<{
    type?: string;
    scope?: string;
    classId?: string;
    jobKey?: string;
    sessionId?: string;
  }>;
}

export default async function IdCardsPrintPage({
  searchParams,
}: IdCardsPrintPageProps) {
  const params = await searchParams;
  const type = params.type === "teacher" ? "teacher" : "student";
  const scope = params.scope === "all" ? "all" : "";
  const classId = (params.classId ?? "").trim();
  const jobKey = (params.jobKey ?? "").trim();
  const sessionId = (params.sessionId ?? "").trim();

  return (
    <PrintableIdCardsView
      type={type}
      scope={scope}
      classId={classId}
      jobKey={jobKey}
      sessionId={sessionId}
    />
  );
}
