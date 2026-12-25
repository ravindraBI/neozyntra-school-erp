import { TcWorkspace } from "@/components/tc/TcWorkspace";

interface TcPageProps {
  searchParams: Promise<{ issueFor?: string | string[] }>;
}

export default async function TcPage({ searchParams }: TcPageProps) {
  const params = await searchParams;
  const raw = Array.isArray(params.issueFor)
    ? params.issueFor[0]
    : params.issueFor;
  return <TcWorkspace initialIssueStudentId={raw ?? null} />;
}
