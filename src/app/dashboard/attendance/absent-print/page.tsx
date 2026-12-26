import { PrintableAbsentListView } from "@/components/attendance/PrintableAbsentListView";

interface AbsentPrintPageProps {
  searchParams: Promise<{ date?: string; sessionId?: string }>;
}

export default async function AbsentPrintPage({
  searchParams,
}: AbsentPrintPageProps) {
  const params = await searchParams;
  return (
    <PrintableAbsentListView date={params.date} sessionId={params.sessionId} />
  );
}
