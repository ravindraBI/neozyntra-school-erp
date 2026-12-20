import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function TeachersPage() {
  return (
    <ModulePlaceholder
      title="Teachers & Staff"
      phase="Phase 2"
      description="Faculty and non-teaching staff directory with role-based ERP login provisioning, employee codes, and workload tracking."
      highlights={[
        "Staff directory & profiles",
        "Role-based login provisioning",
        "Subject specialization tags",
        "Bulk Excel import commit",
      ]}
    />
  );
}
