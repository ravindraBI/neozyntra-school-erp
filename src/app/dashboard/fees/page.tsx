import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function FeesPage() {
  return (
    <ModulePlaceholder
      title="Fees & Receipts"
      phase="Phase 4"
      description="Configure fee heads, monthly/quarterly installments, discounts, fee collection counters, and sequential receipt generation."
      highlights={[
        "Fee structure & concessions",
        "Sequential prefixed receipts",
        "Defaulter & dues ledger",
        "Payment mode reconciliation",
      ]}
    />
  );
}
