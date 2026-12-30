import {
  ExamsWorkspace,
  type ExamsTabKey,
} from "@/components/exams/ExamsWorkspace";

interface ExamsPageProps {
  searchParams: Promise<{
    tab?: string;
    examId?: string;
    classId?: string;
    scheduleId?: string;
  }>;
}

const VALID_TABS = new Set<ExamsTabKey>([
  "exams",
  "schedule",
  "marks",
  "reports",
  "papers",
]);

export default async function ExamsPage({ searchParams }: ExamsPageProps) {
  const params = await searchParams;
  const rawTab = (params.tab ?? "").trim().toLowerCase() as ExamsTabKey;
  const initialTab: ExamsTabKey = VALID_TABS.has(rawTab) ? rawTab : "exams";

  return (
    <ExamsWorkspace
      initialTab={initialTab}
      initialExamId={params.examId ?? null}
      initialClassId={params.classId ?? null}
      initialScheduleId={params.scheduleId ?? null}
    />
  );
}
