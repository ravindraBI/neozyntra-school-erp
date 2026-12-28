import { swrJsonFetcher } from "@/components/providers/SWRProvider";
import type {
  FamilyLedgerResponse,
  FeePolicyConfig,
  StudentLedgerResponse,
} from "@/types/fees";
import type { StudentIdFilter, StudentsListResponse } from "@/types/students";
import {
  isOfflineAllowedForRoleModule,
  mapDirectoryStudentToOffline,
  putOfflineClasses,
  putOfflineStudentLedger,
  putOfflineStudents,
  queryOfflineFamilyLedgerResponse,
  queryOfflineStudentLedgerResponse,
  queryOfflineStudentsResponse,
  replaceOfflineFamilyLedgerCache,
  type OfflineRole,
} from "@/lib/offline/localDb";

function isOfflineOrNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed")
  );
}

export async function fetchStudentsWithOfflineFallback(options: {
  url: string;
  schoolId: string;
  role: OfflineRole;
  sessionId?: string | null;
  sessionName?: string | null;
  search?: string;
  classId?: string;
  status?: string;
  idFilter?: StudentIdFilter;
  page?: number;
  pageSize?: number;
}): Promise<StudentsListResponse> {
  const canCache = isOfflineAllowedForRoleModule(options.role, "students");

  // Try Supabase-backed API first when online.
  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      const data = await swrJsonFetcher<StudentsListResponse>(options.url);
      if (canCache && Array.isArray(data.students)) {
        const nowIso = new Date().toISOString();
        void putOfflineStudents(
          options.schoolId,
          data.students.map((s) =>
            mapDirectoryStudentToOffline(options.schoolId, s, nowIso)
          ),
          false
        ).catch(() => {});
      }
      return data;
    } catch (err) {
      if (!canCache || !isOfflineOrNetworkError(err)) {
        throw err;
      }
    }
  }

  if (!canCache) {
    throw new Error("You are offline. Reconnect to load students.");
  }

  return queryOfflineStudentsResponse(options.schoolId, {
    sessionId: options.sessionId,
    sessionName: options.sessionName,
    search: options.search,
    classId: options.classId,
    status: options.status,
    idFilter: options.idFilter,
    page: options.page,
    pageSize: options.pageSize,
  });
}

export async function fetchFamilyLedgerWithOfflineFallback(options: {
  url: string;
  schoolId: string;
  role: OfflineRole;
  sessionId?: string | null;
  sessionName?: string | null;
  search?: string;
  classId?: string;
  village?: string;
  siblingsOnly?: boolean;
  status?: string;
  feeConfig?: FeePolicyConfig;
  isUnfiltered?: boolean;
}): Promise<FamilyLedgerResponse> {
  const canCache = isOfflineAllowedForRoleModule(options.role, "fees");

  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      const data = await swrJsonFetcher<FamilyLedgerResponse>(options.url);
      if (canCache && Array.isArray(data.families) && options.isUnfiltered) {
        const sessId = data.activeSessionId || options.sessionId || "default";
        void replaceOfflineFamilyLedgerCache(
          options.schoolId,
          sessId,
          data.families
        ).catch(() => {});
        if (Array.isArray(data.classes) && data.classes.length > 0) {
          const nowIso = new Date().toISOString();
          void putOfflineClasses(
            options.schoolId,
            data.classes.map((c) => ({
              id: c.id,
              school_id: options.schoolId,
              name: c.name,
              section: c.section,
              wing: null,
              room_no: null,
              display_order: c.display_order ?? 0,
              is_active: true,
              updated_at: nowIso,
            })),
            false
          ).catch(() => {});
        }
      }
      return data;
    } catch (err) {
      if (!canCache || !isOfflineOrNetworkError(err)) {
        throw err;
      }
    }
  }

  if (!canCache) {
    throw new Error("You are offline. Reconnect to load family fees.");
  }

  return queryOfflineFamilyLedgerResponse(options.schoolId, {
    sessionId: options.sessionId,
    sessionName: options.sessionName,
    search: options.search,
    classId: options.classId,
    village: options.village,
    siblingsOnly: options.siblingsOnly,
    status: options.status,
    feeConfig: options.feeConfig,
  });
}

export async function fetchStudentLedgerWithOfflineFallback(options: {
  url: string;
  schoolId: string;
  role: OfflineRole;
  sessionId?: string | null;
  studentId: string;
}): Promise<StudentLedgerResponse> {
  const canCache = isOfflineAllowedForRoleModule(options.role, "fees");

  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      const data = await swrJsonFetcher<StudentLedgerResponse>(options.url);
      if (canCache && data?.student?.id) {
        void putOfflineStudentLedger(
          options.schoolId,
          options.sessionId ?? data.activeSessionId,
          data
        ).catch(() => {});
      }
      return data;
    } catch (err) {
      if (!canCache || !isOfflineOrNetworkError(err)) {
        throw err;
      }
    }
  }

  if (!canCache) {
    throw new Error("You are offline. Reconnect to load fee ledger.");
  }

  const cached = await queryOfflineStudentLedgerResponse(
    options.schoolId,
    options.sessionId ?? null,
    options.studentId
  );
  if (!cached) {
    throw new Error(
      "You are offline and this student's fee ledger is not cached locally yet."
    );
  }
  return cached;
}
