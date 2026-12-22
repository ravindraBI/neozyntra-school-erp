"use client";

import { useCallback, useEffect, useState } from "react";
import useSWR from "swr";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Coffee,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatTime12h, formatTimeHHMM } from "@/lib/timetable/helpers";
import type { SchoolPeriodRecord } from "@/types/timetable";

interface BellScheduleTabProps {
  onPeriodsChanged?: () => void;
}

export function BellScheduleTab({ onPeriodsChanged }: BellScheduleTabProps) {
  const { profile } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const [periods, setPeriods] = useState<SchoolPeriodRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSeeding, setIsSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SchoolPeriodRecord | null>(null);
  const [form, setForm] = useState({
    wing: "All",
    period_number: "1",
    name: "",
    start_time: "08:00",
    end_time: "08:40",
    is_break: false,
    is_active: true,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    data: swrPeriods,
    error: swrError,
    isLoading: swrLoading,
    mutate: mutatePeriods,
  } = useSWR<{ periods?: SchoolPeriodRecord[] }>("/api/school/periods");

  useEffect(() => {
    setIsLoading(swrLoading && !swrPeriods);
  }, [swrLoading, swrPeriods]);

  useEffect(() => {
    if (swrError) {
      setError(swrError instanceof Error ? swrError.message : "Failed to load bell schedule.");
    }
  }, [swrError]);

  useEffect(() => {
    if (swrPeriods?.periods) {
      setError(null);
      setPeriods(swrPeriods.periods);
    }
  }, [swrPeriods]);

  const loadPeriods = useCallback(async () => {
    await mutatePeriods();
  }, [mutatePeriods]);

  function openCreate() {
    const nextNum =
      periods.length > 0
        ? Math.max(...periods.map((p) => p.period_number)) + 1
        : 1;
    setEditing(null);
    setForm({
      wing: "All",
      period_number: String(nextNum),
      name: `Period ${nextNum}`,
      start_time: "08:00",
      end_time: "08:40",
      is_break: false,
      is_active: true,
    });
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(p: SchoolPeriodRecord) {
    setEditing(p);
    setForm({
      wing: p.wing,
      period_number: String(p.period_number),
      name: p.name,
      start_time: formatTimeHHMM(p.start_time),
      end_time: formatTimeHHMM(p.end_time),
      is_break: p.is_break,
      is_active: p.is_active,
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSeed() {
    if (!isAdmin) return;
    setIsSeeding(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/school/periods/seed", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        inserted?: number;
        skipped?: number;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to seed standard schedule.");
        return;
      }
      setNotice(
        data.message ||
          `Seeded ${data.inserted ?? 0} period(s) (${data.skipped ?? 0} already existed).`
      );
      await loadPeriods();
      onPeriodsChanged?.();
    } finally {
      setIsSeeding(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setIsSaving(true);
    try {
      const payload = {
        wing: form.wing.trim() || "All",
        period_number: Number(form.period_number),
        name: form.name.trim(),
        start_time: form.start_time,
        end_time: form.end_time,
        is_break: form.is_break,
        is_active: form.is_active,
      };
      const url = editing
        ? `/api/school/periods/${editing.id}`
        : "/api/school/periods";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFormError(data.error || `Failed to save period (HTTP ${res.status}).`);
        return;
      }
      setModalOpen(false);
      setNotice(editing ? "Period updated." : "Period saved.");
      await loadPeriods();
      onPeriodsChanged?.();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(period: SchoolPeriodRecord) {
    if (!isAdmin) return;
    if (
      !window.confirm(
        `Delete "${period.name}"? Any timetable entries using this period will also be removed.`
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/school/periods/${period.id}`, {
      method: "DELETE",
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Failed to delete period.");
      return;
    }
    setNotice(`Deleted "${period.name}".`);
    await loadPeriods();
    onPeriodsChanged?.();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            School Bell Schedule (Periods)
          </h2>
          <p className="text-xs text-slate-500">
            Configure daily teaching periods and breaks used by the Master
            Timetable and Live Period Grid.
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleSeed()}
              disabled={isSeeding}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-50 sm:text-sm"
            >
              {isSeeding ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>+ Seed Standard 8-Period Schedule</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              <span>Add Period</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 sm:text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 sm:text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            <span>Loading bell schedule...</span>
          </div>
        ) : periods.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <Clock className="h-8 w-8 text-slate-300" />
            <div>
              <p className="text-sm font-semibold text-slate-700">
                No periods configured yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Click &ldquo;+ Seed Standard 8-Period Schedule&rdquo; to set up
                08:00 AM – 01:50 PM with Lunch Break in 1 click.
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Wing</th>
                  <th className="px-4 py-3">Timing</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {periods.map((p) => (
                  <tr
                    key={p.id}
                    className={
                      p.is_break ? "bg-amber-50/60" : "hover:bg-slate-50"
                    }
                  >
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-600">
                      #{p.period_number}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      <span className="inline-flex items-center gap-1.5">
                        {p.is_break && (
                          <Coffee className="h-4 w-4 text-amber-600" />
                        )}
                        {p.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{p.wing}</td>
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-800">
                      {formatTime12h(p.start_time)} – {formatTime12h(p.end_time)}
                    </td>
                    <td className="px-4 py-3">
                      {p.is_break ? (
                        <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          Break
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                          Teaching
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          p.is_active
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {p.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            title="Edit period"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(p)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                            title="Delete period"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? "Edit Period" : "Add Period"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Order / Slot No.
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    required
                    value={form.period_number}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, period_number: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Wing
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={form.wing}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, wing: e.target.value }))
                    }
                    placeholder="All"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Period Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={form.name}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, name: e.target.value }))
                  }
                  placeholder="Period 1 or Lunch Break"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Start Time
                  </label>
                  <input
                    type="time"
                    required
                    value={form.start_time}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, start_time: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    End Time
                  </label>
                  <input
                    type="time"
                    required
                    value={form.end_time}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, end_time: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-6 text-sm">
                <label className="inline-flex items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.is_break}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, is_break: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Break / Lunch Slot</span>
                </label>
                <label className="inline-flex items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, is_active: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Active</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Period</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
