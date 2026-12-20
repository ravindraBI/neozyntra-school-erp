import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function NoticesPage() {
  return (
    <ModulePlaceholder
      title="Notices"
      phase="Phase 3"
      description="Publish school circulars, holiday notices, and announcements targeted to specific classes, staff, or the whole school."
      highlights={[
        "School-wide & class circulars",
        "Draft, schedule & archive",
        "Attachment support",
        "WhatsApp-ready copy text",
      ]}
    />
  );
}
