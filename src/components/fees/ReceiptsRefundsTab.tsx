"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Download,
  Loader2,
  Printer,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { TableSkeletonRows } from "@/components/ui/AsyncStates";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatINR, roundCurrency } from "@/lib/fees/calc";
import {
  formatPaymentMode,
  PAYMENT_MODE_OPTIONS,
} from "@/lib/fees/format";
import {
  SINGLE_PAYMENT_MODES,
  type ReceiptListItem,
  type ReceiptsListResponse,
  type SinglePaymentMode,
} from "@/types/fees";

interface ReceiptsRefundsTabProps {
  onDataChanged: () => void;
}

function getTodayIst(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function ReceiptsRefundsTab({ onDataChanged }: ReceiptsRefundsTabProps) {
  const { activeSessionId, profile } = useSchoolContext();
  const isSchoolAdmin = profile.role === "school_admin";

  const [search, setSearch] = useState("");
  const [mode, setMode] = useState("all");
  const [status, setStatus] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Refund modal
  const [refundTarget, setRefundTarget] = useState<ReceiptListItem | null>(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundMode, setRefundMode] = useState<SinglePaymentMode>("cash");
  const [refundRef, setRefundRef] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [isRefunding, setIsRefunding] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);

  // Cancel modal
  const [cancelTarget, setCancelTarget] = useState<ReceiptListItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const receiptsUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (activeSessionId) params.set("sessionId", activeSessionId);
    if (search.trim()) params.set("search", search.trim());
    if (mode !== "all") params.set("paymentMode", mode);
    if (status !== "all") params.set("status", status);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    return `/api/school/fees/receipts?${params.toString()}`;
  }, [activeSessionId, search, mode, status, dateFrom, dateTo]);

  const { data, error: swrError, isLoading, mutate } =
    useSWR<ReceiptsListResponse>(receiptsUrl, { keepPreviousData: true });

  const receipts = data?.receipts ?? [];
  const summary = data?.summary;

  async function handleConfirmRefund(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!refundTarget) return;
    setRefundError(null);
    const maxRef = Math.max(
      0,
      roundCurrency(
        refundTarget.total_amount - Number(refundTarget.refunded_amount ?? 0)
      )
    );
    const amt = roundCurrency(Number(refundAmount));
    if (!Number.isFinite(amt) || amt <= 0) {
      setRefundError("Enter a valid refund amount greater than ₹0.");
      return;
    }
    if (amt > maxRef + 0.005) {
      setRefundError(
        `Refund cannot exceed remaining refundable amount (${formatINR(maxRef)}).`
      );
      return;
    }
    if (refundReason.trim().length < 3) {
      setRefundError("Refund reason must be at least 3 characters.");
      return;
    }

    setIsRefunding(true);
    try {
      const res = await fetch("/api/school/fees/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transaction_id: refundTarget.id,
          refund_amount: amt,
          refund_mode: refundMode,
          reference_no: refundRef.trim() || null,
          reason: refundReason.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        status?: string;
      };
      if (!res.ok) {
        setRefundError(json.error || "Failed to process refund.");
        return;
      }
      setNotice(
        `Refund of ${formatINR(amt)} issued for receipt ${refundTarget.receipt_no}.`
      );
      setRefundTarget(null);
      await mutate();
      onDataChanged();
    } finally {
      setIsRefunding(false);
    }
  }

  async function handleConfirmCancel(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!cancelTarget) return;
    setCancelError(null);
    if (cancelReason.trim().length < 3) {
      setCancelError("Please enter a cancellation reason (min 3 characters).");
      return;
    }
    setIsCancelling(true);
    try {
      const res = await fetch(`/api/school/fees/${cancelTarget.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setCancelError(json.error || "Failed to cancel receipt.");
        return;
      }
      setNotice(`Receipt ${cancelTarget.receipt_no} has been cancelled.`);
      setCancelTarget(null);
      setCancelReason("");
      await mutate();
      onDataChanged();
    } finally {
      setIsCancelling(false);
    }
  }

  async function exportReceiptsXlsx() {
    const XLSX = await import("xlsx");
    const rows = receipts.map((r) => ({
      receipt_no: r.receipt_no,
      physical_slip_no: r.physical_slip_no ?? "",
      payment_date: r.payment_date,
      family_code: r.family_code ?? "",
      party_name: r.father_name || r.student_name,
      student_name: r.student_name,
      admission_no: r.admission_no,
      class: r.class_label,
      payment_mode: formatPaymentMode(r.payment_mode),
      cash_amount: r.cash_amount ?? 0,
      online_amount: r.online_amount ?? 0,
      late_fee: r.late_fee ?? 0,
      gst_amount: r.gst_amount ?? 0,
      old_arrears_paid: r.old_arrears_paid ?? 0,
      current_fee_paid: r.current_fee_paid ?? 0,
      total_amount: r.total_amount,
      refunded_amount: r.refunded_amount ?? 0,
      reference_no: r.reference_no ?? "",
      installment_label: r.installment_label ?? "",
      status: r.status,
      cancelled_reason: r.cancelled_reason ?? "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Receipts & Refunds");
    XLSX.writeFile(wb, `receipts-register-${getTodayIst()}.xlsx`);
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="erp-card rounded-2xl p-4 border-emerald-200/70">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
            Net Collected
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-900">
            {formatINR(summary?.totalCollected ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Gross: {formatINR(summary?.grossCollected ?? 0)}
          </p>
        </div>
        <div className="erp-card rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Cash Total
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
            {formatINR(summary?.cashTotal ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Incl. cash leg of splits
          </p>
        </div>
        <div className="erp-card rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
            Online / UPI Total
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-indigo-800">
            {formatINR(
              summary?.onlineTotal ??
                (summary?.upiTotal ?? 0) + (summary?.bankOtherTotal ?? 0)
            )}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {summary?.splitCount ?? 0} split receipt(s)
          </p>
        </div>
        <div className="erp-card rounded-2xl p-4 border-rose-200/70">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
            Refunds &amp; Cancelled
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-800">
            {formatINR(summary?.refundedTotal ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {summary?.cancelledCount ?? 0} cancelled receipt(s)
          </p>
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {(actionError || swrError) && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            {actionError || swrError?.message}
          </span>
          <button type="button" onClick={() => setActionError(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <section className="erp-card overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Receipt no, slip no, family, student..."
                className="w-60 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:bg-white"
              />
            </div>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="From date"
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="To date"
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            />
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Modes</option>
              {PAYMENT_MODE_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="partially_refunded">Partially Refunded</option>
              <option value="refunded">Refunded</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => void exportReceiptsXlsx()}
            disabled={receipts.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export (.xlsx)
          </button>
        </div>

        <div className="sidebar-scroll max-h-[65vh] overflow-auto">
          <table className="min-w-full divide-y divide-[var(--border)] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-[0.05em] text-[#52525B] shadow-[0_1px_0_var(--border)] dark:bg-[#171717] dark:text-[#A1A1AA]">
              <tr className="lg:divide-x lg:divide-[var(--border)]/60">
                <th className="px-4 py-3">Receipt &amp; Slip</th>
                <th className="px-3 py-3">Date</th>
                <th className="px-3 py-3">Student / Family</th>
                <th className="px-3 py-3">Mode &amp; Split</th>
                <th className="px-3 py-3">FIFO Breakdown</th>
                <th className="px-3 py-3 text-right">Amount</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
              {isLoading && !data ? (
                <TableSkeletonRows rows={8} cols={8} />
              ) : receipts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    No receipts match the selected criteria.
                  </td>
                </tr>
              ) : (
                receipts.map((r) => {
                  const isCancelled = r.status === "cancelled";
                  const refundedAmt = Number(r.refunded_amount ?? 0);
                  const maxRefundable = Math.max(
                    0,
                    roundCurrency(r.total_amount - refundedAmt)
                  );
                  const canRefund =
                    isSchoolAdmin &&
                    !isCancelled &&
                    r.status !== "refunded" &&
                    maxRefundable > 0;
                  const canCancel =
                    isSchoolAdmin && !isCancelled && refundedAmt <= 0;

                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3">
                        <p className="font-mono font-bold text-slate-900">
                          {r.receipt_no}
                        </p>
                        {r.physical_slip_no && (
                          <span className="mt-0.5 inline-flex rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700 ring-1 ring-inset ring-indigo-200">
                            Slip: {r.physical_slip_no}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                        {formatShortDate(r.payment_date)}
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">
                          {r.father_name || r.student_name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {r.student_name} ({r.class_label})
                          {r.family_code ? ` · ${r.family_code}` : ""}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        {r.payment_mode === "split" ? (
                          <div className="flex flex-wrap gap-1">
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                              Cash {formatINR(r.cash_amount ?? 0)}
                            </span>
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">
                              Online {formatINR(r.online_amount ?? 0)}
                            </span>
                          </div>
                        ) : (
                          <span className="font-medium text-slate-800">
                            {formatPaymentMode(r.payment_mode)}
                          </span>
                        )}
                        {r.reference_no && (
                          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                            {r.reference_no}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-[11px] text-slate-600">
                        {(r.old_arrears_paid ?? 0) > 0 && (
                          <span className="block font-mono text-amber-800">
                            Old: {formatINR(r.old_arrears_paid)}
                          </span>
                        )}
                        {(r.current_fee_paid ?? 0) > 0 && (
                          <span className="block font-mono text-slate-700">
                            Curr: {formatINR(r.current_fee_paid)}
                          </span>
                        )}
                        {((r.late_fee ?? 0) > 0 || (r.gst_amount ?? 0) > 0) && (
                          <span className="block font-mono text-[10px] text-slate-400">
                            +L:{formatINR(r.late_fee)} G:{formatINR(r.gst_amount)}
                          </span>
                        )}
                        {r.installment_label && (
                          <span className="inline-flex rounded bg-slate-100 px-1 text-[10px] text-slate-600">
                            {r.installment_label}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono tabular-nums">
                        <p className="text-sm font-bold text-slate-900">
                          {formatINR(r.total_amount)}
                        </p>
                        {refundedAmt > 0 && (
                          <p className="text-[10px] font-semibold text-rose-600">
                            Refunded: -{formatINR(refundedAmt)}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                            isCancelled
                              ? "border-rose-200 bg-rose-50 text-rose-700"
                              : r.status === "refunded"
                                ? "border-purple-200 bg-purple-50 text-purple-700"
                                : r.status === "partially_refunded"
                                  ? "border-amber-200 bg-amber-50 text-amber-800"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {r.status.replace("_", " ")}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/dashboard/fees/receipt/${r.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Printer className="h-3 w-3" />
                            <span>QR Slip</span>
                          </Link>

                          {canRefund && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefundTarget(r);
                                setRefundAmount(String(maxRefundable));
                                setRefundMode("cash");
                                setRefundRef("");
                                setRefundReason("");
                                setRefundError(null);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Refund</span>
                            </button>
                          )}

                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelTarget(r);
                                setCancelReason("");
                                setCancelError(null);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <Ban className="h-3 w-3" />
                              <span>Cancel</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Issue Refund Modal (school_admin only) */}
      {refundTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-amber-700 px-6 py-4 text-white">
              <div>
                <h3 className="text-base font-bold">Issue Partial / Full Refund</h3>
                <p className="text-xs text-amber-100">
                  Receipt {refundTarget.receipt_no} · Max refundable:{" "}
                  {formatINR(
                    Math.max(
                      0,
                      refundTarget.total_amount -
                        Number(refundTarget.refunded_amount ?? 0)
                    )
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="rounded-lg p-1 text-amber-100 hover:bg-amber-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmRefund} className="space-y-4 p-6">
              {refundError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {refundError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Refund Amount (₹) *
                  <input
                    type="number"
                    required
                    min={0.01}
                    max={Math.max(
                      0,
                      roundCurrency(
                        refundTarget.total_amount -
                          Number(refundTarget.refunded_amount ?? 0)
                      )
                    )}
                    step="0.01"
                    value={refundAmount}
                    onChange={(e) => setRefundAmount(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-bold"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Refund Mode *
                  <select
                    value={refundMode}
                    onChange={(e) =>
                      setRefundMode(e.target.value as SinglePaymentMode)
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal"
                  >
                    {SINGLE_PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {formatPaymentMode(m)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block text-xs font-semibold text-slate-700">
                Reference / UTR / Cheque No
                <input
                  value={refundRef}
                  onChange={(e) => setRefundRef(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Refund Reason *
                <textarea
                  required
                  minLength={3}
                  rows={2}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="TC issued / excess fee adjustment / concession applied"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal"
                />
              </label>
              <p className="text-[11px] text-slate-500">
                Linked student dues and family old arrears will be reversed cleanly
                and logged as{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]">
                  FEE_REFUNDED
                </code>
                .
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRefundTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isRefunding}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  {isRefunding && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirm Refund
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Receipt Modal (school_admin only) */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-rose-700 px-6 py-4 text-white">
              <h3 className="text-base font-bold">
                Cancel Receipt {cancelTarget.receipt_no}?
              </h3>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="rounded-lg p-1 text-rose-100 hover:bg-rose-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmCancel} className="space-y-4 p-6">
              <p className="text-xs text-slate-600 leading-relaxed">
                Cancelling{" "}
                <strong className="text-slate-900">
                  {formatINR(cancelTarget.total_amount)}
                </strong>{" "}
                for{" "}
                <strong className="text-slate-900">
                  {cancelTarget.father_name || cancelTarget.student_name}
                </strong>{" "}
                will automatically restore linked dues and any old arrears cleared.
              </p>
              {cancelError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {cancelError}
                </div>
              )}
              <label className="block text-xs font-semibold text-slate-700">
                Cancellation Reason (required) *
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Cheque bounced / duplicate entry / wrong amount"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold"
                >
                  Keep Receipt
                </button>
                <button
                  type="submit"
                  disabled={isCancelling}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-70"
                >
                  {isCancelling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirm Cancellation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
