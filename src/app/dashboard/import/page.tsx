import { BulkImportWizard } from "@/components/import/BulkImportWizard";

export default function BulkImportPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Bulk Data Import
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Download standardized Excel templates, upload your records, and catch
          phone, email, and duplicate errors before Phase 2 database import.
        </p>
      </div>

      <BulkImportWizard />
    </div>
  );
}
