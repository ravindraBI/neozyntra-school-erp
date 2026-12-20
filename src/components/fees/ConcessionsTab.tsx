"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Percent,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatINR } from "@/lib/fees/calc";
import type {
  ConcessionType,
  FeeConcessionItem,
  FeeHeadRecord,
} from "@/types/fees";

interface StudentPickerItem {
  id: string;
  full_name: string;
  admission_no: string;
  class_name: string | null;
  class_section: string | null;
}

const REASON_PRESETS = [
  "Sibling Discount",
  "RTE 100% Exemption",
  "Staff Ward",
  "Merit Scholarship",
] as const;

export function ConcessionsTab() {
  const { activeSessionId, activeSession } = useSchoolContext();

  const [concessions, setConcessions] = useState<FeeConcessionItem[]>([]);
  const [heads, setHeads] = useState<FeeHeadRecord[]>([]);
  const [studentQuery, setStudentQuery] = useState("");
  const [studentOptions, setStudentOptions] = useState<StudentPickerItem[]>([]);

  const [studentId, setStudentId] = useState("");
  const [feeHeadId, setFeeHeadId] = useState("");
  const [concessionType, setConcessionType] =
    useState<ConcessionType>("percentage");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [applyToUnpaidDues, setApplyToUnpaidDues] = useState(true);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const qs = activeSessionId
        ? `?sessionId=${encodeURIComponent(activeSessionId)}`
        : "";
      const [concRes, headRes] = await Promise.all([
        fetch(`/api/school/fees/concessions${qs}`, { cache: "no-store" }),
        fetch("/api/school/fees/heads", { cache: "no-store" }),
      ]);
      const concData = (await concRes.json().catch(() => ({}))) as {
        concessions?: FeeConcessionItem[];
        error?: string;
      };
      const headData = (await headRes.json().catch(() => ({}))) as {
        heads?: FeeHeadRecord[];
      };
      if (!concRes.ok) {
        setError(concData.error || "Failed to load concessions.");
        return;
      }
      setConcessions(concData.concessions ?? []);
      setHeads((headData.heads ?? []).filter((h) => h.is_active));
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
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
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [studentQuery, activeSessionId]);

  async function handleGrant(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setIsSaving(true);
    try {
      const res = await fetch("/api/school/fees/concessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          student_id: studentId,
          fee_head_id: feeHeadId || null,
          concession_type: concessionType,
          value: Number(value),
          reason: reason.trim(),
          is_active: true,
          applyToUnpaidDues,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        recalculatedDues?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to grant concession.");
        return;
      }
      setStudentId("");
      setValue("");
      setReason("");
      const recalcText = applyToUnpaidDues
        ? ` Updated ${data.recalculatedDues ?? 0} unpaid due(s).`
        : "";
      setNotice(`Concession saved successfully.${recalcText}`);
      await loadData();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleToggle(item: FeeConcessionItem) {
    setError(null);
    setNotice(null);
    setTogglingId(item.id);
    try {
      const res = await fetch(`/api/school/fees/concessions/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_active: !item.is_active,
          applyToUnpaidDues: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        recalculatedDues?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to update concession.");
        return;
      }
      setNotice(
        `Concession ${!item.is_active ? "activated" : "deactivated"} (updated ${
          data.recalculatedDues ?? 0
        } unpaid due(s)).`
      );
      await loadData();
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete(item: FeeConcessionItem) {
    if (!window.confirm(`Delete concession for ${item.student_name}?`)) return;
    setError(null);
    setNotice(null);
    const res = await fetch(
      `/api/school/fees/concessions/${item.id}?applyToUnpaidDues=true`,
      { method: "DELETE" }
    );
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Failed to delete concession.");
      return;
    }
    setNotice("Concession removed and unpaid dues recalculated.");
    await loadData();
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

      {/* Grant Concession Form */}
      <form
        onSubmit={handleGrant}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Grant Fee Concession ({activeSession?.name ?? "Session"})
          </h2>
          <p className="text-xs text-slate-500">
            Assign fixed (₹) or percentage (%) discounts for a student.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Search &amp; Select Student *
            </label>
            <input
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
              placeholder="Search name, admission no, phone..."
              className="mb-1.5 block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
            <select
              required
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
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
              Applies To Fee Head
            </label>
            <select
              value={feeHeadId}
              onChange={(e) => setFeeHeadId(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All Fee Heads</option>
              {heads.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Type
              </label>
              <select
                value={concessionType}
                onChange={(e) =>
                  setConcessionType(e.target.value as ConcessionType)
                }
                className="block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
              >
                <option value="percentage">%</option>
                <option value="fixed">₹ Fixed</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Value *
              </label>
              <input
                required
                type="number"
                min={0.01}
                max={concessionType === "percentage" ? 100 : undefined}
                step="0.01"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={concessionType === "percentage" ? "10" : "500"}
                className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-medium text-slate-700">
              Reason *
            </label>
            {REASON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setReason(preset);
                  if (preset === "RTE 100% Exemption") {
                    setConcessionType("percentage");
                    setValue("100");
                  }
                }}
                className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
              >
                {preset}
              </button>
            ))}
          </div>
          <input
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Sibling Discount 10%"
            className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={applyToUnpaidDues}
              onChange={(e) => setApplyToUnpaidDues(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <span>Apply immediately to existing unpaid dues</span>
          </label>

          <button
            type="submit"
            disabled={isSaving || !studentId}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>Save Concession</span>
          </button>
        </div>
      </form>

      {/* Active Concessions Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Granted Concessions ({concessions.length})
          </h2>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-sm text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Loading concessions...
          </div>
        ) : concessions.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No fee concessions granted in this session yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-3">Student</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Fee Head</th>
                  <th className="px-4 py-3">Discount</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {concessions.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3">
                      <p className="font-semibold text-slate-900">
                        {c.student_name}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400">
                        {c.admission_no}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {c.class_label}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {c.fee_head_name ?? "All Heads"}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800">
                        {c.concession_type === "percentage" && (
                          <Percent className="h-3 w-3" />
                        )}
                        {c.concession_type === "percentage"
                          ? `${c.value}%`
                          : formatINR(c.value)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {c.reason}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          c.is_active
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-slate-100 text-slate-500"
                        }`}
                      >
                        {c.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggle(c)}
                          disabled={togglingId === c.id}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {togglingId === c.id
                            ? "..."
                            : c.is_active
                              ? "Deactivate"
                              : "Activate"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(c)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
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
