import { SubstitutesWorkspace } from "@/components/substitutes/SubstitutesWorkspace";

interface SubstitutesPageProps {
  searchParams: Promise<{ date?: string }>;
}

export default async function SubstitutesPage({
  searchParams,
}: SubstitutesPageProps) {
  const params = await searchParams;
  return <SubstitutesWorkspace initialDate={params.date ?? null} />;
}
