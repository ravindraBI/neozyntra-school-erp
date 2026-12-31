"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  IndianRupee,
  Loader2,
  Printer,
  Search,
  Users,
  X,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { SkeletonBar } from "@/components/ui/AsyncStates";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatINR, roundCurrency } from "@/lib/fees/calc";
import {
  fetchStudentLedgerWithOfflineFallback,
  fetchStudentsWithOfflineFallback,
} from "@/lib/offline/fetchers";
import { submitWithOfflineQueue } from "@/lib/syncEngine";
import {
  buildReceiptWhatsAppUrl,
  formatPaymentMode,
  PAYMENT_MODE_OPTIONS,
} from "@/lib/fees/format";
import {
  normalizeFeePolicyConfig,
  type PaymentMode,
  type StudentLedgerResponse,
} from "@/types/fees";

interface StudentSearchHit {
  id: string;
  admission_no: string;
  full_name: string;
  father_name: string;
  phone: string;
  class_name: string | null;
  class_section: string | null;
}

interface CollectSuccessState {
  transaction_id: string;
  receipt_no: string;
  total_amount: number;
  payment_mode: string;
  payment_date: string;
  student_name: string;
  admission_no: string;
  phone: string;
}

interface FeeCollectionTabProps {
  initialStudentId?: string | null;
  onPaymentCollected: () => void;
}

