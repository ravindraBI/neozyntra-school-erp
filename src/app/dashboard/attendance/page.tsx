import {
  AttendanceWorkspace,
  type AttendanceTabKey,
} from "@/components/attendance/AttendanceWorkspace";

interface AttendancePageProps {
  searchParams: Promise<{ tab?: string; classId?: string; date?: string }>;
}

const VALID_TABS = new Set<AttendanceTabKey>(["students", "staff", "register"]);

export default async function AttendancePage({
  searchParams,
}: AttendancePageProps) {
  const params = await searchParams;
  const rawTab = (params.tab ?? "").trim().toLowerCase() as AttendanceTabKey;
  const initialTab: AttendanceTabKey = VALID_TABS.has(rawTab)
    ? rawTab
    : "students";

  return (
    <AttendanceWorkspace
      initialTab={initialTab}
      initialClassId={params.classId ?? null}
      initialDate={params.date ?? null}
    />
  );
}
