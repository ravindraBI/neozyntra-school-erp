import { ModulePlaceholder } from "@/components/dashboard/ModulePlaceholder";

export default function ExamsPage() {
  return (
    <ModulePlaceholder
      title="Exams & Marks"
      phase="Phase 4"
      description="Create exam schedules, enter subject-wise marks and grades, and generate clean printable report cards."
      highlights={[
        "Term & unit test setup",
        "Fast spreadsheet marks entry",
        "Auto grading & rank logic",
        "Printable report cards",
      ]}
    />
  );
}
