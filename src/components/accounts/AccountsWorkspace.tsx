"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Download,
  IndianRupee,
  Loader2,
  Lock,
  Plus,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { TableSkeletonRows } from "@/components/ui/AsyncStates";
import { formatShortDate } from "@/components/super-admin/helpers";
import { getTodayIstString } from "@/lib/attendance/format";
import { formatINR } from "@/lib/fees/calc";
import { addDaysToDateString } from "@/lib/super-admin/validation";
import {
  ACCOUNT_CATEGORIES,
  type AccountLedgerItem,
} from "@/types/sprint4b";

interface AccountsData {
  from: string;
  to: string;
  entries: AccountLedgerItem[];
  summary: {
    totalIncome: number;
    totalExpenses: number;
    netBalance: number;
    cashInHand: number;
    bankUpiBalance: number;
  };
  dailySeries: { date: string; label: string; income: number; expense: number }[];
}

export function AccountsWorkspace() {
  const { activeSessionId, profile } = useSchoolContext();
  const canAccess =
    profile.role === "school_admin" || profile.role === "accountant";

  const today = getTodayIstString();
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [typeFilter, setTypeFilter] = useState("all");
  const [modeFilter, setModeFilter] = useState("all");

  const [data, setData] = useState<AccountsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    txn_type: "expense" as "income" | "expense",
    txn_date: today,
    category: "Electricity",
    title: "",
    amount: "",
    payment_mode: "cash",
    party_name: "",
    reference_no: "",
    remarks: "",
  });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const loadAccounts = useCallback(async () => {
    if (!canAccess) return;
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ from, to });
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (modeFilter !== "all") params.set("mode", modeFilter);
      const res = await fetch(`/api/school/accounts?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as Partial<
        AccountsData & { error?: string }
      >;
      if (!res.ok || !json.entries) {
        setError(json.error || "Failed to load cashbook.");
        return;
      }
      setData(json as AccountsData);
    } finally {
      setIsLoading(false);
    }
  }, [from, to, typeFilter, modeFilter, canAccess]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  function applyQuickRange(kind: "today" | "week" | "month") {
    const t = getTodayIstString();
    if (kind === "today") {
      setFrom(t);
      setTo(t);
    } else if (kind === "week") {
      setFrom(addDaysToDateString(t, -6));
      setTo(t);
    } else {
      setFrom(`${t.slice(0, 7)}-01`);
      setTo(t);
    }
  }

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/school/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          ...form,
          amount: Number(form.amount),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save transaction.");
        return;
      }
      setModalOpen(false);
      setForm((f) => ({
        ...f,
        title: "",
        amount: "",
        party_name: "",
        reference_no: "",
        remarks: "",
      }));
      setNotice("Cashbook entry saved.");
      await loadAccounts();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCancel(item: AccountLedgerItem) {
    const reason = window.prompt(`Reason to cancel "${item.title}":`);
    if (!reason || reason.trim().length < 3) return;
    const res = await fetch(`/api/school/accounts/${item.id}/cancel`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reason.trim() }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(json.error || "Failed to cancel entry.");
      return;
    }
    setNotice("Entry cancelled.");
    await loadAccounts();
  }

  async function handleExportXlsx() {
    if (!data || data.entries.length === 0) return;
    setIsExporting(true);
    try {
      const XLSX = await import("xlsx");
      const rows = data.entries.map((e) => ({
        Date: e.txn_date,
        Source: e.source === "fee_receipt" ? "Auto: Fee Receipt" : "Manual",
        Type: e.txn_type.toUpperCase(),
        Category: e.category,
        Title: e.title,
        Party: e.party_name ?? "",
        Mode: e.payment_mode,
        "Ref No": e.reference_no ?? "",
        Amount: e.amount,
        Status: e.status,
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Cashbook");
      XLSX.writeFile(wb, `Cashbook_${from}_to_${to}.xlsx`);
    } finally {
      setIsExporting(false);
    }
  }

  if (!canAccess) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <Lock className="mb-2 h-5 w-5 text-amber-600" />
        <p className="text-sm font-semibold">Access Restricted</p>
        <p className="mt-1 text-xs">
          Daily Accounts &amp; Cashbook is restricted to School Admin and
          Accountant accounts.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Daily Accounts &amp; Cashbook
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Fee receipts sync automatically as income with zero double-entry.
            Track expenses, salaries &amp; cash in hand.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isExporting || !data || data.entries.length === 0}
            onClick={() => void handleExportXlsx()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:border-[#2C2C30] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:hover:border-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <Download className="h-3.5 w-3.5" /> Export Cashbook (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm"
          >
            <Plus className="h-4 w-4" /> Add Income / Expense
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="erp-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => applyQuickRange("today")}
            className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-800 transition hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700 dark:bg-[#1A1A1A] dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => applyQuickRange("week")}
            className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-800 transition hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700 dark:bg-[#1A1A1A] dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            This Week
          </button>
          <button
            type="button"
            onClick={() => applyQuickRange("month")}
            className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-800 transition hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700 dark:bg-[#1A1A1A] dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            This Month
          </button>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium"
          />
        </div>

        <div className="flex gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold"
          >
            <option value="all">All Types</option>
            <option value="income">Income Only</option>
            <option value="expense">Expense Only</option>
          </select>
          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold"
          >
            <option value="all">All Modes</option>
            <option value="cash">Cash</option>
            <option value="digital">Digital / Bank</option>
          </select>
        </div>
      </div>

      {/* 4 Bento KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="erp-card rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Income
            </span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-emerald-700">
            {formatINR(data?.summary.totalIncome ?? 0)}
          </p>
        </div>

        <div className="erp-card rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Expenses
            </span>
            <TrendingDown className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-rose-600">
            {formatINR(data?.summary.totalExpenses ?? 0)}
          </p>
        </div>

        <div className="erp-card rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Net Balance
            </span>
            <IndianRupee className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900">
            {formatINR(data?.summary.netBalance ?? 0)}
          </p>
        </div>

        <div className="erp-card rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Cash vs Digital Split
            </span>
            <Wallet className="h-4 w-4 text-violet-600" />
          </div>
          <div className="mt-2 space-y-0.5 text-xs font-semibold tabular-nums">
            <p className="text-slate-800">
              Cash: {formatINR(data?.summary.cashInHand ?? 0)}
            </p>
            <p className="text-indigo-700">
              Bank/UPI: {formatINR(data?.summary.bankUpiBalance ?? 0)}
            </p>
          </div>
        </div>
      </div>

      {/* Income vs Expense Chart */}
      {data && data.dailySeries.length > 0 && mounted && (
        <div className="erp-card rounded-2xl p-5">
          <h2 className="mb-3 text-sm font-bold text-slate-900">
            Daily Income vs Expense
          </h2>
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.dailySeries}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E2E8F0"
                />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 11 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 11 }}
                />
                <Tooltip
                  formatter={(v) => formatINR(Number(v ?? 0))}
                  contentStyle={{
                    backgroundColor: "#0B1120",
                    border: "1px solid #334155",
                    borderRadius: "10px",
                    color: "#FFFFFF",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="income" fill="#10B981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" fill="#F43F5E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      {/* Unified Cashbook Table */}
      <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
        <div className="sidebar-scroll max-h-[65vh] overflow-auto">
          <table className="min-w-full divide-y divide-[var(--border)] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-[0.05em] text-[#52525B] shadow-[0_1px_0_var(--border)] dark:bg-[#171717] dark:text-[#A1A1AA]">
              <tr className="lg:divide-x lg:divide-[var(--border)]/60">
                <th className="px-4 py-3">Date</th>
                <th className="px-3 py-3">Source</th>
                <th className="px-3 py-3">Category &amp; Particulars</th>
                <th className="px-3 py-3">Mode</th>
                <th className="px-3 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
              {isLoading ? (
                <TableSkeletonRows rows={8} cols={6} />
              ) : !data || data.entries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center text-xs text-[#737373] dark:text-[#A1A1AA]">
                    No transactions found in this date range.
                  </td>
                </tr>
              ) : (
                data.entries.map((row) => (
                  <tr
                    key={row.id}
                    className={
                      row.status === "cancelled"
                        ? "bg-slate-50/70 opacity-60"
                        : "hover:bg-slate-50"
                    }
                  >
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">
                      {formatShortDate(row.txn_date)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {row.source === "fee_receipt" ? (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                          Auto: Fee Receipt
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                          Manual
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{row.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {row.category}
                        {row.party_name ? ` · ${row.party_name}` : ""}
                        {row.status === "cancelled" ? " · CANCELLED" : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 uppercase text-slate-600">
                      {row.payment_mode.replace("_", " ")}
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-3 text-right font-mono font-bold tabular-nums ${
                        row.txn_type === "income"
                          ? "text-emerald-700"
                          : "text-rose-600"
                      }`}
                    >
                      {row.txn_type === "income" ? "+" : "-"}
                      {formatINR(row.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {row.source === "fee_receipt" && row.receipt_id ? (
                        <Link
                          href={`/dashboard/fees/receipt/${row.receipt_id}`}
                          className="font-semibold text-indigo-600 hover:underline"
                        >
                          Receipt
                        </Link>
                      ) : row.status === "completed" ? (
                        <button
                          type="button"
                          onClick={() => void handleCancel(row)}
                          className="inline-flex items-center gap-1 font-semibold text-rose-600 hover:underline"
                        >
                          <Ban className="h-3 w-3" /> Cancel
                        </button>
                      ) : (
                        <span className="text-slate-400">Cancelled</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
              </tbody>
            </table>
        </div>
      </div>

      {/* Add Income / Expense Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                Add Manual Entry
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleSave(e)}
              className="space-y-3.5 p-5 text-xs"
            >
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                {(["expense", "income"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, txn_type: t }))}
                    className={`rounded-lg py-1.5 font-bold capitalize transition ${
                      form.txn_type === t
                        ? t === "income"
                          ? "bg-emerald-600 text-white"
                          : "bg-rose-600 text-white"
                        : "text-slate-600"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={form.txn_date}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, txn_date: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Category
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, category: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    {ACCOUNT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Title / Description
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, title: e.target.value }))
                  }
                  placeholder="e.g. Monthly electricity bill"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={form.amount}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, amount: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Payment Mode
                  </label>
                  <select
                    value={form.payment_mode}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, payment_mode: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cheque">Cheque</option>
                    <option value="card">Card</option>
                    <option value="online">Online</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Party / Vendor (Opt)
                  </label>
                  <input
                    type="text"
                    value={form.party_name}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, party_name: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Ref / Bill No (Opt)
                  </label>
                  <input
                    type="text"
                    value={form.reference_no}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, reference_no: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1120] px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