function getTodayIstString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function FeeCollectionTab({
  initialStudentId,
  onPaymentCollected,
}: FeeCollectionTabProps) {
  const { school, settings, activeSessionId, profile } = useSchoolContext();
  const feeConfig = normalizeFeePolicyConfig(settings?.fee_config);

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(
    initialStudentId ?? null
  );

  // Selected dues map: due_id -> paying amount string
  const [selectedAmounts, setSelectedAmounts] = useState<Record<string, string>>(
    {}
  );

  // Checkout state
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [paymentDate, setPaymentDate] = useState(() => getTodayIstString());
  const [cashSplitInput, setCashSplitInput] = useState("");
  const [onlineSplitInput, setOnlineSplitInput] = useState("");
  const [lateFeeInput, setLateFeeInput] = useState(() =>
    String(feeConfig.defaultLateFee || 0)
  );
  const [gstInput, setGstInput] = useState("0");
  const [physicalSlipNo, setPhysicalSlipNo] = useState("");
  const [installmentLabel, setInstallmentLabel] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [remarks, setRemarks] = useState("");
  const [isCollecting, setIsCollecting] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<CollectSuccessState | null>(null);

  useEffect(() => {
    if (initialStudentId) {
      setSelectedStudentId(initialStudentId);
    }
  }, [initialStudentId]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setDebouncedSearch("");
      return;
    }
    const t = window.setTimeout(() => setDebouncedSearch(trimmed), 250);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const searchKey = debouncedSearch
    ? `/api/school/students?${new URLSearchParams({
        search: debouncedSearch,
        status: "all",
        pageSize: "15",
        ...(activeSessionId ? { sessionId: activeSessionId } : {}),
      }).toString()}`
    : null;
  const { data: searchData, isValidating: isSearching } = useSWR<{
    students?: StudentSearchHit[];
  }>(
    searchKey,
    (url: string) =>
      fetchStudentsWithOfflineFallback({
        url,
        schoolId: school.id,
        role: profile.role,
        sessionId: activeSessionId,
        search: debouncedSearch,
        status: "all",
        page: 1,
        pageSize: 15,
      }),
    { keepPreviousData: true }
  );
  const searchResults = searchQuery.trim() ? searchData?.students ?? [] : [];

  const ledgerKey = selectedStudentId
    ? `/api/school/fees/ledger?studentId=${encodeURIComponent(
        selectedStudentId
      )}${
        activeSessionId ? `&sessionId=${encodeURIComponent(activeSessionId)}` : ""
      }`
    : null;
  const {
    data: swrLedger,
    error: ledgerError,
    isLoading: ledgerLoading,
    mutate: mutateLedger,
  } = useSWR<StudentLedgerResponse>(
    ledgerKey,
    (url: string) =>
      fetchStudentLedgerWithOfflineFallback({
        url,
        schoolId: school.id,
        role: profile.role,
        sessionId: activeSessionId,
        studentId: selectedStudentId!,
      }),
    { keepPreviousData: true }
  );
  const ledger = swrLedger ?? null;
  const isLoadingLedger = ledgerLoading && !swrLedger;

  useEffect(() => {
    setSelectedAmounts({});
  }, [selectedStudentId]);

  useEffect(() => {
    if (ledgerError) {
      setError(
        ledgerError instanceof Error
          ? ledgerError.message
          : "Failed to load student ledger."
      );
    }
  }, [ledgerError]);

  const loadLedger = useCallback(
    async (_studentId: string) => {
      setError(null);
      await mutateLedger();
      setSelectedAmounts({});
    },
    [mutateLedger]
  );

  const todayIst = getTodayIstString();

  const pendingDues = useMemo(
    () =>
      (ledger?.dues ?? []).filter(
        (d) =>
          (d.status === "unpaid" || d.status === "partial") &&
          d.balance_amount > 0
      ),
    [ledger]
  );

  const totalPayingNow = useMemo(() => {
    let total = 0;
    for (const [dueId, raw] of Object.entries(selectedAmounts)) {
      if (!pendingDues.some((d) => d.id === dueId)) continue;
      const val = Number(raw);
      if (Number.isFinite(val) && val > 0) {
        total = roundCurrency(total + val);
      }
    }
    return total;
  }, [selectedAmounts, pendingDues]);

  const lateFeeNum = Math.max(0, roundCurrency(Number(lateFeeInput) || 0));
  const gstNum = Math.max(0, roundCurrency(Number(gstInput) || 0));
  const grandTotal = roundCurrency(totalPayingNow + lateFeeNum + gstNum);
  const cashSplitNum = Math.max(0, roundCurrency(Number(cashSplitInput) || 0));
  const onlineSplitNum = Math.max(0, roundCurrency(Number(onlineSplitInput) || 0));

  function toggleDue(dueId: string, fullBalance: number) {
    setSelectedAmounts((prev) => {
      if (dueId in prev) {
        const next = { ...prev };
        delete next[dueId];
        return next;
      }
      return { ...prev, [dueId]: String(fullBalance) };
    });
  }

  function selectAllPending() {
    const map: Record<string, string> = {};
    for (const d of pendingDues) {
      map[d.id] = String(d.balance_amount);
    }
    setSelectedAmounts(map);
  }

  async function handleCollect(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ledger || !activeSessionId) return;
    setError(null);

    const items: { due_id: string; amount: number }[] = [];
    for (const due of pendingDues) {
      if (!(due.id in selectedAmounts)) continue;
      const amount = roundCurrency(Number(selectedAmounts[due.id]));
      if (!Number.isFinite(amount) || amount <= 0) {
        setError(
          `Enter a valid amount (> 0) for ${due.fee_head_name} (${due.billing_period}).`
        );
        return;
      }
      if (amount > due.balance_amount + 0.005) {
        setError(
          `Amount for ${due.fee_head_name} (${due.billing_period}) cannot exceed pending balance ${formatINR(due.balance_amount)}.`
        );
        return;
      }
      items.push({ due_id: due.id, amount });
    }

    if (items.length === 0) {
      setError("Select at least one pending fee due to collect.");
      return;
    }
    if (feeConfig.requirePhysicalSlipNo && !physicalSlipNo.trim()) {
      setError("Physical Slip No. is required by your school's Fee Policy.");
      return;
    }
    if (paymentMode === "split") {
      if (cashSplitNum <= 0 || onlineSplitNum <= 0) {
        setError("Split mode requires both Cash and Online amounts > ₹0.");
        return;
      }
      if (Math.abs(roundCurrency(cashSplitNum + onlineSplitNum) - grandTotal) > 0.01) {
        setError(
          `Cash (${formatINR(cashSplitNum)}) + Online (${formatINR(onlineSplitNum)}) must equal Total (${formatINR(grandTotal)}).`
        );
        return;
      }
    }

    setIsCollecting(true);
    try {
      const outcome = await submitWithOfflineQueue<{
        transaction_id?: string;
        receipt_no?: string;
        total_amount?: number;
      }>({
        schoolId: school.id,
        role: profile.role,
        module: "fees",
        tableName: "fee_transactions",
        action: "create",
        endpoint: "/api/school/fees/collect",
        method: "POST",
        body: {
          academic_session_id: activeSessionId,
          student_id: ledger.student.id,
          payment_date: paymentDate,
          payment_mode: paymentMode,
          cash_amount:
            paymentMode === "split"
              ? cashSplitNum
              : paymentMode === "cash"
                ? grandTotal
                : 0,
          online_amount:
            paymentMode === "split"
              ? onlineSplitNum
              : paymentMode !== "cash"
                ? grandTotal
                : 0,
          late_fee: lateFeeNum,
          gst_amount: gstNum,
          physical_slip_no: physicalSlipNo.trim() || null,
          installment_label: installmentLabel.trim() || null,
          reference_no: referenceNo.trim() || null,
          remarks: remarks.trim() || null,
          items,
        },
      });

      if (outcome.mode === "error") {
        setError(outcome.error);
        return;
      }

      if (outcome.mode === "queued") {
        setReferenceNo("");
        setRemarks("");
        setPhysicalSlipNo("");
        setInstallmentLabel("");
        setCashSplitInput("");
        setOnlineSplitInput("");
        setSelectedAmounts({});
        setError(null);
        return;
      }

      const data = outcome.data;
      if (!data.transaction_id || !data.receipt_no) {
        setError("Payment response did not include a receipt reference.");
        return;
      }

      setSuccess({
        transaction_id: data.transaction_id,
        receipt_no: data.receipt_no,
        total_amount: Number(data.total_amount ?? grandTotal),
        payment_mode: paymentMode,
        payment_date: paymentDate,
        student_name: ledger.student.full_name,
        admission_no: ledger.student.admission_no,
        phone: ledger.student.phone,
      });

      setReferenceNo("");
      setRemarks("");
      setPhysicalSlipNo("");
      setInstallmentLabel("");
      setCashSplitInput("");
      setOnlineSplitInput("");
      await loadLedger(ledger.student.id);
      onPaymentCollected();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error collecting fee."
      );
    } finally {
      setIsCollecting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Instant Student / Family Search */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
          Search Student / Family to Collect Fee
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Type student name, admission no, father's name, or 10-digit phone..."
            className="block w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
          />
          {isSearching && (
            <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-indigo-600" />
          )}
        </div>

        {searchResults.length > 0 && (
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
            {searchResults.map((hit) => (
              <li key={hit.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStudentId(hit.id);
                    setSearchQuery("");
                    setDebouncedSearch("");
                  }}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm transition hover:bg-indigo-50"
                >
                  <div>
                    <span className="font-semibold text-slate-900">
                      {hit.full_name}
                    </span>
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                      {hit.admission_no}
                    </span>
                    <p className="text-xs text-slate-500">
                      Father: {hit.father_name} ·{" "}
                      <span className="font-mono">{hit.phone}</span>
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                    {hit.class_name
                      ? `${hit.class_name}-${hit.class_section}`
                      : "Unassigned"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <p>{error}</p>
          </div>
          <button type="button" onClick={() => setError(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {!selectedStudentId ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <IndianRupee className="mx-auto h-9 w-9 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            Search and select a student to open the Fee Counter
          </p>
          <p className="mt-1 text-xs text-slate-500">
            View pending dues, linked family siblings, collect partial or full
            payments, and print instant receipts.
          </p>
        </section>
      ) : isLoadingLedger ? (
        <div
          aria-busy="true"
          className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
            <div className="space-y-2">
              <SkeletonBar className="h-6 w-52" />
              <SkeletonBar className="h-3.5 w-72" />
            </div>
            <div className="flex gap-2">
              <SkeletonBar className="h-12 w-28 rounded-lg" />
              <SkeletonBar className="h-12 w-28 rounded-lg" />
            </div>
          </div>
          <div className="space-y-2.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <SkeletonBar key={i} className="h-10 w-full rounded-lg" />
            ))}
          </div>
        </div>
      ) : ledger ? (
        <div className="space-y-6">
          {/* Student Header + KPI Pills */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-slate-900">
                    {ledger.student.full_name}
                  </h2>
                  <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                    {ledger.student.admission_no}
                  </span>
                  {ledger.student.class_name && (
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">
                      {ledger.student.class_name} - {ledger.student.class_section}
                      {ledger.student.roll_no
                        ? ` · Roll ${ledger.student.roll_no}`
                        : ""}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Father: <strong>{ledger.student.father_name}</strong> · Phone:{" "}
                  <span className="font-mono">{ledger.student.phone}</span>
                  {ledger.student.family_code
                    ? ` · Family: ${ledger.student.family_code}`
                    : ""}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">
                    Total Billed
                  </p>
                  <p className="font-mono text-sm font-bold text-slate-900">
                    {formatINR(ledger.summary.totalNet)}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2">
                  <p className="text-[10px] font-semibold uppercase text-emerald-700">
                    Total Paid
                  </p>
                  <p className="font-mono text-sm font-bold text-emerald-800">
                    {formatINR(ledger.summary.totalPaid)}
                  </p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2">
                  <p className="text-[10px] font-semibold uppercase text-rose-700">
                    Pending Balance
                  </p>
                  <p className="font-mono text-sm font-bold text-rose-800">
                    {formatINR(ledger.summary.totalPending)}
                  </p>
                </div>
              </div>
            </div>

            {/* Family / Sibling Ledger Strip */}
            {ledger.familyLedger && ledger.familyLedger.siblings.length > 1 && (
              <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900">
                    <Users className="h-4 w-4 text-indigo-600" />
                    <span>
                      Family Ledger ({ledger.familyLedger.familyCode ?? "Linked"})
                    </span>
                  </p>
                  <span className="rounded-full bg-indigo-700 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                    Combined Family Pending:{" "}
                    {formatINR(ledger.familyLedger.combinedPending)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {ledger.familyLedger.siblings.map((sib) => (
                    <button
                      key={sib.student_id}
                      type="button"
                      onClick={() => setSelectedStudentId(sib.student_id)}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition ${
                        sib.is_current
                          ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                          : "border-indigo-200 bg-white text-slate-800 hover:bg-indigo-50"
                      }`}
                    >
                      <span className="font-semibold">{sib.full_name}</span>
                      <span
                        className={
                          sib.is_current ? "text-indigo-100" : "text-slate-500"
                        }
                      >
                        ({sib.class_label})
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          sib.is_current
                            ? "bg-white/20 text-white"
                            : sib.pending_amount > 0
                              ? "bg-rose-50 text-rose-700"
                              : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {formatINR(sib.pending_amount)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Dues Selection + Checkout Grid */}
          <div className="grid gap-6 lg:grid-cols-12">
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-8">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                <h3 className="text-sm font-semibold text-slate-900">
                  Pending Fee Dues ({pendingDues.length})
                </h3>
                {pendingDues.length > 0 && (
                  <button
                    type="button"
                    onClick={selectAllPending}
                    className="text-xs font-semibold text-indigo-700 hover:underline"
                  >
                    Select All Full Balance
                  </button>
                )}
              </div>

              {pendingDues.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-emerald-700">
                  <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-500" />
                  All dues are cleared for this student!
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="w-10 px-4 py-3">Pay</th>
                        <th className="px-3 py-3">Fee Head &amp; Period</th>
                        <th className="px-3 py-3">Due Date</th>
                        <th className="px-3 py-3 text-right">Net</th>
                        <th className="px-3 py-3 text-right">Paid</th>
                        <th className="px-3 py-3 text-right">Balance</th>
                        <th className="w-32 px-4 py-3 text-right">
                          Pay Now (₹)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pendingDues.map((due) => {
                        const checked = due.id in selectedAmounts;
                        const isOverdue = due.due_date < todayIst;
                        const isDueToday = due.due_date === todayIst;
                        return (
                          <tr
                            key={due.id}
                            className={checked ? "bg-indigo-50/40" : ""}
                          >
                            <td className="px-4 py-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  toggleDue(due.id, due.balance_amount)
                                }
                                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                              />
                            </td>
                            <td className="px-3 py-3">
                              <p className="font-semibold text-slate-900">
                                {due.fee_head_name}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {due.billing_period}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <span
                                className={`inline-flex rounded px-1.5 py-0.5 font-medium ${
                                  isOverdue
                                    ? "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200"
                                    : isDueToday
                                      ? "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200"
                                      : "text-slate-600"
                                }`}
                              >
                                {formatShortDate(due.due_date)}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-slate-700">
                              {formatINR(due.net_amount)}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-emerald-700">
                              {formatINR(due.paid_amount)}
                            </td>
                            <td className="px-3 py-3 text-right font-mono font-bold text-rose-700">
                              {formatINR(due.balance_amount)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <input
                                type="number"
                                min={0.01}
                                max={due.balance_amount}
                                step="0.01"
                                disabled={!checked}
                                value={checked ? selectedAmounts[due.id] : ""}
                                onChange={(e) =>
                                  setSelectedAmounts((prev) => ({
                                    ...prev,
                                    [due.id]: e.target.value,
                                  }))
                                }
                                placeholder="0"
                                className="w-24 rounded-md border border-slate-300 px-2 py-1 text-right font-mono text-xs font-semibold disabled:bg-slate-100 disabled:text-slate-400"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Payment Checkout Panel */}
            <form
              onSubmit={handleCollect}
              className="flex flex-col justify-between space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-4"
            >
              <div className="space-y-3.5">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <CreditCard className="h-4 w-4 text-indigo-600" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Payment Checkout
                  </h3>
                </div>

                <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                    Total Paying Now
                  </p>
                  <p className="mt-0.5 font-mono text-2xl font-bold text-indigo-950">
                    {formatINR(grandTotal)}
                  </p>
                  {(lateFeeNum > 0 || gstNum > 0) && (
                    <p className="text-[10px] text-indigo-700">
                      Dues {formatINR(totalPayingNow)} + Late {formatINR(lateFeeNum)} + GST {formatINR(gstNum)}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Payment Mode
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as PaymentMode;
                      if (nextMode === "split" && paymentMode !== "split") {
                        const half = Math.floor(grandTotal / 2);
                        setCashSplitInput(half > 0 ? String(half) : "");
                        setOnlineSplitInput(
                          grandTotal - half > 0
                            ? String(roundCurrency(grandTotal - half))
                            : ""
                        );
                      }
                      setPaymentMode(nextMode);
                    }}
                    className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {PAYMENT_MODE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {paymentMode === "split" && (
                  <div className="grid grid-cols-2 gap-2 rounded-lg border border-indigo-200 bg-indigo-50/50 p-2.5">
                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold text-slate-700">
                        Cash (₹)
                      </label>
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        value={cashSplitInput}
                        onChange={(e) => setCashSplitInput(e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold text-slate-700">
                        Online (₹)
                      </label>
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        value={onlineSplitInput}
                        onChange={(e) => setOnlineSplitInput(e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Late Fee (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={lateFeeInput}
                      onChange={(e) => setLateFeeInput(e.target.value)}
                      className="block w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      GST (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={gstInput}
                      onChange={(e) => setGstInput(e.target.value)}
                      className="block w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Physical Slip No.{" "}
                    {feeConfig.requirePhysicalSlipNo && (
                      <span className="text-rose-600">*</span>
                    )}
                  </label>
                  <input
                    required={feeConfig.requirePhysicalSlipNo}
                    value={physicalSlipNo}
                    onChange={(e) =>
                      setPhysicalSlipNo(e.target.value.toUpperCase())
                    }
                    placeholder="e.g. E2430"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Installment Label
                  </label>
                  <input
                    value={installmentLabel}
                    onChange={(e) => setInstallmentLabel(e.target.value)}
                    placeholder="e.g. Q1 / 1st Installment"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    required
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Reference / UTR / Cheque No
                  </label>
                  <input
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    placeholder="Optional"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Remarks
                  </label>
                  <input
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Optional note on receipt"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isCollecting || totalPayingNow <= 0}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isCollecting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Generating Receipt...</span>
                  </>
                ) : (
                  <span>Collect Fee &amp; Generate Receipt</span>
                )}
              </button>
            </form>
          </div>

          {/* Recent Receipts for Selected Student */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Receipts ({ledger.transactions.length})
              </h3>
            </div>
            {ledger.transactions.length === 0 ? (
              <p className="px-5 py-6 text-center text-xs text-slate-500">
                No receipts issued for this student in the active session yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5">Receipt No</th>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Mode</th>
                      <th className="px-3 py-2.5 text-right">Amount</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-5 py-2.5 text-right">Reprint</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ledger.transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="px-5 py-2.5 font-mono font-semibold text-slate-900">
                          {tx.receipt_no}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">
                          {formatShortDate(tx.payment_date)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">
                          {formatPaymentMode(tx.payment_mode)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">
                          {formatINR(tx.total_amount)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              tx.status === "cancelled"
                                ? "border-red-200 bg-red-50 text-red-700"
                                : "border-emerald-200 bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {tx.status}
                          </span>
                        </td>
                        <td className="px-5 py-2.5 text-right">
                          <Link
                            href={`/dashboard/fees/receipt/${tx.id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>Print</span>
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* Instant Success Modal */}
      {success && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="bg-emerald-700 px-6 py-5 text-white">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-6 w-6" />
                <div>
                  <h3 className="text-lg font-bold">Payment Collected!</h3>
                  <p className="text-xs text-emerald-100">
                    Receipt generated atomically.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-4 p-6">
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <dt className="text-xs text-slate-500">Receipt No</dt>
                  <dd className="mt-0.5 font-mono font-bold text-slate-900">
                    {success.receipt_no}
                  </dd>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <dt className="text-xs text-emerald-700">Amount Paid</dt>
                  <dd className="mt-0.5 font-mono text-lg font-bold text-emerald-900">
                    {formatINR(success.total_amount)}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-col gap-2">
                <Link
                  href={`/dashboard/fees/receipt/${success.transaction_id}`}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  <Printer className="h-4 w-4" />
                  <span>Print / Save PDF Receipt</span>
                </Link>

                <a
                  href={buildReceiptWhatsAppUrl({
                    phone: success.phone,
                    schoolName: school.name,
                    studentName: success.student_name,
                    admissionNo: success.admission_no,
                    receiptNo: success.receipt_no,
                    amount: success.total_amount,
                    paymentDate: success.payment_date,
                    paymentMode: success.payment_mode,
                    receiptUrl:
                      typeof window !== "undefined"
                        ? `${window.location.origin}/dashboard/fees/receipt/${success.transaction_id}`
                        : undefined,
                  })}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#15803D]"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  <span>Share on WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={() => setSuccess(null)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Collect Next
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
