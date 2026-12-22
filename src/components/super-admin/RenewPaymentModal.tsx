"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, IndianRupee, Loader2, X } from "lucide-react";
import {
  DEFAULT_PLAN_CATALOG,
  PAYMENT_MODES,
  type PlanCatalogItem,
} from "@/types/platform";
import type { SchoolDirectoryItem } from "@/types/super-admin";
import { addDaysIso, formatShortDate } from "./helpers";

interface RenewPaymentModalProps {
  open: boolean;
  schools: SchoolDirectoryItem[];
  preselectedSchool: SchoolDirectoryItem | null;
  planCatalog: PlanCatalogItem[];
  today: string;
  onClose: () => void;
  onSaved: (message: string, auditWarning?: string) => Promise<void> | void;
}

const MODE_LABELS: Record<string, string> = {
  upi: "UPI / QR",
  bank_transfer: "Bank Transfer / NEFT / IMPS",
  cash: "Cash",
  cheque: "Cheque",
  card: "Card",
  online: "Online Gateway",
  other: "Other",
};

export function RenewPaymentModal({
  open,
  schools,
  preselectedSchool,
  planCatalog,
  today,
  onClose,
  onSaved,
}: RenewPaymentModalProps) {
  const catalog = planCatalog.length > 0 ? planCatalog : DEFAULT_PLAN_CATALOG;
  const [schoolId, setSchoolId] = useState("");
  const [planName, setPlanName] = useState("starter");
  const [amount, setAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState("upi");
  const [referenceNo, setReferenceNo] = useState("");
  const [validFrom, setValidFrom] = useState(today);
  const [validUntil, setValidUntil] = useState(() => addDaysIso(today, 365));
  const [maxStudents, setMaxStudents] = useState("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const target = preselectedSchool ?? schools[0] ?? null;
    setSchoolId(target?.id ?? "");
    const initialPlanKey = target?.plan_type || "starter";
    const matched =
      catalog.find((c) => c.key === initialPlanKey) ??
      catalog.find((c) => c.key === "starter") ??
      catalog[0];
    setPlanName(matched.key);
    setAmount(matched.price_yearly > 0 ? String(matched.price_yearly) : "");
    setMaxStudents(
      String(target?.max_students || matched.max_students || 500)
    );
    const baseDate =
      target?.valid_until && target.valid_until >= today
        ? target.valid_until
        : today;
    setValidFrom(today);
    setValidUntil(addDaysIso(baseDate, 365));
    setPaymentMode("upi");
    setReferenceNo("");
    setNotes("");
    setError(null);
  }, [open, preselectedSchool, schools, catalog, today]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, isSubmitting, onClose]);

  if (!open) return null;

  const selectedSchool = schools.find((s) => s.id === schoolId) ?? null;

  function applyDuration(days: number) {
    const base =
      selectedSchool?.valid_until && selectedSchool.valid_until >= today
        ? selectedSchool.valid_until
        : today;
    setValidUntil(addDaysIso(base, days));
    // Auto-scale amount proportionally from selected catalog plan when possible
    const matched = catalog.find((c) => c.key === planName);
    if (matched && matched.price_yearly > 0) {
      if (days === 30) {
        setAmount(String(Math.round(matched.price_yearly / 12)));
      } else if (days === 180) {
        setAmount(String(Math.round(matched.price_yearly / 2)));
      } else if (days === 365) {
        setAmount(String(matched.price_yearly));
      }
    }
  }

  function handlePlanSelect(nextKey: string) {
    setPlanName(nextKey);
    const matched = catalog.find((c) => c.key === nextKey);
    if (matched) {
      setAmount(matched.price_yearly > 0 ? String(matched.price_yearly) : "0");
      setMaxStudents(String(matched.max_students));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!schoolId) {
      setError("Please select a school.");
      return;
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt < 0) {
      setError("Enter a valid non-negative payment amount.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/super-admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          school_id: schoolId,
          plan_name: planName,
          amount: amt,
          payment_mode: paymentMode,
          reference_no: referenceNo.trim() || null,
          valid_from: validFrom,
          valid_until: validUntil,
          max_students: maxStudents.trim() ? Number(maxStudents) : undefined,
          notes: notes.trim() || null,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        auditWarning?: string;
      };
      if (!res.ok) {
        setError(payload.error || `Failed to record renewal (HTTP ${res.status}).`);
        return;
      }
      await onSaved(
        `Renewed ${selectedSchool?.name ?? "school"} until ${formatShortDate(validUntil)} (₹${amt.toLocaleString("en-IN")}).`,
        payload.auditWarning
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error while saving payment."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="renew-payment-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-[#0F172A] to-[#1E1B4B] px-6 py-4 text-white dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
              <IndianRupee className="h-4 w-4 text-emerald-300" />
            </span>
            <div>
              <h2
                id="renew-payment-title"
                className="text-base font-bold tracking-tight text-white"
              >
                Renew &amp; Record Payment
              </h2>
              <p className="text-xs text-indigo-200">
                Updates subscription validity &amp; sets status Active automatically.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          id="renew-payment-form"
          onSubmit={handleSubmit}
          className="space-y-4 overflow-y-auto px-6 py-5"
        >
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{error}</p>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              School Tenant <span className="text-rose-500">*</span>
            </label>
            <select
              value={schoolId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSchoolId(nextId);
                const sch = schools.find((s) => s.id === nextId);
                if (sch) {
                  setMaxStudents(String(sch.max_students));
                  const base = sch.valid_until >= today ? sch.valid_until : today;
                  setValidUntil(addDaysIso(base, 365));
                }
              }}
              disabled={isSubmitting || Boolean(preselectedSchool)}
              required
              className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-xs focus:border-[#3B5BFD] focus:outline-none focus:ring-2 focus:ring-[#3B5BFD]/20 disabled:opacity-70"
            >
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.school_code})
                </option>
              ))}
            </select>
          </div>

          {selectedSchool && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-2.5 text-xs dark:border-indigo-900/50 dark:bg-indigo-950/30">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Current Expiry:{" "}
                <strong className="tabular-nums text-slate-900 dark:text-white">
                  {formatShortDate(selectedSchool.valid_until)}
                </strong>
              </span>
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Active:{" "}
                <strong className="tabular-nums text-indigo-700 dark:text-indigo-300">
                  {selectedSchool.student_count} / {selectedSchool.max_students}
                </strong>{" "}
                students
              </span>
            </div>
          )}

          {/* Quick Duration Buttons */}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Quick Renewal Duration
            </p>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: "+1 Month", days: 30 },
                { label: "+6 Months", days: 180 },
                { label: "+1 Year", days: 365 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => applyDuration(opt.days)}
                  disabled={isSubmitting}
                  className="rounded-xl border border-indigo-200 bg-indigo-50 py-2 text-xs font-bold text-[#3B5BFD] transition hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Plan Tier <span className="text-rose-500">*</span>
              </label>
              <select
                value={planName}
                onChange={(e) => handlePlanSelect(e.target.value)}
                disabled={isSubmitting}
                className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#3B5BFD] focus:outline-none focus:ring-2 focus:ring-[#3B5BFD]/20"
              >
                {catalog.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name} (₹{p.price_yearly.toLocaleString("en-IN")}/yr)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Amount Received (₹) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min={0}
                step="1"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={isSubmitting}
                placeholder="12000"
                className="block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-[#3B5BFD] focus:outline-none focus:ring-2 focus:ring-[#3B5BFD]/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Valid From <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                disabled={isSubmitting}
                className="block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-[#3B5BFD] focus:outline-none focus:ring-2 focus:ring-[#3B5BFD]/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                New Valid Until <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                disabled={isSubmitting}
                className="block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-[#3B5BFD] focus:outline-none focus:ring-2 focus:ring-[#3B5BFD]/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Payment Mode <span className="text-rose-500">*</span>
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
                disabled={isSubmitting}
                className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#3B5BFD] focus:outline-none focus:ring-2 focus:ring-[#3B5BFD]/20"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {MODE_LABELS[m] ?? m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Max Students Limit
              </label>
              <input
                type="number"
                min={1}
                max={100000}
                value={maxStudents}
                onChange={(e) => setMaxStudents(e.target.value)}
                disabled={isSubmitting}
                placeholder="Leave unchanged"
                className="block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-[#3B5BFD] focus:outline-none focus:ring-2 focus:ring-[#3B5BFD]/20"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              UTR / Transaction Ref No.
            </label>
            <input
              type="text"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              disabled={isSubmitting}
              placeholder="e.g., 435612987654"
              className="block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#3B5BFD] focus:outline-none focus:ring-2 focus:ring-[#3B5BFD]/20"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Internal Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isSubmitting}
              placeholder="Annual renewal invoice note, discount applied, etc."
              className="block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#3B5BFD] focus:outline-none focus:ring-2 focus:ring-[#3B5BFD]/20"
            />
          </div>
        </form>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-[#0F172A]">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="renew-payment-form"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#3B5BFD] to-[#4F46E5] px-5 py-2 text-xs font-bold text-white shadow-md shadow-indigo-500/25 transition hover:opacity-95 disabled:opacity-70"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Saving Renewal...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>Record Payment &amp; Renew</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
