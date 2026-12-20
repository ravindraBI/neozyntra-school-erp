import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function ReportsPage() {
  return (
    <ModulePlaceholder
      title="Reports Hub"
      phase="Phase 4"
      description="Centralized analytics and exportable PDF/Excel reports across academics, attendance, fees, and staff operations."
      highlights={[
        "Daily fee collection & pending dues",
        "Monthly attendance registers",
        "Class-wise exam result sheets",
        "One-click Excel & PDF exports",
      ]}
    />
  );
}
