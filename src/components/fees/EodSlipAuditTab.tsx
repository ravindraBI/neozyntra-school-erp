"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  CalendarDays,
  CheckCircle2,
  Download,
  Loader2,
  Printer,
  SearchCheck,
  Smartphone,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatINR } from "@/lib/fees/calc";
import { formatPaymentMode } from "@/lib/fees/format";
import type { EodAnalyticsResponse } from "@/types/fees";

function getIstOffsetDate(offsetDays: number): string {
  const dt = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
}

export function EodSlipAuditTab() {
  const { activeSessionId } = useSchoolContext();

  const today = useMemo(() => getIstOffsetDate(0), []);
  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo, setDateTo] = useState(today);

  // Slip gap checker inputs
  const [slipPrefix, setSlipPrefix] = useState("");
  const [slipStart, setSlipStart] = useState("");
  const [slipEnd, setSlipEnd] = useState("");
  const [appliedSlipParams, setAppliedSlipParams] = useState<{
    prefix: string | null;
    start: string;
    end: string;
  }>({ prefix: null, start: "", end: "" });

  const [activePivot, setActivePivot] = useState<"class" | "village" | "month">(
    "class"
  );

  const apiUrl = useMemo(() => {
    const params = new URLSearchParams({
      dateFrom,
      dateTo,
    });
    if (activeSessionId) params.set("sessionId", activeSessionId);
    if (appliedSlipParams.prefix !== null) {
      params.set("slipPrefix", appliedSlipParams.prefix);
    }
    if (appliedSlipParams.start) params.set("slipStart", appliedSlipParams.start);
    if (appliedSlipParams.end) params.set("slipEnd", appliedSlipParams.end);
    return `/api/school/fees/eod-analytics?${params.toString()}`;
  }, [activeSessionId, dateFrom, dateTo, appliedSlipParams]);

  const { data, error, isLoading } = useSWR<EodAnalyticsResponse>(apiUrl, {
    keepPreviousData: true,
  });

  const eod = data?.eod;
  const audit = data?.slipAudit;
  const pivots = data?.pivots;

  async function handleExportExcel() {
    if (!data) return;
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();

    const eodSheet = XLSX.utils.json_to_sheet(
      data.eod.receipts.map((r) => ({
        receipt_no: r.receipt_no,
        physical_slip_no: r.physical_slip_no ?? "",
        payment_date: r.payment_date,
        family_code: r.family_code ?? "",
        party_name: r.party_name,
        class: r.class_label,
        payment_mode: formatPaymentMode(r.payment_mode),
        cash_amount: r.cash_amount,
        online_amount: r.online_amount,
        old_arrears_paid: r.old_arrears_paid,
        current_fee_paid: r.current_fee_paid,
        late_fee: r.late_fee,
        gst_amount: r.gst_amount,
        total_amount: r.total_amount,
        refunded_amount: r.refunded_amount,
        status: r.status,
      }))
    );
    XLSX.utils.book_append_sheet(wb, eodSheet, "EOD Register");

    const missingSheet = XLSX.utils.json_to_sheet(
      data.slipAudit.missingSlips.map((m) => ({
        missing_slip_no: m.slipNo,
        prefix: m.prefix,
        number: m.number,
      }))
    );
    XLSX.utils.book_append_sheet(wb, missingSheet, "Missing Slips");

    const classSheet = XLSX.utils.json_to_sheet(data.pivots.byClass);
    XLSX.utils.book_append_sheet(wb, classSheet, "Class Pivot");

    const villageSheet = XLSX.utils.json_to_sheet(data.pivots.byVillage);
    XLSX.utils.book_append_sheet(wb, villageSheet, "Village Pivot");

    const monthSheet = XLSX.utils.json_to_sheet(data.pivots.byMonth);
    XLSX.utils.book_append_sheet(wb, monthSheet, "Monthly Pivot");

    XLSX.writeFile(wb, `eod-audit-pivots-${dateFrom}-to-${dateTo}.xlsx`);
  }

  return (
    <div className="space-y-5">
      {/* Date Controls & Quick Presets */}
      <div className="erp-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays className="h-4 w-4 text-indigo-600" />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium"
          />
          <div className="flex flex-wrap gap-1">
            {[
              { label: "Today", from: today, to: today },
              {
                label: "Yesterday",
                from: getIstOffsetDate(-1),
                to: getIstOffsetDate(-1),
              },
              { label: "Last 7 Days", from: getIstOffsetDate(-6), to: today },
              {
                label: "This Month",
                from: `${today.slice(0, 7)}-01`,
                to: today,
              },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setDateFrom(p.from);
                  setDateTo(p.to);
                }}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  dateFrom === p.from && dateTo === p.to
                    ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleExportExcel()}
          disabled={!data}
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          Export EOD &amp; Pivots (.xlsx)
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="h-4 w-4" />
          <span>{error.message || "Failed to load EOD analytics."}</span>
        </div>
      )}

      {isLoading && !data ? (
        <div className="erp-card flex items-center justify-center rounded-2xl py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
          Calculating EOD closing &amp; slip audit...
        </div>
      ) : eod && audit && pivots ? (
        <>
          {/* EOD Closing Summary Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            <div className="erp-card rounded-2xl p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-slate-500">
                <Banknote className="h-3.5 w-3.5 text-emerald-600" />
                Cash Collected
              </div>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
                {formatINR(eod.cashCollected)}
              </p>
            </div>
            <div className="erp-card rounded-2xl p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-indigo-700">
                <Smartphone className="h-3.5 w-3.5" />
                Online / UPI
              </div>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-indigo-800">
                {formatINR(eod.onlineCollected)}
              </p>
            </div>
            <div className="erp-card rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Split Receipts
              </p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
                {eod.splitCount}
              </p>
              <p className="text-[10px] text-slate-400">
                of {eod.validReceiptCount} valid
              </p>
            </div>
            <div className="erp-card rounded-2xl p-4 border-rose-200/70">
              <p className="text-[11px] font-semibold uppercase text-rose-700">
                Refunds Issued
              </p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-rose-800">
                {formatINR(eod.refundsIssued)}
              </p>
              <p className="text-[10px] text-slate-400">
                {eod.refundCount} refund(s)
              </p>
            </div>
            <div className="erp-card rounded-2xl p-4 border-emerald-300/80 bg-emerald-50/40">
              <p className="text-[11px] font-semibold uppercase text-emerald-800">
                Net Cash In Hand
              </p>
              <p className="mt-1 font-mono text-lg font-black tabular-nums text-emerald-950">
                {formatINR(eod.netCashInHand)}
              </p>
              <p className="text-[10px] text-emerald-700">
                After {formatINR(eod.cashRefunds)} cash ref.
              </p>
            </div>
            <div className="erp-card rounded-2xl p-4 bg-[#0F172A] text-white border-slate-800">
              <p className="text-[11px] font-semibold uppercase text-slate-300">
                Net Closing Total
              </p>
              <p className="mt-1 font-mono text-lg font-black tabular-nums text-white">
                {formatINR(eod.netCollected)}
              </p>
              <p className="text-[10px] text-slate-400">
                {eod.firstSlip && eod.lastSlip
                  ? `Slips: ${eod.firstSlip} → ${eod.lastSlip}`
                  : `${eod.cancelledCount} cancelled`}
              </p>
            </div>
          </div>

          {/* Physical Slip Gap Checker */}
          <section className="erp-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <SearchCheck className="mt-0.5 h-5 w-5 text-indigo-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Physical Slip Book Gap Checker
                  </h3>
                  <p className="text-xs text-slate-500">
                    Catches missing or skipped cash book slip numbers instantly. Cancelled slips are tracked separately so they are not flagged as missing.
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setAppliedSlipParams({
                    prefix: slipPrefix.trim().toUpperCase(),
                    start: slipStart.trim(),
                    end: slipEnd.trim(),
                  });
                }}
                className="flex flex-wrap items-center gap-2 text-xs"
              >
                <input
                  value={slipPrefix}
                  onChange={(e) => setSlipPrefix(e.target.value.toUpperCase())}
                  placeholder={audit.selectedPrefix || "Prefix (e.g. E)"}
                  className="w-28 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono uppercase"
                />
                <input
                  type="number"
                  min={0}
                  value={slipStart}
                  onChange={(e) => setSlipStart(e.target.value)}
                  placeholder={
                    audit.rangeStart !== null ? String(audit.rangeStart) : "From (101)"
                  }
                  className="w-28 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                />
                <span className="text-slate-400">–</span>
                <input
                  type="number"
                  min={0}
                  value={slipEnd}
                  onChange={(e) => setSlipEnd(e.target.value)}
                  placeholder={
                    audit.rangeEnd !== null ? String(audit.rangeEnd) : "To (250)"
                  }
                  className="w-28 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                />
                <button
                  type="submit"
                  className="nz-accent-btn rounded-lg px-3.5 py-1.5 font-semibold"
                >
                  Check Range
                </button>
              </form>
            </div>

            {audit.availablePrefixes.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-500">Detected series:</span>
                {audit.availablePrefixes.map((pref) => (
                  <button
                    key={pref || "__none__"}
                    type="button"
                    onClick={() => {
                      setSlipPrefix(pref);
                      setSlipStart("");
                      setSlipEnd("");
                      setAppliedSlipParams({ prefix: pref, start: "", end: "" });
                    }}
                    className={`rounded-full border px-2.5 py-0.5 font-mono font-semibold ${
                      audit.selectedPrefix === pref
                        ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                        : "border-slate-200 bg-slate-50 text-slate-600"
                    }`}
                  >
                    {pref ? `${pref}*` : "Numeric (no prefix)"}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="block text-[10px] font-semibold uppercase text-slate-400">
                  Checked Range
                </span>
                <strong className="font-mono text-slate-900">
                  {audit.rangeStart !== null && audit.rangeEnd !== null
                    ? `${audit.selectedPrefix}${audit.rangeStart} – ${audit.selectedPrefix}${audit.rangeEnd}`
                    : "No slips yet"}
                </strong>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
                <span className="block text-[10px] font-semibold uppercase text-emerald-700">
                  Slips Accounted
                </span>
                <strong className="font-mono text-emerald-900">
                  {audit.usedCount}
                </strong>
              </div>
              <div
                className={`rounded-xl border px-3 py-2 ${
                  audit.missingTotalCount > 0
                    ? "border-rose-200 bg-rose-50"
                    : "border-emerald-200 bg-emerald-50"
                }`}
              >
                <span
                  className={`block text-[10px] font-semibold uppercase ${
                    audit.missingTotalCount > 0
                      ? "text-rose-700"
                      : "text-emerald-700"
                  }`}
                >
                  Missing / Skipped
                </span>
                <strong
                  className={`font-mono ${
                    audit.missingTotalCount > 0
                      ? "text-rose-900"
                      : "text-emerald-900"
                  }`}
                >
                  {audit.missingTotalCount}
                </strong>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                <span className="block text-[10px] font-semibold uppercase text-amber-700">
                  Cancelled (Logged)
                </span>
                <strong className="font-mono text-amber-900">
                  {audit.cancelledSlips.length}
                </strong>
              </div>
            </div>

            {audit.duplicateSlips.length > 0 && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800">
                <strong className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" />
                  Duplicate Physical Slip Numbers Detected!
                </strong>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {audit.duplicateSlips.map((d) => (
                    <span
                      key={d.slipNo}
                      className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-rose-700 ring-1 ring-rose-300"
                    >
                      {d.slipNo} ({d.receiptNos.join(", ")})
                    </span>
                  ))}
                </div>
              </div>
            )}

            {audit.missingTotalCount === 0 && audit.rangeStart !== null ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                Zero gaps! Every slip number in this range is accounted for.
              </div>
            ) : audit.missingSlips.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-rose-700">
                  Missing Slip Numbers ({audit.missingTotalCount}):
                </p>
                <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-rose-200 bg-rose-50/50 p-3">
                  {audit.missingSlips.map((m) => (
                    <span
                      key={m.slipNo}
                      className="rounded-md bg-rose-600 px-2 py-0.5 font-mono text-[11px] font-bold text-white"
                    >
                      {m.slipNo}
                    </span>
                  ))}
                  {audit.missingTotalCount > audit.missingSlips.length && (
                    <span className="self-center text-[11px] font-semibold text-rose-700">
                      +{audit.missingTotalCount - audit.missingSlips.length} more
                      (export .xlsx to inspect)
                    </span>
                  )}
                </div>
              </div>
            ) : null}

            {audit.cancelledSlips.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-600">
                  Cancelled Physical Slips (Present in Audit Log — Not Missing):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {audit.cancelledSlips.map((c) => (
                    <span
                      key={`${c.slipNo}-${c.receiptNo}`}
                      className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800"
                    >
                      {c.slipNo} ({c.receiptNo} · {formatShortDate(c.paymentDate)})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Class / Village / Monthly Pivots */}
          <section className="erp-card overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4">
              <h3 className="text-sm font-bold text-slate-900">
                Collection Pivots &amp; Recovery Matrix
              </h3>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
                {(
                  [
                    { id: "class", label: "By Class" },
                    { id: "village", label: "By Village" },
                    { id: "month", label: "Monthly Cash vs Online" },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setActivePivot(p.id)}
                    className={`rounded-lg px-3 py-1 transition ${
                      activePivot === p.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              {activePivot === "class" && (
                <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
                  <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Class</th>
                      <th className="px-3 py-2.5 text-right">Students</th>
                      <th className="px-3 py-2.5 text-right">Expected</th>
                      <th className="px-3 py-2.5 text-right">Collected</th>
                      <th className="px-3 py-2.5 text-right">Pending</th>
                      <th className="w-44 px-4 py-2.5">Recovery %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pivots.byClass.map((row) => (
                      <tr key={row.classId}>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">
                          {row.classLabel}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {row.studentCount}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatINR(row.expected)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-emerald-700 tabular-nums">
                          {formatINR(row.collected)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-rose-700 tabular-nums">
                          {formatINR(row.pending)}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-emerald-500"
                                style={{ width: `${row.recoveryPct}%` }}
                              />
                            </div>
                            <span className="w-11 text-right font-mono text-[11px] font-bold">
                              {row.recoveryPct}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activePivot === "village" && (
                <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
                  <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Village / Area</th>
                      <th className="px-3 py-2.5 text-right">Families</th>
                      <th className="px-3 py-2.5 text-right">Expected</th>
                      <th className="px-3 py-2.5 text-right">Collected</th>
                      <th className="px-3 py-2.5 text-right">Pending</th>
                      <th className="w-44 px-4 py-2.5">Recovery %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pivots.byVillage.map((row) => (
                      <tr key={row.village}>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">
                          {row.village}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {row.familyCount}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatINR(row.expected)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-emerald-700 tabular-nums">
                          {formatINR(row.collected)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-rose-700 tabular-nums">
                          {formatINR(row.pending)}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-indigo-500"
                                style={{ width: `${row.recoveryPct}%` }}
                              />
                            </div>
                            <span className="w-11 text-right font-mono text-[11px] font-bold">
                              {row.recoveryPct}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activePivot === "month" && (
                <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
                  <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Month</th>
                      <th className="px-3 py-2.5 text-right">Receipts</th>
                      <th className="px-3 py-2.5 text-right">Cash</th>
                      <th className="px-3 py-2.5 text-right">Online / UPI</th>
                      <th className="px-3 py-2.5 text-right">Refunds</th>
                      <th className="px-4 py-2.5 text-right">Net Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pivots.byMonth.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-8 text-center text-slate-500"
                        >
                          No monthly collections recorded yet.
                        </td>
                      </tr>
                    ) : (
                      pivots.byMonth.map((row) => (
                        <tr key={row.month}>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">
                            {row.label}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {row.receiptCount}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(row.cash)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-indigo-700 tabular-nums">
                            {formatINR(row.online)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-rose-700 tabular-nums">
                            {row.refunds > 0 ? `-${formatINR(row.refunds)}` : "—"}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-800 tabular-nums">
                            {formatINR(row.netTotal)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          {/* EOD Receipts List */}
          <section className="erp-card overflow-hidden rounded-2xl">
            <div className="border-b border-slate-100 px-4 py-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                EOD Receipts Register ({eod.receipts.length})
              </h3>
              <span className="text-xs text-slate-500">
                Old Arrears: {formatINR(eod.oldArrearsCleared)} · Current:{" "}
                {formatINR(eod.currentFeeCleared)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
                <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Receipt / Slip</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Party</th>
                    <th className="px-3 py-2.5 text-right">Cash</th>
                    <th className="px-3 py-2.5 text-right">Online</th>
                    <th className="px-3 py-2.5 text-right">Total</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Slip</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {eod.receipts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-8 text-center text-slate-500"
                      >
                        No receipts issued in {formatShortDate(dateFrom)} –{" "}
                        {formatShortDate(dateTo)}.
                      </td>
                    </tr>
                  ) : (
                    eod.receipts.map((r) => (
                      <tr key={r.id}>
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono">
                          <span className="font-bold text-slate-900">
                            {r.receipt_no}
                          </span>
                          {r.physical_slip_no && (
                            <span className="ml-1.5 rounded bg-indigo-50 px-1 py-0.5 text-[10px] font-semibold text-indigo-700">
                              {r.physical_slip_no}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                          {formatShortDate(r.payment_date)}
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-slate-900">
                            {r.party_name}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {r.class_label}
                            {r.collector_name ? ` · ${r.collector_name}` : ""}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatINR(r.cash_amount)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-indigo-700 tabular-nums">
                          {formatINR(r.online_amount)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">
                          {formatINR(r.total_amount)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                              r.status === "cancelled"
                                ? "border-rose-200 bg-rose-50 text-rose-700"
                                : "border-emerald-200 bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {r.status.replace("_", " ")}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Link
                            href={`/dashboard/fees/receipt/${r.id}`}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold hover:bg-slate-50"
                          >
                            <Printer className="h-3 w-3" />
                            View
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
