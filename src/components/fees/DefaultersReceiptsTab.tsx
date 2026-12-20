"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Download,
  IndianRupee,
  Loader2,
  MessageCircle,
  Printer,
  Search,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatINR } from "@/lib/fees/calc";
import {
  buildDefaulterWhatsAppUrl,
  formatPaymentMode,
  PAYMENT_MODE_OPTIONS,
} from "@/lib/fees/format";
import type {
  DefaulterItem,
  DefaultersListResponse,
  ReceiptListItem,
  ReceiptsListResponse,
} from "@/types/fees";

interface DefaultersReceiptsTabProps {
  initialSubView?: "receipts" | "defaulters";
  onCollectForStudent: (studentId: string) => void;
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

export function DefaultersReceiptsTab({
  initialSubView = "receipts",
  onCollectForStudent,
  onDataChanged,
}: DefaultersReceiptsTabProps) {
  const { school, activeSessionId } = useSchoolContext();
  const [subView, setSubView] = useState<"receipts" | "defaulters">(
    initialSubView
  );

  // Receipts Register state
  const [receipts, setReceipts] = useState<ReceiptListItem[]>([]);
  const [receiptSummary, setReceiptSummary] = useState({
    totalCollected: 0,
    cashTotal: 0,
    upiTotal: 0,
    bankOtherTotal: 0,
    cancelledCount: 0,
  });
  const [recSearch, setRecSearch] = useState("");
  const [recMode, setRecMode] = useState("all");
  const [recStatus, setRecStatus] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [isLoadingRec, setIsLoadingRec] = useState(false);

  // Cancel Receipt modal
  const [cancelTarget, setCancelTarget] = useState<ReceiptListItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Defaulters state
  const [defaulters, setDefaulters] = useState<DefaulterItem[]>([]);
  const [defClasses, setDefClasses] = useState<
    { id: string; name: string; section: string }[]
  >([]);
  const [totalOverdue, setTotalOverdue] = useState(0);
  const [defClass, setDefClass] = useState("all");
  const [asOfDate, setAsOfDate] = useState(() => getTodayIst());
  const [includeUpcoming, setIncludeUpcoming] = useState(false);
  const [minPending, setMinPending] = useState("1");
  const [defSearch, setDefSearch] = useState("");
  const [isLoadingDef, setIsLoadingDef] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadReceipts = useCallback(async () => {
    setIsLoadingRec(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (activeSessionId) params.set("sessionId", activeSessionId);
      if (recSearch.trim()) params.set("search", recSearch.trim());
      if (recMode !== "all") params.set("paymentMode", recMode);
      if (recStatus !== "all") params.set("status", recStatus);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);

      const res = await fetch(`/api/school/fees/receipts?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as Partial<
        ReceiptsListResponse & { error?: string }
      >;
      if (!res.ok || !data.receipts) {
        setError(data.error || "Failed to load receipts register.");
        return;
      }
      setReceipts(data.receipts);
      if (data.summary) setReceiptSummary(data.summary);
    } finally {
      setIsLoadingRec(false);
    }
  }, [activeSessionId, recSearch, recMode, recStatus, dateFrom, dateTo]);

  const loadDefaulters = useCallback(async () => {
    setIsLoadingDef(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (activeSessionId) params.set("sessionId", activeSessionId);
      if (defClass !== "all") params.set("classId", defClass);
      if (asOfDate) params.set("asOfDate", asOfDate);
      if (includeUpcoming) params.set("includeUpcoming", "true");
      if (minPending) params.set("minPending", minPending);
      if (defSearch.trim()) params.set("search", defSearch.trim());

      const res = await fetch(
        `/api/school/fees/defaulters?${params.toString()}`,
        { cache: "no-store" }
      );
      const data = (await res.json().catch(() => ({}))) as Partial<
        DefaultersListResponse & { error?: string }
      >;
      if (!res.ok || !data.defaulters) {
        setError(data.error || "Failed to load defaulters list.");
        return;
      }
      setDefaulters(data.defaulters);
      setDefClasses(data.classes ?? []);
      setTotalOverdue(data.totalOverdueAmount ?? 0);
    } finally {
      setIsLoadingDef(false);
    }
  }, [
    activeSessionId,
    defClass,
    asOfDate,
    includeUpcoming,
    minPending,
    defSearch,
  ]);

  useEffect(() => {
    if (subView === "receipts") void loadReceipts();
  }, [subView, loadReceipts]);

  useEffect(() => {
    if (subView === "defaulters") void loadDefaulters();
  }, [subView, loadDefaulters]);

  async function handleConfirmCancel(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!cancelTarget) return;
    setCancelError(null);
    if (cancelReason.trim().length < 3) {
      setCancelError("Please enter a cancellation reason (at least 3 chars).");
      return;
    }
    setIsCancelling(true);
    try {
      const res = await fetch(
        `/api/school/fees/receipts/${cancelTarget.id}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: cancelReason.trim() }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setCancelError(data.error || "Failed to cancel receipt.");
        return;
      }
      setNotice(`Receipt ${cancelTarget.receipt_no} has been cancelled.`);
      setCancelTarget(null);
      setCancelReason("");
      await loadReceipts();
      onDataChanged();
    } finally {
      setIsCancelling(false);
    }
  }

