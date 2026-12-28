import type { ClassDirectoryItem } from "@/types/academics";
import type { FamilyLedgerResponse } from "@/types/fees";
import type { StudentsListResponse } from "@/types/students";
import {
  isOfflineAllowedForRoleModule,
  mapDirectoryStudentToOffline,
  putOfflineClasses,
  putOfflineStudents,
  replaceOfflineFamilyLedgerCache,
  type OfflineClassRecord,
  type OfflineRole,
  type OfflineStudentRecord,
} from "@/lib/offline/localDb";

export interface HydrateLocalCacheParams {
  schoolId: string;
  academicSessionId: string | null;
  role: OfflineRole;
  force?: boolean;
}

export interface HydrateLocalCacheResult {
  skipped: boolean;
  classesCached: number;
  studentsCached: number;
  feesCached: number;
}

const HYDRATE_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_STUDENT_PAGES = 25; // up to 5,000 students

const inFlightByKey = new Map<string, Promise<HydrateLocalCacheResult>>();
const lastSuccessByKey = new Map<string, number>();

/**
 * Background sync helper that hydrates Dexie from existing authenticated API routes
 * when online. Strictly scoped by `school_id`, skips Super Admin completely, and
 * respects per-role module gating (School Admin: Classes/Students/Fees, Teacher: Classes).
 */
export async function hydrateLocalCache(
  params: HydrateLocalCacheParams
): Promise<HydrateLocalCacheResult> {
  const empty: HydrateLocalCacheResult = {
    skipped: true,
    classesCached: 0,
    studentsCached: 0,
    feesCached: 0,
  };

  if (typeof window === "undefined") return empty;
  if (typeof navigator !== "undefined" && !navigator.onLine) return empty;
  if (window.location.pathname.startsWith("/super-admin")) return empty;

  const schoolId = String(params.schoolId ?? "").trim();
  const role = String(params.role ?? "").trim().toLowerCase();
  if (!schoolId || !role || role === "super_admin") return empty;

  const canClasses = isOfflineAllowedForRoleModule(role, "classes");
  const canStudents = isOfflineAllowedForRoleModule(role, "students");
  const canFees = isOfflineAllowedForRoleModule(role, "fees");
  if (!canClasses && !canStudents && !canFees) return empty;

  const sessionId = params.academicSessionId?.trim() || "";
  const key = `${schoolId}:${role}:${sessionId || "current"}`;

  if (!params.force) {
    const lastTs = lastSuccessByKey.get(key) ?? 0;
    if (Date.now() - lastTs < HYDRATE_COOLDOWN_MS) {
      return empty;
    }
  }

  const existing = inFlightByKey.get(key);
  if (existing) return existing;

  const task = (async (): Promise<HydrateLocalCacheResult> => {
    const result: HydrateLocalCacheResult = {
      skipped: false,
      classesCached: 0,
      studentsCached: 0,
      feesCached: 0,
    };

    const nowIso = new Date().toISOString();
    const tasks: Promise<void>[] = [];

    if (canClasses) {
      tasks.push(
        (async () => {
          const url = sessionId
            ? `/api/school/classes?sessionId=${encodeURIComponent(sessionId)}`
            : "/api/school/classes";
          const res = await fetch(url, { cache: "no-store" });
          if (!res.ok) return;
          const json = (await res.json()) as { classes?: ClassDirectoryItem[] };
          const list = Array.isArray(json.classes) ? json.classes : [];
          const mapped: OfflineClassRecord[] = list.map((c) => ({
            id: c.id,
            school_id: schoolId,
            name: c.name,
            section: c.section,
            wing: c.wing ?? null,
            room_no: c.room_no ?? null,
            display_order: Number(c.display_order ?? 0),
            is_active: c.is_active !== false,
            updated_at: nowIso,
          }));
          result.classesCached = await putOfflineClasses(schoolId, mapped, true);
        })()
      );
    }

    if (canStudents) {
      tasks.push(
        (async () => {
          const collected: OfflineStudentRecord[] = [];
          let page = 1;
          let total = 1;
          let allOk = true;

          while (collected.length < total && page <= MAX_STUDENT_PAGES) {
            const qs = new URLSearchParams({
              status: "all",
              page: String(page),
              pageSize: "200",
              ...(sessionId ? { sessionId } : {}),
            });
            const res = await fetch(`/api/school/students?${qs.toString()}`, {
              cache: "no-store",
            });
            if (!res.ok) {
              allOk = false;
              break;
            }
            const json = (await res.json()) as StudentsListResponse;
            const batch = Array.isArray(json.students) ? json.students : [];
            for (const item of batch) {
              collected.push(mapDirectoryStudentToOffline(schoolId, item, nowIso));
            }
            total = json.total ?? collected.length;
            if (batch.length === 0) break;
            page += 1;
          }

          if (allOk) {
            result.studentsCached = await putOfflineStudents(
              schoolId,
              collected,
              true
            );
          }
        })()
      );
    }

    if (canFees) {
      tasks.push(
        (async () => {
          const url = sessionId
            ? `/api/school/fees/family-ledger?sessionId=${encodeURIComponent(sessionId)}`
            : "/api/school/fees/family-ledger";
          const res = await fetch(url, { cache: "no-store" });
          if (!res.ok) return;
          const json = (await res.json()) as FamilyLedgerResponse;
          if (!Array.isArray(json.families)) return;
          result.feesCached = await replaceOfflineFamilyLedgerCache(
            schoolId,
            json.activeSessionId || sessionId || "default",
            json.families
          );
        })()
      );
    }

    await Promise.allSettled(tasks);
    lastSuccessByKey.set(key, Date.now());
    return result;
  })();

  inFlightByKey.set(key, task);
  try {
    return await task;
  } finally {
    inFlightByKey.delete(key);
  }
}
