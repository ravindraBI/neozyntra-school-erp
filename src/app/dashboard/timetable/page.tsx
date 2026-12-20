import {
  TimetableWorkspace,
  type TimetableTabKey,
} from "@/components/timetable/TimetableWorkspace";

interface TimetablePageProps {
  searchParams: Promise<{ tab?: string }>;
}

const VALID_TABS = new Set<TimetableTabKey>(["schedule", "matrix", "workload"]);

export default async function TimetablePage({
  searchParams,
}: TimetablePageProps) {
  const params = await searchParams;
  const rawTab = (params.tab ?? "").trim().toLowerCase() as TimetableTabKey;
  const initialTab: TimetableTabKey = VALID_TABS.has(rawTab)
    ? rawTab
    : "matrix";

  return <TimetableWorkspace initialTab={initialTab} />;
}
