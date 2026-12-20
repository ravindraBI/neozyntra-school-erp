import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function TimetablePage() {
  return (
    <ModulePlaceholder
      title="Timetable & Live Grid"
      phase="Phase 3"
      description="Period-wise weekly timetable builder with automatic clash detection and a live school-wide period status grid."
      highlights={[
        "Class & teacher timetables",
        "Real-time clash detection",
        "Live ongoing period board",
        "Free period teacher finder",
      ]}
    />
  );
}
