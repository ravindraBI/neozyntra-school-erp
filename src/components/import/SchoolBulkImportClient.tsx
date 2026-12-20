"use client";

import { useCallback } from "react";
import {
  BulkImportWizard,
  type BulkImportCommitResult,
} from "@/components/import/BulkImportWizard";
import type { BulkImportApiResult } from "@/types/academics";
import type {
  ImportDatasetKey,
  ValidatedImportRow,
} from "@/lib/import/templates";

export function SchoolBulkImportClient() {
  const handleCommit = useCallback(
    async ({
      dataset,
      rows,
      fileName,
    }: {
      dataset: ImportDatasetKey;
      rows: ValidatedImportRow[];
      fileName: string;
    }): Promise<BulkImportCommitResult> => {
      if (dataset === "students") {
        return {
          committed: false,
          message: `Validation Passed (${rows.length} valid student ${
            rows.length === 1 ? "row" : "rows"
          }) — Live Database Commit unlocks in the next step (Students & Admissions).`,
        };
      }

      const endpoint =
        dataset === "classes"
          ? "/api/school/import/classes"
          : "/api/school/import/teachers";

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName,
          rows: rows.map((r) => ({
            rowNumber: r.rowNumber,
            ...r.data,
          })),
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as Partial<
        BulkImportApiResult & { error?: string }
      >;

      if (!response.ok) {
        throw new Error(
          payload.error || `Bulk import failed (HTTP ${response.status}).`
        );
      }

      const inserted = payload.inserted ?? 0;
      const updated = payload.updated ?? 0;
      const failed = payload.failed ?? 0;
      const warningSuffix = payload.auditWarning
        ? ` (${payload.auditWarning})`
        : "";
      const errorPreview =
        payload.errors && payload.errors.length > 0
          ? ` First error: Row ${payload.errors[0].rowNumber} (${payload.errors[0].identifier}): ${payload.errors[0].message}`
          : "";

      return {
        committed: true,
        message: `Import complete — ${inserted} inserted, ${updated} updated, ${failed} failed.${errorPreview}${warningSuffix}`,
      };
    },
    []
  );

  return (
    <BulkImportWizard defaultDataset="classes" onCommit={handleCommit} />
  );
}
