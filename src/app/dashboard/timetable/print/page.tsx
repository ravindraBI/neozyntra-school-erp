import { PrintableTimetableView } from "@/components/timetable/PrintableTimetableView";

interface TimetablePrintPageProps {
  searchParams: Promise<{ day?: string; sessionId?: string }>;
}

export default async function TimetablePrintPage({
  searchParams,
}: TimetablePrintPageProps) {
  const params = await searchParams;
  const day = Number(params.day);
  return (
    <PrintableTimetableView
      initialDay={Number.isFinite(day) && day >= 1 && day <= 6 ? day : 1}
      sessionId={params.sessionId}
    />
  );
}
