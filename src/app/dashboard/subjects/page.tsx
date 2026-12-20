import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function SubjectsPage() {
  return (
    <ModulePlaceholder
      title="Subjects"
      phase="Phase 2"
      description="Manage scholastic and co-scholastic subjects, subject codes, class mappings, and faculty allocations."
      highlights={[
        "Core & elective subject catalog",
        "Class-subject curriculum matrix",
        "Theory & practical weightage",
        "Teacher subject mapping",
      ]}
    />
  );
}
