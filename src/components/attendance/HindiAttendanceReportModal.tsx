"use client";

import { useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";

interface HindiAttendanceReportModalProps {
  open: boolean;
  onClose: () => void;
  classLabel: string;
  total: number;
  present: number;
  absent: number;
  halfDay: number;
  leave: number;
  late: number;
  reportText: string;
  isUnsaved?: boolean;
}

export function HindiAttendanceReportModal({
  open,
  onClose,
  classLabel,
  total,
  present,
  absent,
  halfDay,
  leave,
  late,
  reportText,
  isUnsaved = false,
}: HindiAttendanceReportModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const weighted = present + late + 0.5 * halfDay;
  const pct = total > 0 ? ((weighted / total) * 100).toFixed(1) : "0.0";

  function handleShareWhatsApp() {
    const url = `https://wa.me/?text=${encodeURIComponent(reportText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function handleCopy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reportText);
      } else {
        const ta = document.createElement("textarea");
        ta.value = reportText;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hindi Daily Attendance Report"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111827]"
      >
        <div
          className={`flex items-center justify-between border-b border-slate-100 px-5 py-4 text-white ${
            isUnsaved
              ? "bg-gradient-to-r from-amber-500 to-orange-500"
              : "bg-gradient-to-r from-emerald-600 to-teal-600"
          }`}
        >
          <div>
            <p className="text-sm font-extrabold tracking-tight">
              {isUnsaved
                ? "Attendance Preview (Unsaved) — दैनिक उपस्थिति रिपोर्ट"
                : "Attendance Saved — दैनिक उपस्थिति रिपोर्ट"}
            </p>
            <p
              className={`text-[11px] font-medium ${
                isUnsaved ? "text-amber-50" : "text-emerald-100"
              }`}
            >
              {classLabel} ·{" "}
              {isUnsaved
                ? "Preview only — save attendance to persist records"
                : "Ready to share on class WhatsApp group"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Summary Strip */}
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-slate-50 px-2 py-2.5 dark:bg-slate-800/70">
              <p className="text-[10px] font-bold uppercase text-slate-500">
                Total
              </p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                {total}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50 px-2 py-2.5 dark:bg-emerald-950/40">
              <p className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                Present
              </p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                {present}
              </p>
            </div>
            <div className="rounded-xl bg-rose-50 px-2 py-2.5 dark:bg-rose-950/40">
              <p className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300">
                Absent
              </p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-rose-700 dark:text-rose-300">
                {absent}
              </p>
            </div>
            <div className="rounded-xl bg-indigo-50 px-2 py-2.5 dark:bg-indigo-950/40">
              <p className="text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-300">
                Att %
              </p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-indigo-700 dark:text-indigo-300">
                {pct}%
              </p>
            </div>
          </div>

          {(halfDay > 0 || leave > 0 || late > 0) && (
            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {late > 0 && (
                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                  Late: {late}
                </span>
              )}
              {halfDay > 0 && (
                <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300">
                  Half-Day: {halfDay}
                </span>
              )}
              {leave > 0 && (
                <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300">
                  Leave: {leave}
                </span>
              )}
            </div>
          )}

          {/* Formatted Hindi Preview */}
          <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-2xl border border-slate-200 bg-slate-50 p-3.5 font-sans text-xs leading-relaxed text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
            {reportText}
          </pre>

          {/* 1-tap Share & Copy */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#16A34A] px-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#15803D] active:scale-[0.98]"
            >
              <WhatsAppIcon className="h-4 w-4" />
              <span>Share on WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className={`inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold text-white shadow-sm transition active:scale-[0.98] ${
                copied
                  ? "bg-emerald-600"
                  : "bg-[#0F172A] hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 shrink-0" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 shrink-0" />
                  <span>Copy Report</span>
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Done / Close
          </button>
        </div>
      </div>
    </div>
  );
}
