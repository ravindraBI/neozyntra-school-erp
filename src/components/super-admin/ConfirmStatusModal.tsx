"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Loader2,
  Power,
  ShieldAlert,
  X,
} from "lucide-react";
import type { SchoolDirectoryItem } from "@/types/super-admin";
import { formatShortDate } from "./helpers";

interface ConfirmStatusModalProps {
  school: SchoolDirectoryItem | null;
  targetStatus: "suspended" | "active" | null;
  today: string;
  onClose: () => void;
  onEditInstead: (school: SchoolDirectoryItem) => void;
  onConfirmed: (message: string, auditWarning?: string) => Promise<void> | void;
}

export function ConfirmStatusModal({
  school,
  targetStatus,
  today,
  onClose,
  onEditInstead,
  onConfirmed,
}: ConfirmStatusModalProps) {
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [school, targetStatus]);

  useEffect(() => {
    if (!school || !targetStatus) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isUpdating) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [school, targetStatus, isUpdating, onClose]);

  if (!school || !targetStatus) return null;

  const isSuspending = targetStatus === "suspended";
  const isValidityExpired = !isSuspending && school.valid_until < today;

  async function handleConfirm() {
    if (!school || !targetStatus) return;
    setError(null);
    setIsUpdating(true);

    try {
      const response = await fetch(`/api/super-admin/schools/${school.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription_status: targetStatus }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        auditWarning?: string;
      };

      if (!response.ok) {
        setError(
          payload.error ||
            `Failed to update status (HTTP ${response.status}).`
        );
        return;
      }

      await onConfirmed(
        isSuspending
          ? `${school.name} (${school.school_code}) has been suspended.`
          : `${school.name} (${school.school_code}) has been activated.`,
        payload.auditWarning
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error while updating subscription status."
      );
    } finally {
      setIsUpdating(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-status-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${
                isSuspending
                  ? "bg-rose-50 text-rose-600 ring-rose-200"
                  : "bg-emerald-50 text-emerald-600 ring-emerald-200"
              }`}
            >
              {isSuspending ? (
                <ShieldAlert className="h-5 w-5" />
              ) : (
                <Power className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2
                id="confirm-status-title"
                className="text-base font-semibold text-slate-900"
              >
                {isSuspending ? "Suspend School Access?" : "Activate School Access?"}
              </h2>
              <p className="text-xs text-slate-500">
                {school.name} ({school.school_code})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isUpdating}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5 text-sm text-slate-600">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <p>{error}</p>
            </div>
          )}

          {isSuspending ? (
            <p className="leading-relaxed">
              This is the billing kill switch. All users belonging to{" "}
              <strong className="text-slate-900">{school.name}</strong> will be
              immediately routed to{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs text-slate-800">
                /subscription-locked
              </code>{" "}
              until reactivated.
            </p>
          ) : (
            <p className="leading-relaxed">
              Setting status to{" "}
              <strong className="text-emerald-700">Active</strong> restores ERP
              access for{" "}
              <strong className="text-slate-900">{school.name}</strong> (valid
              until{" "}
              <strong className="text-slate-900">
                {formatShortDate(school.valid_until)}
              </strong>
              ).
            </p>
          )}

          {isValidityExpired && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div className="space-y-1.5">
                <p>
                  Note: This school&apos;s{" "}
                  <strong>Valid Until</strong> date (
                  {formatShortDate(school.valid_until)}) is in the past. Users
                  will remain locked until you extend validity.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditInstead(school);
                  }}
                  className="font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700"
                >
                  Extend validity date instead
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isUpdating}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isUpdating}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-xs transition disabled:opacity-70 ${
              isSuspending
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            {isUpdating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Updating...</span>
              </>
            ) : (
              <span>{isSuspending ? "Confirm Suspend" : "Confirm Activate"}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
