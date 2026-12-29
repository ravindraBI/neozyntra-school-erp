"use client";

import { AlertCircle, RefreshCw } from "lucide-react";

export function SkeletonBar({ className = "h-4 w-20" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block animate-pulse rounded bg-slate-200/80 dark:bg-slate-800 ${className}`}
    />
  );
}

export function TableSkeletonRows({
  rows = 6,
  cols = 5,
}: {
  rows?: number;
  cols?: number;
}) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <tr key={rIdx} aria-hidden="true">
          {Array.from({ length: cols }).map((__, cIdx) => (
            <td key={cIdx} className="px-4 py-3.5">
              {cIdx === 0 ? (
                <div className="space-y-1.5">
                  <div className="h-3.5 w-28 animate-pulse rounded bg-slate-200/80 dark:bg-slate-800" />
                  <div className="h-2.5 w-16 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                </div>
              ) : cIdx === cols - 1 ? (
                <div className="ml-auto h-7 w-16 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70" />
              ) : (
                <div className="h-3.5 w-24 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function InlineErrorState({
  message,
  onRetry,
  retrying = false,
  compact = false,
}: {
  message: string;
  onRetry: () => void;
  retrying?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      role="alert"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 ${
        compact ? "px-3.5 py-2.5 text-xs" : "px-4 py-3 text-sm"
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
        <span className="truncate font-medium">{message}</span>
      </div>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-200"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${retrying ? "animate-spin" : ""}`} />
        Retry
      </button>
    </div>
  );
}
