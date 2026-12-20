import {
  FeesWorkspace,
  type FeesTabKey,
} from "@/components/fees/FeesWorkspace";

interface FeesPageProps {
  searchParams: Promise<{
    tab?: string | string[];
    studentId?: string | string[];
  }>;
}

export default async function FeesPage({ searchParams }: FeesPageProps) {
  const params = await searchParams;
  const rawTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const rawStudent = Array.isArray(params.studentId)
    ? params.studentId[0]
    : params.studentId;

  let initialTab: FeesTabKey = "collection";
  let initialSubView: "receipts" | "defaulters" = "receipts";

  if (rawTab === "structure") initialTab = "structure";
  else if (rawTab === "generate") initialTab = "generate";
  else if (rawTab === "concessions") initialTab = "concessions";
  else if (rawTab === "receipts") {
    initialTab = "defaulters";
    initialSubView = "receipts";
  } else if (rawTab === "defaulters") {
    initialTab = "defaulters";
    initialSubView = "defaulters";
  }

  return (
    <FeesWorkspace
      initialTab={initialTab}
      initialSubView={initialSubView}
      initialStudentId={rawStudent ?? null}
    />
  );
}
