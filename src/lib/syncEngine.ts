import {
  getLocalDb,
  isOfflineAllowedForRoleModule,
  putOfflineAttendance,
  type OfflineAttendanceRecord,
  type OfflineModule,
  type OfflineRole,
  type OfflineSyncQueueItem,
  type SyncAction,
} from "@/lib/offline/localDb";

export interface SyncToastEvent {
  id: string;
  message: string;
  tone: "info" | "success" | "warning" | "error";
}

export interface SyncQueuePayload {
  endpoint: string;
  method: "POST" | "PATCH" | "PUT" | "DELETE";
  body: Record<string, unknown>;
}

export interface SyncSnapshot {
  online: boolean;
  isSyncing: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
}

export type SubmitWithQueueResult<T> =
  | { mode: "online"; data: T; clientUuid: string; deduplicated?: boolean }
  | { mode: "queued"; queueId: number | null; clientUuid: string; message: string }
  | { mode: "error"; status: number; error: string; clientUuid: string };

export interface ProcessSyncResult {
  synced: number;
  failed: number;
  skipped: number;
  stoppedOffline: boolean;
}

type SyncListener = () => void;

const listeners = new Set<SyncListener>();
let activeSyncLock = false;
let lastSyncedAt: string | null = null;
let autoSyncCleanup: (() => void) | null = null;

function generateClientUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // RFC-4122 v4 fallback for older webviews
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isNetworkFailure(err: unknown): boolean {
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

function notifyListeners() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Never break sibling subscribers
    }
  }
}

