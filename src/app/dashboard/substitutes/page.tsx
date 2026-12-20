import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function SubstitutesPage() {
  return (
    <ModulePlaceholder
      title="Substitutes"
      phase="Phase 3"
      description="Smart daily substitution management to cover absent teachers with workload-balanced recommendations."
      highlights={[
        "Absent teacher period detection",
        "Free teacher recommendations",
        "Substitution log & history",
        "Instant teacher notifications",
      ]}
    />
  );
}
