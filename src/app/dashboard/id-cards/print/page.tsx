import { PrintableIdCardsView } from "@/components/id-cards/PrintableIdCardsView";

interface IdCardsPrintPageProps {
  searchParams: Promise<{ type?: string; ids?: string }>;
}

export default async function IdCardsPrintPage({
  searchParams,
}: IdCardsPrintPageProps) {
  const params = await searchParams;
  const type = params.type === "teacher" ? "teacher" : "student";
  return <PrintableIdCardsView type={type} ids={params.ids ?? ""} />;
}