export function subscribeSyncEngine(listener: SyncListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitSyncToast(
  message: string,
  tone: SyncToastEvent["tone"] = "info"
): void {
  if (typeof window === "undefined") return;
  const detail: SyncToastEvent = {
    id: generateClientUuid(),
    message,
    tone,
  };
  window.dispatchEvent(new CustomEvent<SyncToastEvent>("nz:toast", { detail }));
}

export async function getSyncSnapshot(
  schoolId: string | null | undefined
): Promise<SyncSnapshot> {
  const online = typeof navigator === "undefined" ? true : navigator.onLine;
  const cleaned = String(schoolId ?? "").trim();
  if (!cleaned || typeof window === "undefined") {
    return {
      online,
      isSyncing: activeSyncLock,
      pendingCount: 0,
      failedCount: 0,
      lastSyncedAt,
    };
  }

  const db = getLocalDb();
  if (!db) {
    return {
      online,
      isSyncing: activeSyncLock,
      pendingCount: 0,
      failedCount: 0,
      lastSyncedAt,
    };
  }

  try {
    const rows = await db.syncQueue.where("school_id").equals(cleaned).toArray();
    const pendingCount = rows.filter(
      (r) => r.status === "pending" || r.status === "syncing"
    ).length;
    const failedCount = rows.filter((r) => r.status === "failed").length;
    return {
      online,
      isSyncing: activeSyncLock,
      pendingCount,
      failedCount,
      lastSyncedAt,
    };
  } catch {
    return {
      online,
      isSyncing: activeSyncLock,
      pendingCount: 0,
      failedCount: 0,
      lastSyncedAt,
    };
  }
}

function isSuperAdminContext(role: OfflineRole, endpoint?: string): boolean {
  if (String(role ?? "").trim().toLowerCase() === "super_admin") return true;
  if (
    typeof window !== "undefined" &&
    window.location.pathname.startsWith("/super-admin")
  ) {
    return true;
  }
  if (endpoint && endpoint.startsWith("/api/super-admin")) return true;
  return false;
}

/**
 * Intercepts daily school write submissions (Attendance & Fee Collection).
 * - Online: sends directly to the Supabase-backed API route with `client_mutation_id`.
 * - Offline (or network error) & allowed role/module: queues into Dexie `syncQueue`
 *   with status `'pending'`, caches optimistic attendance rows locally, and emits a toast.
 * - HTTP 4xx/5xx business errors are surfaced immediately (never silently queued).
 */
export async function submitWithOfflineQueue<T = Record<string, unknown>>(options: {
  schoolId: string;
  role: OfflineRole;
  module: Exclude<OfflineModule, "classes">;
  tableName: string;
  action: SyncAction;
  endpoint: string;
  method?: "POST" | "PATCH" | "PUT" | "DELETE";
  body: Record<string, unknown>;
  clientUuid?: string;
  /** Optional optimistic attendance records written to Dexie when queued offline. */
  optimisticAttendance?: OfflineAttendanceRecord[];
}): Promise<SubmitWithQueueResult<T>> {
  const clientUuid = options.clientUuid?.trim() || generateClientUuid();
  const method = options.method ?? "POST";
  const bodyWithId: Record<string, unknown> = {
    ...options.body,
    client_mutation_id: clientUuid,
  };

  const canQueueOffline =
    !isSuperAdminContext(options.role, options.endpoint) &&
    isOfflineAllowedForRoleModule(options.role, options.module);

  const attemptOnline = async (): Promise<SubmitWithQueueResult<T>> => {
    const res = await fetch(options.endpoint, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Client-Mutation-Id": clientUuid,
      },
      body: JSON.stringify(bodyWithId),
    });
    const json = (await res.json().catch(() => ({}))) as T & {
      error?: string;
      deduplicated?: boolean;
    };
    if (!res.ok) {
      return {
        mode: "error",
        status: res.status,
        error: json.error || `Request failed (HTTP ${res.status}).`,
        clientUuid,
      };
    }
    return {
      mode: "online",
      data: json,
      clientUuid,
      deduplicated: Boolean(json.deduplicated),
    };
  };

  // Try Supabase-backed API directly when online.
  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      return await attemptOnline();
    } catch (err) {
      if (!canQueueOffline || !isNetworkFailure(err)) {
        return {
          mode: "error",
          status: 0,
          error:
            err instanceof Error
              ? err.message
              : "Network error submitting request.",
          clientUuid,
        };
      }
      // Network dropped mid-request — fall through to offline queue below.
    }
  }

  if (!canQueueOffline) {
    return {
      mode: "error",
      status: 0,
      error:
        "You are offline. Offline queueing is only enabled for School Admin (Fees/Students) and Teacher (Attendance).",
      clientUuid,
    };
  }

  const schoolId = String(options.schoolId ?? "").trim();
  if (!schoolId) {
    return {
      mode: "error",
      status: 0,
      error: "Cannot queue offline mutation without a valid school_id.",
      clientUuid,
    };
  }

  const db = getLocalDb();
  if (!db) {
    return {
      mode: "error",
      status: 0,
      error: "Offline storage (IndexedDB) is unavailable in this browser.",
      clientUuid,
    };
  }

  const nowIso = new Date().toISOString();
  const payload: SyncQueuePayload = {
    endpoint: options.endpoint,
    method,
    body: bodyWithId,
  };

  // Prevent duplicate queue entries for the same clientUuid.
  const existing = await db.syncQueue
    .where("clientUuid")
    .equals(clientUuid)
    .first();
  const queueId = existing?.id
    ? existing.id
    : await db.syncQueue.add({
        school_id: schoolId,
        module: options.module,
        tableName: options.tableName,
        action: options.action,
        payload: payload as unknown as Record<string, unknown>,
        clientUuid,
        status: "pending",
        createdAt: nowIso,
        errorMessage: null,
        retryCount: 0,
        updatedAt: nowIso,
      });

  if (
    options.module === "attendance" &&
    Array.isArray(options.optimisticAttendance) &&
    options.optimisticAttendance.length > 0
  ) {
    await putOfflineAttendance(schoolId, options.optimisticAttendance).catch(
      () => {}
    );
  }

  const msg = "Saved offline - will sync automatically";
  emitSyncToast(msg, "warning");
  notifyListeners();

  return {
    mode: "queued",
    queueId: typeof queueId === "number" ? queueId : null,
    clientUuid,
    message: msg,
  };
}

/**
 * Processes pending `syncQueue` items strictly scoped to `schoolId` in FIFO order.
 * Never drops data:
 *  - Success (HTTP 2xx): marks `'synced'`.
 *  - Server rejection (4xx/5xx): marks `'failed'` with `errorMessage`.
 *  - Network drop mid-sync: resets item back to `'pending'` and stops.
 */
