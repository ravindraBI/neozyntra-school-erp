import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function DocumentsPage() {
  return (
    <ModulePlaceholder
      title="TC & ID Cards"
      phase="Phase 4"
      description="Generate branded Transfer Certificates using your configured TC prefix, bonafide letters, and printable student/staff ID cards."
      highlights={[
        "Prefixed TC register & print",
        "Student & staff ID card layouts",
        "Bonafide & character letters",
        "Branded with uploaded school logo",
      ]}
    />
  );
}
