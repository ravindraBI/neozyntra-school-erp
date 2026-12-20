import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function AttendancePage() {
  return (
    <ModulePlaceholder
      title="Attendance"
      phase="Phase 3"
      description="Fast daily student and staff attendance marking with absentee alerts, leave tracking, and monthly summaries."
      highlights={[
        "One-tap class attendance grid",
        "Staff check-in & leave status",
        "Monthly percentage sheets",
        "WhatsApp absentee alerts",
      ]}
    />
  );
}
