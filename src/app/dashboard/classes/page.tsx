import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function ClassesPage() {
  return (
    <ModulePlaceholder
      title="Classes & Sections"
      phase="Phase 2"
      description="Configure academic grades, sections, room numbers, seating capacities, and class teacher assignments per session."
      highlights={[
        "Class & section builder",
        "Room & capacity management",
        "Class teacher mapping",
        "Bulk Excel import commit",
      ]}
    />
  );
}