  async function exportReceiptsXlsx() {
    const XLSX = await import("xlsx");
    const rows = receipts.map((r) => ({
      receipt_no: r.receipt_no,
      payment_date: r.payment_date,
      admission_no: r.admission_no,
      student_name: r.student_name,
      class: r.class_label,
      payment_mode: formatPaymentMode(r.payment_mode),
      reference_no: r.reference_no ?? "",
      amount: r.total_amount,
      status: r.status,
      cancelled_reason: r.cancelled_reason ?? "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Receipts");
    XLSX.writeFile(wb, `receipts-register-${getTodayIst()}.xlsx`);
  }

  async function exportDefaultersXlsx() {
    const XLSX = await import("xlsx");
    const rows = defaulters.map((d) => ({
      admission_no: d.admission_no,
      student_name: d.full_name,
      class: `${d.class_name}${d.section ? ` - ${d.section}` : ""}`,
      father_name: d.father_name,
      phone: d.phone,
      family_code: d.family_code ?? "",
      pending_periods: d.overdue_periods.join(", "),
      oldest_due_date: d.oldest_due_date,
      pending_amount: d.pending_amount,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Defaulters");
    XLSX.writeFile(wb, `fee-defaulters-${asOfDate}.xlsx`);
  }

  return (
    <div className="space-y-5">
      {/* Sub-view Toggle */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubView("receipts")}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
            subView === "receipts"
              ? "bg-indigo-600 text-white shadow-xs"
              : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          Receipts Register
        </button>
        <button
          type="button"
          onClick={() => setSubView("defaulters")}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
            subView === "defaulters"
              ? "bg-rose-600 text-white shadow-xs"
              : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          Defaulter List &amp; WhatsApp
        </button>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Sub-view 1: Receipts Register */}
      {subView === "receipts" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="text-xs font-medium text-emerald-800">
                Total Collected (Completed)
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-emerald-950">
                {formatINR(receiptSummary.totalCollected)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Cash</p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900">
                {formatINR(receiptSummary.cashTotal)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">UPI</p>
              <p className="mt-1 font-mono text-xl font-bold text-indigo-700">
                {formatINR(receiptSummary.upiTotal)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">
                Bank / Other ({receiptSummary.cancelledCount} cancelled)
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900">
                {formatINR(receiptSummary.bankOtherTotal)}
              </p>
            </div>
          </div>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-col gap-3 border-b border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    aria-label="Date From"
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <span className="text-xs text-slate-400">to</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    aria-label="Date To"
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <select
                    value={recMode}
                    onChange={(e) => setRecMode(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="all">All Modes</option>
                    {PAYMENT_MODE_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={recStatus}
                    onChange={(e) => setRecStatus(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="all">All Statuses</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={recSearch}
                      onChange={(e) => setRecSearch(e.target.value)}
                      placeholder="Receipt, student, adm no..."
                      className="rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={exportReceiptsXlsx}
                    disabled={receipts.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export Register (.xlsx)</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Receipt No</th>
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3">Student</th>
                    <th className="px-3 py-3">Class</th>
                    <th className="px-3 py-3">Mode / Ref</th>
                    <th className="px-3 py-3 text-right">Amount</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isLoadingRec ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-500">
                        <Loader2 className="mx-auto mb-1 h-5 w-5 animate-spin" />
                        Loading receipts...
                      </td>
                    </tr>
                  ) : receipts.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-500">
                        No receipts found.
                      </td>
                    </tr>
                  ) : (
                    receipts.map((r) => {
                      const isCancelled = r.status === "cancelled";
                      return (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 font-mono font-semibold text-slate-900">
                            {r.receipt_no}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                            {formatShortDate(r.payment_date)}
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-semibold text-slate-900">
                              {r.student_name}
                            </p>
                            <p className="font-mono text-[10px] text-slate-400">
                              {r.admission_no}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {r.class_label}
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-medium text-slate-800">
                              {formatPaymentMode(r.payment_mode)}
                            </p>
                            {r.reference_no && (
                              <p className="font-mono text-[10px] text-slate-400">
                                {r.reference_no}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-bold text-slate-900">
                            {formatINR(r.total_amount)}
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                isCancelled
                                  ? "border-red-200 bg-red-50 text-red-700"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex gap-1.5">
                              <Link
                                href={`/dashboard/fees/receipt/${r.id}`}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Printer className="h-3.5 w-3.5" />
                                <span>Print</span>
                              </Link>
                              <button
                                type="button"
                                disabled={isCancelled}
                                onClick={() => {
                                  setCancelTarget(r);
                                  setCancelReason("");
                                  setCancelError(null);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                <span>Cancel</span>
                              </button>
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
        </div>
      )}

      {/* Sub-view 2: Defaulters List & WhatsApp Reminders */}
      {subView === "defaulters" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-5 py-3.5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">
                Total Overdue Balance ({defaulters.length} students)
              </p>
              <p className="font-mono text-2xl font-bold text-rose-900">
                {formatINR(totalOverdue)}
              </p>
            </div>
            <button
              type="button"
              onClick={exportDefaultersXlsx}
              disabled={defaulters.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>Export Defaulters (.xlsx)</span>
            </button>
          </div>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={defClass}
                  onChange={(e) => setDefClass(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
                >
                  <option value="all">All Classes</option>
                  {defClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - {c.section}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={asOfDate}
                  onChange={(e) => setAsOfDate(e.target.value)}
                  aria-label="As of date"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  value={minPending}
                  onChange={(e) => setMinPending(e.target.value)}
                  placeholder="Min ₹"
                  className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
                  <input
                    type="checkbox"
                    checked={includeUpcoming}
                    onChange={(e) => setIncludeUpcoming(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300"
                  />
                  <span>Include Upcoming</span>
                </label>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={defSearch}
                  onChange={(e) => setDefSearch(e.target.value)}
                  placeholder="Search student or phone..."
                  className="rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Student</th>
                    <th className="px-3 py-3">Class</th>
                    <th className="px-3 py-3">Father &amp; Phone</th>
                    <th className="px-3 py-3">Pending Periods</th>
                    <th className="px-3 py-3 text-right">Overdue Amount</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isLoadingDef ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        <Loader2 className="mx-auto mb-1 h-5 w-5 animate-spin" />
                        Loading defaulters...
                      </td>
                    </tr>
                  ) : defaulters.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-emerald-700">
                        No fee defaulters found for the selected criteria!
                      </td>
                    </tr>
                  ) : (
                    defaulters.map((d) => {
                      const classLabel = `${d.class_name}${
                        d.section ? ` - ${d.section}` : ""
                      }`;
                      return (
                        <tr key={d.student_id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3">
                            <p className="font-semibold text-slate-900">
                              {d.full_name}
                            </p>
                            <p className="font-mono text-[10px] text-slate-400">
                              {d.admission_no}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {classLabel}
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-medium text-slate-800">
                              {d.father_name}
                            </p>
                            <p className="font-mono text-slate-500">{d.phone}</p>
                          </td>
                          <td className="max-w-xs px-3 py-3">
                            <div className="flex flex-wrap gap-1">
                              {d.overdue_periods.map((p) => (
                                <span
                                  key={p}
                                  className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200"
                                >
                                  {p}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-sm font-bold text-rose-700">
                            {formatINR(d.pending_amount)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onCollectForStudent(d.student_id)}
                                className="inline-flex items-center gap-1 rounded-md bg-[#0F172A] px-2.5 py-1.5 font-semibold text-white hover:bg-slate-800"
                              >
                                <IndianRupee className="h-3 w-3" />
                                <span>Collect Now</span>
                              </button>
                              <a
                                href={buildDefaulterWhatsAppUrl({
                                  phone: d.phone,
                                  schoolName: school.name,
                                  studentName: d.full_name,
                                  classLabel,
                                  pendingPeriods: d.overdue_periods,
                                  pendingAmount: d.pending_amount,
                                })}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-700"
                              >
                                <MessageCircle className="h-3 w-3" />
                                <span>WhatsApp</span>
                              </a>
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
        </div>
      )}

      {/* Cancel Receipt Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-rose-700 px-6 py-4 text-white">
              <h3 className="text-base font-semibold">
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
              <p className="text-sm text-slate-600">
                Cancelling{" "}
                <strong className="text-slate-900">
                  {formatINR(cancelTarget.total_amount)}
                </strong>{" "}
                for{" "}
                <strong className="text-slate-900">
                  {cancelTarget.student_name}
                </strong>{" "}
                will automatically restore the linked dues as unpaid/partial.
              </p>

              {cancelError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {cancelError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Cancellation Reason (required) *
                </label>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Cheque bounced / duplicate entry / wrong amount"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
                >
                  Keep Receipt
                </button>
                <button
                  type="submit"
                  disabled={isCancelling}
                  className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-70"
                >
                  {isCancelling && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Confirm Cancellation</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
