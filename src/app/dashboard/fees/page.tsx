import {
  FeesWorkspace,
  type FeesTabKey,
  type StructureSubTabKey,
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

  let initialTab: FeesTabKey = "family";
  let initialStructureSubTab: StructureSubTabKey = "heads";
  let initialCounterMode: "family" | "student" = rawStudent ? "student" : "family";

  if (rawTab === "collection") {
    initialTab = "family";
    initialCounterMode = "student";
  } else if (rawTab === "family") {
    initialTab = "family";
    initialCounterMode = "family";
  } else if (rawTab === "receipts") {
    initialTab = "receipts";
  } else if (rawTab === "eod") {
    initialTab = "eod";
  } else if (rawTab === "structure") {
    initialTab = "structure";
    initialStructureSubTab = "heads";
  } else if (rawTab === "generate") {
    initialTab = "structure";
    initialStructureSubTab = "generate";
  } else if (rawTab === "concessions") {
    initialTab = "structure";
    initialStructureSubTab = "concessions";
  } else if (rawTab === "defaulters") {
    initialTab = "structure";
    initialStructureSubTab = "defaulters";
  }

  return (
    <FeesWorkspace
      initialTab={initialTab}
      initialStructureSubTab={initialStructureSubTab}
      initialCounterMode={initialCounterMode}
      initialStudentId={rawStudent ?? null}
    />
  );
}
