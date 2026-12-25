import { PrintableDefaultersView } from "@/components/fees/PrintableDefaultersView";

interface DefaultersPrintPageProps {
  searchParams: Promise<{
    classId?: string | string[];
    village?: string | string[];
    minDue?: string | string[];
    sessionId?: string | string[];
  }>;
}

export default async function DefaultersPrintPage({
  searchParams,
}: DefaultersPrintPageProps) {
  const params = await searchParams;
  const pick = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] ?? "" : v ?? "";

  return (
    <PrintableDefaultersView
      initialClassId={pick(params.classId)}
      initialVillage={pick(params.village)}
      initialMinDue={pick(params.minDue)}
      initialSessionId={pick(params.sessionId)}
    />
  );
}
