"use client";

import { useState } from "react";
import useSWR from "swr";
import {
  Download,
  IndianRupee,
  Loader2,
  Plus,
  ReceiptText,
  Search,
  TrendingUp,
} from "lucide-react";
import { toTitleCase } from "@/lib/format/text";
import {
  PAYMENT_MODES,
  type PlatformPaymentsResponse,
} from "@/types/platform";
import type { SchoolDirectoryItem } from "@/types/super-admin";
import { formatShortDate } from "./helpers";

interface BillingRenewalsTabProps {
  schools: SchoolDirectoryItem[];
  onRecordPayment: () => void;
}

const MODE_LABELS: Record<string, string> = {
  upi: "UPI / QR",
  bank_transfer: "Bank Transfer",
  cash: "Cash",
  cheque: "Cheque",
  card: "Card",
  online: "Online",
  other: "Other",
};

function formatInr(val: number): string {
  return `₹${Math.round(val).toLocaleString("en-IN")}`;
}

export function BillingRenewalsTab({
  schools,
  onRecordPayment,
}: BillingRenewalsTabProps) {
  const [schoolFilter, setSchoolFilter] = useState("all");
  const [modeFilter, setModeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);

  const params = new URLSearchParams();
  if (schoolFilter !== "all") params.set("schoolId", schoolFilter);
  if (modeFilter !== "all") params.set("paymentMode", modeFilter);
  if (search.trim()) params.set("search", search.trim());

  const { data, error, isLoading } = useSWR<PlatformPaymentsResponse>(
    `/api/super-admin/payments?${params.toString()}`
  );

  const payments = data?.payments ?? [];
  const summary = data?.summary ?? {
    thisMonthTotal: 0,
    allTimeTotal: 0,
    totalCount: 0,
  };

  async function handleExportExcel() {
    if (payments.length === 0) return;
    setExporting(true);
    try {
      const XLSX = await import("xlsx");
      const rows = payments.map((p) => ({
        Date: formatShortDate(p.created_at),
        School: p.school_name,
        "School Code": p.school_code,
        Plan: p.plan_name,
        "Amount (INR)": p.amount,
        Mode: MODE_LABELS[p.payment_mode] ?? p.payment_mode,
        "Ref No": p.reference_no ?? "",
        "Valid From": p.valid_from ? formatShortDate(p.valid_from) : "",
        "Valid Until": formatShortDate(p.valid_until),
        Notes: p.notes ?? "",
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Platform Revenue");
      XLSX.writeFile(
        wb,
        `neozyntra-platform-revenue-${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* KPI Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl bg-gradient-to-br from-[#3B5BFD] to-[#5B4DF7] p-5 text-white shadow-lg shadow-indigo-500/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-100">
              This Month Revenue
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
              <TrendingUp className="h-4 w-4 text-white" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold tabular-nums">
            {formatInr(summary.thisMonthTotal)}
          </p>
        </div>

        <div className="erp-card rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Total Collected
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
            {formatInr(summary.allTimeTotal)}
          </p>
        </div>

        <div className="erp-card rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Total Transactions
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              <ReceiptText className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
            {summary.totalCount}
          </p>
        </div>
      </section>

      {/* Ledger Card */}
      <section className="erp-card overflow-hidden rounded-2xl">
        <div className="flex flex-col gap-3 border-b border-slate-200/80 p-4 dark:border-slate-800 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search school, ref no, notes..."
                className="block w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3B5BFD]/15"
              />
            </div>

            <select
              value={schoolFilter}
              onChange={(e) => setSchoolFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Schools</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {toTitleCase(s.name)} ({s.school_code})
                </option>
              ))}
            </select>

            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Modes</option>
              {PAYMENT_MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_LABELS[m] ?? m}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting || payments.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Export (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={onRecordPayment}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#3B5BFD] to-[#4F46E5] px-4 py-2 text-xs font-bold text-white shadow-md shadow-indigo-500/20 hover:opacity-95"
            >
              <Plus className="h-4 w-4" />
              <span>Record School Payment</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="m-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
            {error instanceof Error ? error.message : "Failed to load payments."}
          </div>
        )}

        {isLoading && !data ? (
          <div className="flex items-center justify-center py-14 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#3B5BFD]" />
            Loading revenue ledger...
          </div>
        ) : payments.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <ReceiptText className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
              No payments recorded yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Click &ldquo;Record School Payment&rdquo; or use &ldquo;Renew&rdquo; on any school row.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm dark:divide-slate-800">
              <thead className="bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-900/70">
                <tr>
                  <th className="px-5 py-3.5">Date</th>
                  <th className="px-4 py-3.5">School</th>
                  <th className="px-4 py-3.5">Plan</th>
                  <th className="px-4 py-3.5">Amount</th>
                  <th className="px-4 py-3.5">Mode &amp; Ref</th>
                  <th className="px-4 py-3.5">Validity Window</th>
                  <th className="px-5 py-3.5">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/80 dark:bg-[#111827]">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs font-medium tabular-nums text-slate-600">
                      {formatShortDate(p.created_at)}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-bold text-slate-900">
                        {toTitleCase(p.school_name)}
                      </p>
                      <span className="font-mono text-[10px] font-bold text-indigo-600">
                        {p.school_code}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold uppercase text-indigo-700">
                        {p.plan_name}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-extrabold tabular-nums text-emerald-700">
                      {formatInr(p.amount)}
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <p className="font-semibold text-slate-800">
                        {MODE_LABELS[p.payment_mode] ?? p.payment_mode}
                      </p>
                      {p.reference_no && (
                        <p className="font-mono text-[11px] text-slate-500">
                          {p.reference_no}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs tabular-nums text-slate-600">
                      {p.valid_from ? formatShortDate(p.valid_from) : "—"} →{" "}
                      <strong className="text-slate-900">
                        {formatShortDate(p.valid_until)}
                      </strong>
                    </td>
                    <td className="max-w-xs truncate px-5 py-3.5 text-xs text-slate-500">
                      {p.notes || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
