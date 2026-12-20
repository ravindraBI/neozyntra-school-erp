import { SchoolBulkImportClient } from "@/components/import/SchoolBulkImportClient";

export default function BulkImportPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Bulk Data Import
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Download standardized Excel templates, validate rows instantly, and
          bulk upsert Classes &amp; Sections, Teachers, and Students (with
          automatic family/sibling grouping and quota checks) directly into
          Supabase.
        </p>
      </div>

      <SchoolBulkImportClient />
    </div>
  );
}
