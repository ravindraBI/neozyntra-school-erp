"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Loader2,
  Plus,
  Receipt,
  Search,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { BILLING_PERIOD_PRESETS, formatINR } from "@/lib/fees/calc";
import { formatShortDate } from "@/components/super-admin/helpers";
import type {
  FeeHeadRecord,
  FeesSummaryStats,
  StudentFeeDueItem,
} from "@/types/fees";

interface ClassOption {
  id: string;
  name: string;
  section: string;
}

interface StudentPickerItem {
  id: string;
  full_name: string;
  admission_no: string;
  class_name: string | null;
  class_section: string | null;
}

function getDueStatusStyle(status: string) {
  switch (status) {
    case "paid":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "partial":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "waived":
      return "border-slate-200 bg-slate-100 text-slate-600";
    default:
      return "border-rose-200 bg-rose-50 text-rose-700";
  }
}

export function GenerateDuesTab({
  onDuesChanged,
}: {
  onDuesChanged: () => void;
}) {
  const { activeSessionId, activeSession } = useSchoolContext();

  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [heads, setHeads] = useState<FeeHeadRecord[]>([]);
  const [dues, setDues] = useState<StudentFeeDueItem[]>([]);
  const [billingPeriods, setBillingPeriods] = useState<string[]>([]);
  const [summary, setSummary] = useState<FeesSummaryStats | null>(null);

  // Generator form
  const [billingPeriod, setBillingPeriod] = useState("Apr 2026");
  const [dueDate, setDueDate] = useState("2026-04-10");
  const [selectedHeadId, setSelectedHeadId] = useState("");
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);

  const [preview, setPreview] = useState<{
    affectedStudentsCount: number;
    toGenerateCount: number;
    skippedExistingCount: number;
    projectedNetAmount: number;
  } | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // Filters
  const [filterClass, setFilterClass] = useState("all");
  const [filterPeriod, setFilterPeriod] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [isLoadingDues, setIsLoadingDues] = useState(true);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Custom Due Modal
  const [customOpen, setCustomOpen] = useState(false);
  const [studentQuery, setStudentQuery] = useState("");
  const [studentOptions, setStudentOptions] = useState<StudentPickerItem[]>([]);
  const [customStudentId, setCustomStudentId] = useState("");
  const [customHeadId, setCustomHeadId] = useState("");
  const [customPeriod, setCustomPeriod] = useState("Apr 2026");
  const [customDueDate, setCustomDueDate] = useState("2026-04-10");
  const [customBase, setCustomBase] = useState("");
  const [customConcession, setCustomConcession] = useState("0");
  const [customRemarks, setCustomRemarks] = useState("");
  const [isSavingCustom, setIsSavingCustom] = useState(false);

  const loadMeta = useCallback(async () => {
    const qs = activeSessionId
      ? `?sessionId=${encodeURIComponent(activeSessionId)}`
      : "";
    const [clsRes, headRes] = await Promise.all([
      fetch(`/api/school/classes${qs}`, { cache: "no-store" }),
      fetch("/api/school/fees/heads", { cache: "no-store" }),
    ]);
    const clsData = (await clsRes.json().catch(() => ({}))) as {
      classes?: (ClassOption & { is_active?: boolean })[];
    };
    const headData = (await headRes.json().catch(() => ({}))) as {
      heads?: FeeHeadRecord[];
    };
    setClasses((clsData.classes ?? []).filter((c) => c.is_active !== false));
    const hList = (headData.heads ?? []).filter((h) => h.is_active);
    setHeads(hList);
    setCustomHeadId((prev) => prev || hList[0]?.id || "");
  }, [activeSessionId]);

  const loadDues = useCallback(async () => {
    setIsLoadingDues(true);
    try {
      const params = new URLSearchParams();
      if (activeSessionId) params.set("sessionId", activeSessionId);
      if (filterClass !== "all") params.set("classId", filterClass);
      if (filterPeriod !== "all") params.set("billingPeriod", filterPeriod);
      if (filterStatus !== "all") params.set("status", filterStatus);
      if (search.trim()) params.set("search", search.trim());

      const res = await fetch(`/api/school/fees/dues?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as {
        dues?: StudentFeeDueItem[];
        billingPeriods?: string[];
        summary?: FeesSummaryStats;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to load fee dues.");
        return;
      }
      setDues(data.dues ?? []);
      setBillingPeriods(data.billingPeriods ?? []);
      setSummary(data.summary ?? null);
    } finally {
      setIsLoadingDues(false);
    }
  }, [activeSessionId, filterClass, filterPeriod, filterStatus, search]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    void loadDues();
  }, [loadDues]);

  // Student search for custom due modal
  useEffect(() => {
    if (!customOpen) return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      const params = new URLSearchParams({ status: "active", pageSize: "20" });
      if (activeSessionId) params.set("sessionId", activeSessionId);
      if (studentQuery.trim()) params.set("search", studentQuery.trim());
      const res = await fetch(`/api/school/students?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok || cancelled) return;
      const data = (await res.json()) as { students?: StudentPickerItem[] };
      if (!cancelled) setStudentOptions(data.students ?? []);
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [customOpen, studentQuery, activeSessionId]);

  async function handlePreview() {
    setError(null);
    setNotice(null);
    setIsPreviewing(true);
    try {
      const res = await fetch("/api/school/fees/dues/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          billing_period: billingPeriod.trim(),
          due_date: dueDate,
          fee_head_id: selectedHeadId || undefined,
          class_ids: selectedClassIds,
          previewOnly: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        affectedStudentsCount?: number;
        toGenerateCount?: number;
        skippedExistingCount?: number;
        projectedNetAmount?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to preview fee generation.");
        return;
      }
      setPreview({
        affectedStudentsCount: data.affectedStudentsCount ?? 0,
        toGenerateCount: data.toGenerateCount ?? 0,
        skippedExistingCount: data.skippedExistingCount ?? 0,
        projectedNetAmount: data.projectedNetAmount ?? 0,
      });
    } finally {
      setIsPreviewing(false);
    }
  }

  async function handleGenerate() {
    setError(null);
    setNotice(null);
    setIsGenerating(true);
    try {
      const res = await fetch("/api/school/fees/dues/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          billing_period: billingPeriod.trim(),
          due_date: dueDate,
          fee_head_id: selectedHeadId || undefined,
          class_ids: selectedClassIds,
          previewOnly: false,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        generatedCount?: number;
        skippedExistingCount?: number;
        totalNetAmount?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to generate fee dues.");
        return;
      }
      setPreview(null);
      setNotice(
        `Billing complete for "${billingPeriod.trim()}" — ${data.generatedCount ?? 0} generated, ${data.skippedExistingCount ?? 0} already existed (Total new demand: ${formatINR(data.totalNetAmount ?? 0)}).`
      );
      await loadDues();
      onDuesChanged();
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleSaveCustomDue(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setIsSavingCustom(true);
    try {
      const res = await fetch("/api/school/fees/dues/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          student_id: customStudentId,
          fee_head_id: customHeadId,
          billing_period: customPeriod.trim(),
          due_date: customDueDate,
          base_amount: Number(customBase),
          concession_amount: Number(customConcession || 0),
          remarks: customRemarks.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to add custom due.");
        return;
      }
      setCustomOpen(false);
      setCustomStudentId("");
      setCustomBase("");
      setCustomConcession("0");
      setCustomRemarks("");
      setNotice("Custom fee due added.");
      await loadDues();
      onDuesChanged();
    } finally {
      setIsSavingCustom(false);
    }
  }

  return (
    <div className="space-y-6">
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

      {/* Bulk Billing Wizard */}
      <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              1-Click Bulk Fee Due Generator ({activeSession?.name ?? "Session"})
            </h2>
            <p className="text-xs text-slate-500">
              Automatically applies active concessions &amp; prevents duplicate
              bills on re-runs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCustomOpen(true)}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Custom / Arrears Due</span>
          </button>
        </div>

        {/* Billing Period Presets */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-700">
            Quick Billing Period Presets
          </label>
          <div className="flex flex-wrap gap-1.5">
            {BILLING_PERIOD_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setBillingPeriod(preset);
                  setPreview(null);
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  billingPeriod === preset
                    ? "bg-[#0F172A] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Billing Period *
            </label>
            <input
              value={billingPeriod}
              onChange={(e) => {
                setBillingPeriod(e.target.value);
                setPreview(null);
              }}
              placeholder="Apr 2026"
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Due Date *
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Fee Head Scope
            </label>
            <select
              value={selectedHeadId}
              onChange={(e) => {
                setSelectedHeadId(e.target.value);
                setPreview(null);
              }}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All Mandatory Structure Heads</option>
              {heads.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} {h.is_optional ? "(Optional)" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Target Classes */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-slate-700">
              Target Classes (none selected = All Active Classes)
            </label>
            {selectedClassIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedClassIds([]);
                  setPreview(null);
                }}
                className="text-[11px] font-semibold text-slate-600 hover:underline"
              >
                Clear (All Classes)
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {classes.map((c) => {
              const checked = selectedClassIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedClassIds((prev) =>
                      checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                    );
                    setPreview(null);
                  }}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    checked
                      ? "border-indigo-500 bg-indigo-50 text-indigo-800"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {c.name} - {c.section}
                </button>
              );
            })}
          </div>
        </div>

        {preview && (
          <div className="grid gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs sm:grid-cols-4">
            <div>
              <p className="text-indigo-700">Affected Students</p>
              <p className="mt-0.5 text-lg font-bold text-indigo-950">
                {preview.affectedStudentsCount}
              </p>
            </div>
            <div>
              <p className="text-indigo-700">New Dues to Generate</p>
              <p className="mt-0.5 text-lg font-bold text-emerald-700">
                {preview.toGenerateCount}
              </p>
            </div>
            <div>
              <p className="text-indigo-700">Already Existed (Skip)</p>
              <p className="mt-0.5 text-lg font-bold text-slate-700">
                {preview.skippedExistingCount}
              </p>
            </div>
            <div>
              <p className="text-indigo-700">Projected Net Total</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-indigo-950">
                {formatINR(preview.projectedNetAmount)}
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={handlePreview}
            disabled={isPreviewing || isGenerating || !activeSessionId}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {isPreviewing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
            <span>Preview Affected Students</span>
          </button>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating || isPreviewing || !activeSessionId}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {isGenerating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Receipt className="h-4 w-4" />
            )}
            <span>Generate Fee Dues</span>
          </button>
        </div>
      </section>

      {/* Summary Bar */}
      {summary && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Total Demand</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">
              {formatINR(summary.totalNetAmount)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Collected</p>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-700">
              {formatINR(summary.totalPaidAmount)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">
              Pending Balance ({summary.pendingCount} dues)
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-rose-700">
              {formatINR(summary.totalPendingAmount)}
            </p>
          </div>
        </div>
      )}

      {/* Generated Dues Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            <select
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - {c.section}
                </option>
              ))}
            </select>
            <select
              value={filterPeriod}
              onChange={(e) => setFilterPeriod(e.target.value)}
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Periods</option>
              {billingPeriods.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Statuses</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
              <option value="waived">Waived</option>
            </select>
          </div>
          <div className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student or adm no..."
              className="block w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-sm"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Student</th>
                <th className="px-3 py-3">Class</th>
                <th className="px-3 py-3">Fee Head</th>
                <th className="px-3 py-3">Period</th>
                <th className="px-3 py-3">Due Date</th>
                <th className="px-3 py-3 text-right">Base</th>
                <th className="px-3 py-3 text-right">Concession</th>
                <th className="px-3 py-3 text-right">Net</th>
                <th className="px-3 py-3 text-right">Balance</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {isLoadingDues ? (
                <tr>
                  <td colSpan={10} className="px-6 py-10 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                    Loading dues...
                  </td>
                </tr>
              ) : dues.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-10 text-center text-slate-500">
                    No generated fee dues match the current filter.
                  </td>
                </tr>
              ) : (
                dues.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">
                        {d.student_name}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400">
                        {d.admission_no}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-slate-700">{d.class_label}</td>
                    <td className="px-3 py-3 text-slate-800">
                      {d.fee_head_name}
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-700">
                      {d.billing_period}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                      {formatShortDate(d.due_date)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-700">
                      {formatINR(d.base_amount)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-emerald-700">
                      {d.concession_amount > 0
                        ? `-${formatINR(d.concession_amount)}`
                        : "—"}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold text-slate-900">
                      {formatINR(d.net_amount)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold text-rose-700">
                      {formatINR(d.balance_amount)}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${getDueStatusStyle(
                          d.status
                        )}`}
                      >
                        {d.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Custom Due Modal */}
      {customOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#0F172A] px-6 py-4 text-white">
              <h3 className="text-base font-semibold">
                Add Custom / Arrears Due
              </h3>
              <button
                type="button"
                onClick={() => setCustomOpen(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCustomDue} className="space-y-3.5 p-6">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Search &amp; Select Student *
                </label>
                <input
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                  placeholder="Type name or admission no..."
                  className="mb-1.5 block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <select
                  required
                  value={customStudentId}
                  onChange={(e) => setCustomStudentId(e.target.value)}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select student...</option>
                  {studentOptions.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.full_name} ({st.admission_no})
                      {st.class_name ? ` — ${st.class_name}-${st.class_section}` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Fee Head *
                </label>
                <select
                  required
                  value={customHeadId}
                  onChange={(e) => setCustomHeadId(e.target.value)}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {heads.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Billing Period *
                  </label>
                  <input
                    required
                    value={customPeriod}
                    onChange={(e) => setCustomPeriod(e.target.value)}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Due Date *
                  </label>
                  <input
                    required
                    type="date"
                    value={customDueDate}
                    onChange={(e) => setCustomDueDate(e.target.value)}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Base Amount (₹) *
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    step="0.01"
                    value={customBase}
                    onChange={(e) => setCustomBase(e.target.value)}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Concession (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={customConcession}
                    onChange={(e) => setCustomConcession(e.target.value)}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Remarks
                </label>
                <input
                  value={customRemarks}
                  onChange={(e) => setCustomRemarks(e.target.value)}
                  placeholder="Previous session balance / transport route"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setCustomOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingCustom}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-70"
                >
                  {isSavingCustom && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Add Due</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
