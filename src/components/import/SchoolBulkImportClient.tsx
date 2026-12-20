"use client";

import { useCallback } from "react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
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
  const { activeSessionId } = useSchoolContext();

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
      const endpoint =
        dataset === "classes"
          ? "/api/school/import/classes"
          : dataset === "teachers"
            ? "/api/school/import/teachers"
            : "/api/school/import/students";

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName,
          ...(dataset === "students" && activeSessionId
            ? { academic_session_id: activeSessionId }
            : {}),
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

      return {
        committed: true,
        message: `Import complete — ${inserted} inserted, ${updated} updated, ${failed} failed.${warningSuffix}`,
        serverErrors: payload.errors ?? [],
      };
    },
    [activeSessionId]
  );

  return (
    <BulkImportWizard defaultDataset="students" onCommit={handleCommit} />
  );
}
