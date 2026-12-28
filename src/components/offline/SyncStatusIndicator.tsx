"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AlertCircle, CheckCircle2, Info, RefreshCw, X } from "lucide-react";
import {
  getSyncSnapshot,
  processSyncQueue,
  startAutoSyncListeners,
  subscribeSyncEngine,
  type SyncSnapshot,
  type SyncToastEvent,
} from "@/lib/syncEngine";
import type { OfflineRole } from "@/lib/offline/localDb";

interface SyncStatusIndicatorProps {
  schoolId: string;
  role: OfflineRole;
  compact?: boolean;
}

export function SyncStatusIndicator({
  schoolId,
  role,
  compact = false,
}: SyncStatusIndicatorProps) {
  const pathname = usePathname();
  const isDisabled =
    !schoolId ||
    role === "super_admin" ||
    pathname.startsWith("/super-admin");

  const [snapshot, setSnapshot] = useState<SyncSnapshot>({
    online: true,
    isSyncing: false,
    pendingCount: 0,
    failedCount: 0,
    lastSyncedAt: null,
  });
  const [toast, setToast] = useState<SyncToastEvent | null>(null);

  const refresh = useCallback(async () => {
    if (isDisabled) return;
    const next = await getSyncSnapshot(schoolId);
    setSnapshot(next);
  }, [schoolId, isDisabled]);

  useEffect(() => {
    if (isDisabled) return;
    void refresh();
    const unsubscribe = subscribeSyncEngine(() => {
      void refresh();
    });
    const stopListeners = startAutoSyncListeners({ schoolId, role });

    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<SyncToastEvent>).detail;
      if (!detail?.message) return;
      setToast(detail);
    };
    window.addEventListener("nz:toast", onToast);

    return () => {
      unsubscribe();
      stopListeners();
      window.removeEventListener("nz:toast", onToast);
    };
  }, [isDisabled, schoolId, role, refresh]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (isDisabled) return null;

  const totalUnsynced = snapshot.pendingCount + snapshot.failedCount;
  const dotClass = !snapshot.online
    ? "bg-rose-500"
    : snapshot.failedCount > 0
      ? "bg-rose-500"
      : snapshot.pendingCount > 0
        ? "bg-amber-500"
        : "bg-emerald-500";

  const statusText = !snapshot.online ? "Offline" : "Online";

  async function handleSyncNow() {
    await processSyncQueue({
      schoolId,
      role,
      includeFailed: true,
      silent: false,
    });
  }

  return (
    <>
      <div
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-semibold transition ${
          !snapshot.online
            ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300"
            : snapshot.failedCount > 0
              ? "border-rose-200 bg-rose-50/80 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              : snapshot.pendingCount > 0
                ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
                : "border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
        }`}
        title={
          !snapshot.online
            ? "Offline — changes will queue locally and sync automatically"
            : totalUnsynced > 0
              ? `${snapshot.pendingCount} pending, ${snapshot.failedCount} failed`
              : "Online & synced"
        }
      >
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${dotClass} ${
            !snapshot.online || snapshot.isSyncing ? "animate-pulse" : ""
          }`}
        />
        {!compact && <span className="hidden sm:inline">{statusText}</span>}

        {totalUnsynced > 0 && (
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
              snapshot.failedCount > 0
                ? "bg-rose-600 text-white"
                : "bg-amber-500 text-white"
            }`}
          >
            {snapshot.failedCount > 0 && snapshot.pendingCount === 0
              ? `${snapshot.failedCount} Failed`
              : `${totalUnsynced} Pending`}
          </span>
        )}

        {snapshot.online && totalUnsynced > 0 && (
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={snapshot.isSyncing}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white transition hover:bg-slate-700 disabled:opacity-60 dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            <RefreshCw
              className={`h-2.5 w-2.5 ${snapshot.isSyncing ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">
              {snapshot.isSyncing ? "Syncing..." : "Sync Now"}
            </span>
          </button>
        )}
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-24 right-4 z-50 flex max-w-xs items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-xl md:bottom-5 ${
            toast.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
              : toast.tone === "warning"
                ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
                : toast.tone === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200"
                  : "border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          }`}
        >
          {toast.tone === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : toast.tone === "error" || toast.tone === "warning" ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : (
            <Info className="h-4 w-4 shrink-0" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 opacity-60 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
