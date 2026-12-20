import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function StudentsPage() {
  return (
    <ModulePlaceholder
      title="Students"
      phase="Phase 2"
      description="Complete student directory with class/section assignment, guardian contacts, profiles, and annual promotion workflows."
      highlights={[
        "Searchable student roster",
        "Bulk Excel import commit",
        "Parent & guardian contact cards",
        "Session promotion & alumni tracking",
      ]}
    />
  );
}
