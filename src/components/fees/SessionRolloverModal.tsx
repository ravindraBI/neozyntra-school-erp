"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldAlert,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatINR } from "@/lib/fees/calc";
import type { AcademicSessionRecord } from "@/types/school";

interface PreviewFamilyRow {
  family_id: string;
  family_code: string;
  father_name: string;
  primary_phone: string;
  village: string | null;
  current_old_arrears: number;
  carry_forward_amount: number;
  new_old_arrears: number;
  students_count: number;
  student_names: string[];
  dues_rows_count: number;
}

interface PreviewUnlinkedRow {
  student_id: string;
  full_name: string;
  admission_no: string;
  pending_amount: number;
  dues_rows_count: number;
}

interface RolloverPreviewResponse {
  sourceSession: {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    fee_rollover_completed_at: string | null;
    rolled_over_by_name: string | null;
  };
  alreadyCompleted: boolean;
  roundingTolerance: number;
  autoWaiveThirdChild: boolean;
  summary: {
    totalFamiliesAffected: number;
    totalCarryForwardAmount: number;
    totalDuesRowsToClose: number;
    unlinkedStudentsCount: number;
    unlinkedAmount: number;
  };
  families: PreviewFamilyRow[];
  unlinkedStudents: PreviewUnlinkedRow[];
}

interface SessionRolloverModalProps {
  open: boolean;
  onClose: () => void;
  onCompleted: () => Promise<void> | void;
}

function formatIstDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function SessionRolloverModal({
  open,
  onClose,
  onCompleted,
}: SessionRolloverModalProps) {
  const { sessions, activeSessionId, updateSessions } = useSchoolContext();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [sourceSessionId, setSourceSessionId] = useState<string>("");
  const [preview, setPreview] = useState<RolloverPreviewResponse | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [isExecuting, setIsExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    sourceSessionName: string;
    completedAt: string;
    familiesAffected: number;
    totalCarryForwardAmount: number;
    duesClosed: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setConfirmText("");
    setError(null);
    setResult(null);
    const defaultId =
      activeSessionId && sessions.some((s) => s.id === activeSessionId)
        ? activeSessionId
        : sessions[0]?.id ?? "";
    setSourceSessionId(defaultId);
  }, [open, activeSessionId, sessions]);

  const loadPreview = useCallback(async (sessionId: string) => {
    if (!sessionId) {
      setPreview(null);
      return;
    }
    setIsLoadingPreview(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/school/fees/session-rollover?sourceSessionId=${encodeURIComponent(
          sessionId
        )}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as Partial<
        RolloverPreviewResponse & { error?: string }
      >;
      if (!res.ok || !json.summary) {
        setPreview(null);
        setError(json.error || "Failed to load rollover preview.");
        return;
      }
      setPreview(json as RolloverPreviewResponse);
    } catch (err) {
      setPreview(null);
      setError(
        err instanceof Error ? err.message : "Network error loading preview."
      );
    } finally {
      setIsLoadingPreview(false);
    }
  }, []);

  useEffect(() => {
    if (open && sourceSessionId) {
      void loadPreview(sourceSessionId);
    }
  }, [open, sourceSessionId, loadPreview]);

  async function handleExecute() {
    if (confirmText.trim() !== "ROLLOVER" || !preview || preview.alreadyCompleted) {
      return;
    }
    setIsExecuting(true);
    setError(null);
    try {
      const res = await fetch("/api/school/fees/session-rollover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceSessionId,
          confirm: true,
          confirmationText: confirmText.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        sourceSessionName?: string;
        completedAt?: string;
        familiesAffected?: number;
        totalCarryForwardAmount?: number;
        duesClosed?: number;
        sessions?: AcademicSessionRecord[];
        error?: string;
      };
      if (!res.ok || !json.success) {
        setError(json.error || "Failed to execute session fee rollover.");
        if (res.status === 409) {
          await loadPreview(sourceSessionId);
          setStep(1);
        }
        return;
      }

      if (json.sessions) {
        updateSessions(json.sessions);
      }
      setResult({
        sourceSessionName: json.sourceSessionName ?? preview.sourceSession.name,
        completedAt: json.completedAt ?? new Date().toISOString(),
        familiesAffected: json.familiesAffected ?? 0,
        totalCarryForwardAmount: json.totalCarryForwardAmount ?? 0,
        duesClosed: json.duesClosed ?? 0,
      });
      setStep(3);
      await onCompleted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error executing rollover."
      );
    } finally {
      setIsExecuting(false);
    }
  }

  if (!open) return null;

  const canProceed =
    Boolean(preview) &&
    !preview?.alreadyCompleted &&
    (preview?.summary.totalFamiliesAffected ?? 0) > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rollover-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between bg-[#0B1120] px-6 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="h-5 w-5 text-amber-400" />
            <div>
              <h2 id="rollover-modal-title" className="text-base font-bold">
                End-of-Year Fee Rollover Engine
              </h2>
              <p className="text-[11px] text-slate-300">
                Safely carry forward closing session unpaid balances into Old Arrears (strictly once per session)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Stepper */}
        <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-6 py-2.5 text-xs font-semibold">
          <span
            className={`inline-flex items-center gap-1.5 ${
              step === 1 ? "text-indigo-700" : "text-slate-500"
            }`}
          >
            <span
              className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${
                step === 1
                  ? "bg-indigo-600 text-white"
                  : "bg-emerald-100 text-emerald-700"
              }`}
            >
              {step > 1 ? <Check className="h-3 w-3 stroke-[2.5]" /> : "1"}
            </span>
            Select Closing Session &amp; Dry-Run Preview
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
          <span
            className={`inline-flex items-center gap-1.5 ${
              step === 2 ? "text-rose-700" : "text-slate-500"
            }`}
          >
            <span
              className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${
                step === 2
                  ? "bg-rose-600 text-white"
                  : step === 3
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-slate-200 text-slate-600"
              }`}
            >
              {step === 3 ? <Check className="h-3 w-3 stroke-[2.5]" /> : "2"}
            </span>
            Type &ldquo;ROLLOVER&rdquo; to Execute
          </span>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <label className="block flex-1 max-w-md text-xs font-semibold text-slate-700">
                  Closing Academic Session (Source)
                  <select
                    value={sourceSessionId}
                    onChange={(e) => setSourceSessionId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                  >
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {s.is_current ? " (Current)" : ""}
                        {s.fee_rollover_completed_at ? " (Rolled Over)" : ""}
                      </option>
                    ))}
                  </select>
                </label>

                {preview && (
                  <p className="text-[11px] text-slate-500">
                    Ignoring balances ≤{" "}
                    <strong className="font-mono text-slate-700">
                      {formatINR(preview.roundingTolerance)}
                    </strong>
                    {preview.autoWaiveThirdChild
                      ? " · 3rd-child waived tuition excluded"
                      : ""}
                  </p>
                )}
              </div>

              {isLoadingPreview ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-14 text-sm text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
                  Calculating dry-run carry-forward preview...
                </div>
              ) : preview ? (
                <>
                  {preview.alreadyCompleted && (
                    <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                      <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                      <div>
                        <p className="font-bold">
                          Already Rolled Over — Double Rollover Blocked
                        </p>
                        <p className="mt-0.5 text-amber-900">
                          Session <strong>{preview.sourceSession.name}</strong> was rolled over on{" "}
                          <strong className="tabular-nums">
                            {formatIstDateTime(
                              preview.sourceSession.fee_rollover_completed_at
                            )}{" "}
                            IST
                          </strong>
                          {preview.sourceSession.rolled_over_by_name
                            ? ` by ${preview.sourceSession.rolled_over_by_name}`
                            : ""}
                          . Re-running rollover is permanently locked to protect family balances.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Summary KPIs */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Total Families Affected
                      </p>
                      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                        {preview.summary.totalFamiliesAffected}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
                        Total Carry-Forward Amount
                      </p>
                      <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-800">
                        {formatINR(preview.summary.totalCarryForwardAmount)}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                        Closing Dues Rows
                      </p>
                      <p className="mt-1 text-2xl font-bold tabular-nums text-indigo-800">
                        {preview.summary.totalDuesRowsToClose}
                      </p>
                    </div>
                  </div>

                  {preview.summary.unlinkedStudentsCount > 0 && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <div>
                        <strong>
                          {preview.summary.unlinkedStudentsCount} student(s) with{" "}
                          {formatINR(preview.summary.unlinkedAmount)} pending are not linked to a family record.
                        </strong>{" "}
                        Their dues will remain untouched until linked to a family in Parents &amp; Families.
                      </div>
                    </div>
                  )}

                  {/* Preview Table */}
                  {preview.families.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">
                      {preview.alreadyCompleted
                        ? "No remaining unpaid dues above rounding tolerance."
                        : "Zero families have pending unpaid dues above the rounding tolerance for this session."}
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded-2xl border border-slate-200">
                      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs">
                        <span className="font-bold text-slate-800">
                          Preview Carry-Forward Balances (Top{" "}
                          {Math.min(50, preview.families.length)} of{" "}
                          {preview.families.length})
                        </span>
                        <span className="text-slate-500">
                          Dry-run only — nothing saved yet
                        </span>
                      </div>
                      <div className="max-h-72 overflow-auto">
                        <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
                          <thead className="sticky top-0 bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            <tr>
                              <th className="px-4 py-2.5">Family</th>
                              <th className="px-3 py-2.5">Students</th>
                              <th className="px-3 py-2.5 text-right">
                                Existing Old Arrears
                              </th>
                              <th className="px-3 py-2.5 text-right">
                                Carry-Forward (+)
                              </th>
                              <th className="px-4 py-2.5 text-right">
                                New Old Arrears
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {preview.families.slice(0, 50).map((f) => (
                              <tr key={f.family_id} className="hover:bg-slate-50/70">
                                <td className="px-4 py-2.5">
                                  <p className="font-bold text-slate-900">
                                    {f.father_name}
                                  </p>
                                  <p className="font-mono text-[10px] text-slate-500">
                                    {f.family_code} · {f.primary_phone}
                                    {f.village ? ` · ${f.village}` : ""}
                                  </p>
                                </td>
                                <td className="px-3 py-2.5 text-slate-600">
                                  {f.student_names.join(", ")}
                                  <span className="ml-1 text-[10px] text-slate-400">
                                    ({f.dues_rows_count} dues)
                                  </span>
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                                  {formatINR(f.current_old_arrears)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-rose-700">
                                  +{formatINR(f.carry_forward_amount)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                                  {formatINR(f.new_old_arrears)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}

          {step === 2 && preview && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-950">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <div className="space-y-1">
                  <p className="text-sm font-bold">
                    Final Safety Confirmation — Action Cannot Be Re-run
                  </p>
                  <p>
                    Clicking <strong>Execute Fee Rollover</strong> will permanently:
                  </p>
                  <ul className="list-disc space-y-0.5 pl-4">
                    <li>
                      Add{" "}
                      <strong className="font-mono">
                        {formatINR(preview.summary.totalCarryForwardAmount)}
                      </strong>{" "}
                      across{" "}
                      <strong>{preview.summary.totalFamiliesAffected} families</strong>{" "}
                      into <code>families.old_fees_arrears</code>.
                    </li>
                    <li>
                      Close{" "}
                      <strong>{preview.summary.totalDuesRowsToClose}</strong>{" "}
                      unpaid/partial dues rows in{" "}
                      <strong>{preview.sourceSession.name}</strong> with a full audit remark (all paid receipts stay intact).
                    </li>
                    <li>
                      Stamp <code>fee_rollover_completed_at</code> on{" "}
                      <strong>{preview.sourceSession.name}</strong> and log a{" "}
                      <code>SESSION_FEE_ROLLOVER</code> entry in Audit Logs.
                    </li>
                  </ul>
                </div>
              </div>

              <label className="block text-xs font-semibold text-slate-800">
                Type <span className="font-mono font-black text-rose-700">ROLLOVER</span> to unlock execution:
                <input
                  type="text"
                  autoFocus
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="Type ROLLOVER"
                  className="mt-1.5 w-full max-w-xs rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm font-bold tracking-widest uppercase focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
              </label>
            </div>
          )}

          {step === 3 && result && (
            <div className="flex flex-col items-center py-8 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h3 className="mt-3 text-lg font-bold text-slate-900">
                Session Fee Rollover Complete
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {result.sourceSessionName} · Locked at{" "}
                {formatIstDateTime(result.completedAt)} IST
              </p>
              <div className="mt-5 grid w-full max-w-md grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-slate-500">Families</p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                    {result.familiesAffected}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <p className="text-emerald-700">Carried Forward</p>
                  <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-emerald-800">
                    {formatINR(result.totalCarryForwardAmount)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-slate-500">Dues Closed</p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                    {result.duesClosed}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          {step === 1 && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canProceed || isLoadingPreview}
                onClick={() => {
                  setConfirmText("");
                  setError(null);
                  setStep(2);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span>Continue to Confirmation</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => setStep(1)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                ← Back to Preview
              </button>
              <button
                type="button"
                disabled={confirmText.trim() !== "ROLLOVER" || isExecuting}
                onClick={() => void handleExecute()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isExecuting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Execute Fee Rollover</span>
              </button>
            </>
          )}

          {step === 3 && (
            <div className="flex w-full justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-[#0B1120] px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