export async function processSyncQueue(options: {
  schoolId: string;
  role: OfflineRole;
  includeFailed?: boolean;
  silent?: boolean;
}): Promise<ProcessSyncResult> {
  const empty: ProcessSyncResult = {
    synced: 0,
    failed: 0,
    skipped: 0,
    stoppedOffline: false,
  };

  if (typeof window === "undefined") return empty;
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { ...empty, stoppedOffline: true };
  }
  if (isSuperAdminContext(options.role)) return empty;
  if (activeSyncLock) return empty;

  const schoolId = String(options.schoolId ?? "").trim();
  if (!schoolId) return empty;

  const db = getLocalDb();
  if (!db) return empty;

  activeSyncLock = true;
  notifyListeners();

  const result: ProcessSyncResult = {
    synced: 0,
    failed: 0,
    skipped: 0,
    stoppedOffline: false,
  };

  try {
    const allRows = await db.syncQueue
      .where("school_id")
      .equals(schoolId)
      .toArray();

    const targets: OfflineSyncQueueItem[] = allRows
      .filter((item) => {
        if (item.status === "pending" || item.status === "syncing") return true;
        if (options.includeFailed && item.status === "failed") return true;
        return false;
      })
      .sort((a, b) => {
        const tDiff = String(a.createdAt).localeCompare(String(b.createdAt));
        if (tDiff !== 0) return tDiff;
        return (a.id ?? 0) - (b.id ?? 0);
      });

    for (const item of targets) {
      if (!item.id) continue;

      if (!isOfflineAllowedForRoleModule(options.role, item.module)) {
        result.skipped += 1;
        continue;
      }

      const rawPayload = item.payload as unknown as Partial<SyncQueuePayload>;
      if (
        !rawPayload?.endpoint ||
        rawPayload.endpoint.startsWith("/api/super-admin")
      ) {
        await db.syncQueue.update(item.id, {
          status: "failed",
          errorMessage: "Blocked invalid or online-only endpoint.",
          updatedAt: new Date().toISOString(),
        });
        result.failed += 1;
        continue;
      }

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        result.stoppedOffline = true;
        break;
      }

      await db.syncQueue.update(item.id, {
        status: "syncing",
        updatedAt: new Date().toISOString(),
      });
      notifyListeners();

      try {
        const res = await fetch(rawPayload.endpoint, {
          method: rawPayload.method || "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Client-Mutation-Id": item.clientUuid,
          },
          body: JSON.stringify({
            ...(rawPayload.body ?? {}),
            client_mutation_id: item.clientUuid,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string };

        if (!res.ok) {
          await db.syncQueue.update(item.id, {
            status: "failed",
            errorMessage: json.error || `Server rejected (HTTP ${res.status}).`,
            retryCount: (item.retryCount ?? 0) + 1,
            updatedAt: new Date().toISOString(),
          });
          result.failed += 1;
          continue;
        }

        await db.syncQueue.update(item.id, {
          status: "synced",
          errorMessage: null,
          updatedAt: new Date().toISOString(),
        });
        result.synced += 1;
      } catch (err) {
        if (isNetworkFailure(err)) {
          await db.syncQueue.update(item.id, {
            status: "pending",
            errorMessage: null,
            updatedAt: new Date().toISOString(),
          });
          result.stoppedOffline = true;
          break;
        }
        await db.syncQueue.update(item.id, {
          status: "failed",
          errorMessage:
            err instanceof Error ? err.message : "Unexpected sync error.",
          retryCount: (item.retryCount ?? 0) + 1,
          updatedAt: new Date().toISOString(),
        });
        result.failed += 1;
      }
    }

    if (result.synced > 0) {
      lastSyncedAt = new Date().toISOString();
      window.dispatchEvent(
        new CustomEvent("nz:sync-complete", { detail: { schoolId, ...result } })
      );
    }

    if (!options.silent) {
      if (result.synced > 0 && result.failed === 0) {
        emitSyncToast(
          `Synced ${result.synced} offline ${result.synced === 1 ? "item" : "items"} successfully.`,
          "success"
        );
      } else if (result.failed > 0) {
        emitSyncToast(
          `Synced ${result.synced}, failed ${result.failed}. Review failed items before retrying.`,
          "error"
        );
      } else if (result.stoppedOffline) {
        emitSyncToast(
          "Still offline. Pending items remain safely queued.",
          "warning"
        );
      }
    }
  } finally {
    activeSyncLock = false;
    notifyListeners();
  }

  return result;
}

/**
 * Registers browser `online` / `offline` listeners for automatic FIFO syncing.
 * Strictly no-ops for Super Admin routes/role.
 */
export function startAutoSyncListeners(options: {
  schoolId: string;
  role: OfflineRole;
}): () => void {
  if (typeof window === "undefined") return () => {};
  if (isSuperAdminContext(options.role)) return () => {};

  if (autoSyncCleanup) {
    autoSyncCleanup();
    autoSyncCleanup = null;
  }

  const handleOnline = () => {
    notifyListeners();
    void processSyncQueue({
      schoolId: options.schoolId,
      role: options.role,
      includeFailed: false,
      silent: false,
    });
  };

  const handleOffline = () => {
    notifyListeners();
  };

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);

  // Attempt an initial quiet drain on mount when already online.
  if (navigator.onLine) {
    void processSyncQueue({
      schoolId: options.schoolId,
      role: options.role,
      includeFailed: false,
      silent: true,
    });
  }

  const cleanup = () => {
    window.removeEventListener("online", handleOnline);
    window.removeEventListener("offline", handleOffline);
  };
  autoSyncCleanup = cleanup;
  return () => {
    cleanup();
    if (autoSyncCleanup === cleanup) autoSyncCleanup = null;
  };
}
