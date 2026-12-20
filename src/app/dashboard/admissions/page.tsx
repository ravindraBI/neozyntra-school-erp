import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function AdmissionsPage() {
  return (
    <ModulePlaceholder
      title="Admissions"
      phase="Phase 2"
      description="End-to-end inquiry tracking, admission forms, document checklists, and one-click enrollment into classes and sections."
      highlights={[
        "Inquiry & follow-up pipeline",
        "Admission number auto-series",
        "Document verification checklist",
        "Session-scoped student enrollment",
      ]}
    />
  );
}
