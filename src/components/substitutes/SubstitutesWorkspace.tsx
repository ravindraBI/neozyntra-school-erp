"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Loader2,
  Plus,
  Trash2,
  UserRoundCheck,
  UserX,
  X,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { getTodayIstString } from "@/lib/attendance/format";
import {
  buildSubstitutionWhatsAppUrl,
  formatTime12h,
  getDayName,
  getNextWorkingDayIso,
} from "@/lib/timetable/helpers";
import type {
  PlannerSlotItem,
  SubstitutionItem,
  SubstitutionPlannerResponse,
} from "@/types/timetable";

interface SubstitutesWorkspaceProps {
  initialDate?: string | null;
}

export function SubstitutesWorkspace({
  initialDate = null,
}: SubstitutesWorkspaceProps) {
  const { school, activeSessionId, activeSession, profile } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const [selectedDate, setSelectedDate] = useState<string>(
    () => initialDate || getTodayIstString()
  );
  const [data, setData] = useState<SubstitutionPlannerResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Selected free teacher per slot key
  const [selectedSubByKey, setSelectedSubByKey] = useState<
    Record<string, string>
  >({});
  const [assigningKey, setAssigningKey] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  // Manual substitution modal
  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    period_id: "",
    class_id: "",
    substitute_teacher_id: "",
    subject_id: "",
    reason: "",
  });
  const [manualError, setManualError] = useState<string | null>(null);
  const [isSavingManual, setIsSavingManual] = useState(false);

  const loadPlanner = useCallback(
    async (dateStr: string) => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ date: dateStr });
        if (activeSessionId) params.set("sessionId", activeSessionId);
        const res = await fetch(
          `/api/school/substitutions/planner?${params.toString()}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => ({}))) as Partial<
          SubstitutionPlannerResponse & { error?: string }
        >;
        if (!res.ok || !json.summary) {
          setError(json.error || "Failed to load substitutions planner.");
          return;
        }
        setData(json as SubstitutionPlannerResponse);
        const defaults: Record<string, string> = {};
        for (const slot of json.slots ?? []) {
          if (!slot.substitution && slot.freeTeachers.length > 0) {
            defaults[slot.key] = slot.freeTeachers[0].teacher_id;
          }
        }
        setSelectedSubByKey(defaults);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Network error.");
      } finally {
        setIsLoading(false);
      }
    },
    [activeSessionId]
  );

  useEffect(() => {
    void loadPlanner(selectedDate);
  }, [selectedDate, loadPlanner]);

  const manualOnlySubs = useMemo(() => {
    if (!data) return [];
    const slotSubIds = new Set(
      data.slots
        .map((s) => s.substitution?.id)
        .filter((id): id is string => Boolean(id))
    );
    return data.allSubstitutions.filter((sub) => !slotSubIds.has(sub.id));
  }, [data]);

  async function handleAssignProxy(slot: PlannerSlotItem) {
    if (!isAdmin) return;
    const subTeacherId = selectedSubByKey[slot.key];
    if (!subTeacherId) {
      setError("Please select a free teacher first.");
      return;
    }
    setAssigningKey(slot.key);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/school/substitutions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          substitution_date: selectedDate,
          period_id: slot.period_id,
          class_id: slot.class_id,
          timetable_entry_id: slot.timetable_entry_id,
          original_teacher_id: slot.original_teacher_id,
          substitute_teacher_id: subTeacherId,
          subject_id: slot.subject_id,
          reason: `Covering ${slot.original_teacher_name} (${slot.original_teacher_status.replace(
            "_",
            " "
          )})`,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || `Failed to assign proxy (HTTP ${res.status}).`);
        return;
      }
      setNotice(`Proxy assigned for ${slot.class_label} · ${slot.period_name}.`);
      await loadPlanner(selectedDate);
    } finally {
      setAssigningKey(null);
    }
  }

  async function handleRemoveSub(id: string) {
    if (!isAdmin) return;
    setRemovingId(id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/school/substitutions/${id}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to remove substitution.");
        return;
      }
      setNotice("Substitution removed.");
      await loadPlanner(selectedDate);
    } finally {
      setRemovingId(null);
    }
  }

  function openManualModal() {
    setManualForm({
      period_id: data?.periods[0]?.id ?? "",
      class_id: data?.classes[0]?.id ?? "",
      substitute_teacher_id: data?.teachers[0]?.id ?? "",
      subject_id: "",
      reason: "",
    });
    setManualError(null);
    setManualOpen(true);
  }

  async function handleManualSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setManualError(null);
    setIsSavingManual(true);
    try {
      const res = await fetch("/api/school/substitutions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          substitution_date: selectedDate,
          period_id: manualForm.period_id,
          class_id: manualForm.class_id,
          substitute_teacher_id: manualForm.substitute_teacher_id,
          subject_id: manualForm.subject_id || null,
          reason: manualForm.reason.trim() || "Manual substitution",
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setManualError(json.error || "Failed to assign substitution.");
        return;
      }
      setManualOpen(false);
      setNotice("Manual substitution assigned.");
      await loadPlanner(selectedDate);
    } finally {
      setIsSavingManual(false);
    }
  }

  function handleNotifyWhatsApp(sub: SubstitutionItem) {
    const url = buildSubstitutionWhatsAppUrl({
      phone: sub.substitute_teacher_phone,
      schoolName: school.name,
      teacherName: sub.substitute_teacher_name,
      classLabel: sub.class_label,
      roomNo: sub.room_no,
      periodName: sub.period_name,
      startTime: sub.start_time,
      endTime: sub.end_time,
      subjectName: sub.subject_name,
      date: sub.substitution_date,
    });
    if (!url) {
      setError(
        `No valid 10-digit mobile number found for ${sub.substitute_teacher_name}.`
      );
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Smart Substitutes Allocator
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Auto-detect absent teacher periods and assign lowest-load free
            teachers for{" "}
            <span className="font-semibold text-slate-700">
              {activeSession?.name ?? "Session"}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Substitution date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none"
          />
          {isAdmin && !data?.isSunday && (
            <button
              type="button"
              onClick={openManualModal}
              disabled={!data || data.periods.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-slate-800 disabled:opacity-50 sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              <span>+ Manual Substitution</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      {data && !data.isSunday && (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Absent / Leave Teachers
            </p>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
              {data.summary.absentTeacherCount}
            </p>
            <Link
              href="/dashboard/attendance?tab=staff"
              className="mt-1 inline-block text-xs font-semibold text-indigo-700 hover:underline"
            >
              Manage staff attendance →
            </Link>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Affected Periods
            </p>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
              {data.summary.totalAffectedPeriods}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {getDayName(data.dayOfWeek)} schedule
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
              Covered (Proxy Assigned)
            </p>
            <p className="mt-2 font-mono text-2xl font-bold text-emerald-800">
              {data.summary.coveredCount}
            </p>
            <p className="mt-1 text-xs text-emerald-700">Ready for classes</p>
          </div>

          <div
            className={`rounded-2xl border p-4 shadow-xs ${
              data.summary.uncoveredCount > 0
                ? "border-rose-300 bg-rose-50"
                : "border-slate-200 bg-white"
            }`}
          >
            <p
              className={`text-xs font-semibold uppercase tracking-wide ${
                data.summary.uncoveredCount > 0
                  ? "text-rose-700"
                  : "text-slate-500"
              }`}
            >
              Uncovered Alert
            </p>
            <p
              className={`mt-2 font-mono text-2xl font-bold ${
                data.summary.uncoveredCount > 0
                  ? "text-rose-800"
                  : "text-slate-900"
              }`}
            >
              {data.summary.uncoveredCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {data.summary.uncoveredCount > 0
                ? "Needs immediate proxy"
                : "All periods covered"}
            </p>
          </div>
        </section>
      )}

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

      {/* Content */}
      {isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-20 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
          <span>Analyzing absent teachers &amp; free slots...</span>
        </div>
      ) : data?.isSunday ? (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 p-6 text-center">
          <CalendarDays className="mx-auto h-9 w-9 text-sky-600" />
          <h2 className="mt-3 text-base font-semibold text-sky-950">
            Selected Date is Sunday (Holiday)
          </h2>
          <p className="mt-1 text-xs text-sky-800">
            Regular timetable substitutions are active Monday through Saturday.
          </p>
          <button
            type="button"
            onClick={() => setSelectedDate(getNextWorkingDayIso(selectedDate))}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Preview Next Working Day (Mon)
          </button>
        </div>
      ) : data ? (
        <div className="space-y-6">
          {/* Absent Teachers Chips */}
          {data.absentTeachers.length > 0 && (
            <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
                Marked Absent / On Leave Today ({data.absentTeachers.length})
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {data.absentTeachers.map((t) => (
                  <span
                    key={t.teacher_id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800"
                  >
                    <UserX className="h-3.5 w-3.5 text-rose-500" />
                    <span>{t.full_name}</span>
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-700">
                      {t.status.replace("_", " ")}
                    </span>
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Auto-Detected Proxy Queue */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Auto-Detected Proxy Queue
              </h2>
              <p className="text-xs text-slate-500">
                Dropdown lists only teachers who are present, free in that
                period, and sorted by lowest daily load.
              </p>
            </div>

            {data.slots.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
                <UserRoundCheck className="h-8 w-8 text-emerald-500" />
                <p className="text-sm font-semibold text-slate-800">
                  No uncovered periods for {selectedDate}
                </p>
                <p className="text-xs text-slate-500">
                  Either all teachers are present or absent teachers have no
                  classes scheduled on {getDayName(data.dayOfWeek)}.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.slots.map((slot) => {
                  const isCovered = slot.substitution !== null;
                  const chosen = selectedSubByKey[slot.key] ?? "";
                  const busyAssigning = assigningKey === slot.key;

                  return (
                    <div
                      key={slot.key}
                      className={`flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between ${
                        isCovered ? "bg-emerald-50/30" : "bg-rose-50/30"
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-[#0F172A] px-2 py-0.5 text-xs font-bold text-white">
                            {slot.period_name}
                          </span>
                          <span className="font-mono text-xs text-slate-500">
                            {formatTime12h(slot.start_time)} –{" "}
                            {formatTime12h(slot.end_time)}
                          </span>
                          <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-800 ring-1 ring-inset ring-indigo-200">
                            {slot.class_label}
                          </span>
                          {slot.room_no && (
                            <span className="text-xs text-slate-500">
                              Room {slot.room_no}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-slate-900">
                          {slot.subject_name}{" "}
                          <span className="font-normal text-slate-500">
                            — {slot.original_teacher_name} (
                            {slot.original_teacher_status.replace("_", " ")})
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isCovered && slot.substitution ? (
                          <>
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Proxy: {slot.substitution.substitute_teacher_name}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleNotifyWhatsApp(slot.substitution!)
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#15803D]"
                            >
                              <WhatsAppIcon className="h-3.5 w-3.5" />
                              <span>Notify Teacher on WhatsApp</span>
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                disabled={removingId === slot.substitution.id}
                                onClick={() =>
                                  void handleRemoveSub(slot.substitution!.id)
                                }
                                className="inline-flex items-center rounded-lg border border-slate-300 bg-white p-1.5 text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                                title="Remove substitution"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </>
                        ) : isAdmin ? (
                          <>
                            <select
                              value={chosen}
                              onChange={(e) =>
                                setSelectedSubByKey((prev) => ({
                                  ...prev,
                                  [slot.key]: e.target.value,
                                }))
                              }
                              disabled={slot.freeTeachers.length === 0}
                              className="min-w-[230px] rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none disabled:opacity-60"
                            >
                              {slot.freeTeachers.length === 0 ? (
                                <option value="">
                                  No free teachers in this period
                                </option>
                              ) : (
                                slot.freeTeachers.map((ft) => (
                                  <option
                                    key={ft.teacher_id}
                                    value={ft.teacher_id}
                                  >
                                    {ft.full_name} · {ft.daily_load} period
                                    {ft.daily_load === 1 ? "" : "s"} today
                                  </option>
                                ))
                              )}
                            </select>
                            <button
                              type="button"
                              disabled={!chosen || busyAssigning}
                              onClick={() => void handleAssignProxy(slot)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                            >
                              {busyAssigning && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              )}
                              <span>Assign Proxy</span>
                            </button>
                          </>
                        ) : (
                          <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-700">
                            Uncovered
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Manual / Ad-hoc Substitutions */}
          {manualOnlySubs.length > 0 && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="border-b border-slate-100 px-5 py-3.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Additional Manual Substitutions ({manualOnlySubs.length})
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {manualOnlySubs.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="text-sm">
                      <span className="font-bold text-slate-900">
                        {sub.period_name}
                      </span>{" "}
                      · <span className="font-semibold">{sub.class_label}</span>{" "}
                      {sub.subject_name ? `(${sub.subject_name})` : ""} —{" "}
                      <span className="text-emerald-700 font-semibold">
                        {sub.substitute_teacher_name}
                      </span>
                      {sub.reason && (
                        <p className="text-xs text-slate-500">{sub.reason}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleNotifyWhatsApp(sub)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#15803D]"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                        <span>WhatsApp</span>
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={removingId === sub.id}
                          onClick={() => void handleRemoveSub(sub.id)}
                          className="rounded-lg border border-slate-300 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : null}

      {/* Manual Substitution Modal */}
      {manualOpen && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Manual Substitution ({selectedDate})
              </h3>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleManualSubmit(e)}
              className="space-y-4 p-5"
            >
              {manualError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                  {manualError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Period
                  </label>
                  <select
                    required
                    value={manualForm.period_id}
                    onChange={(e) =>
                      setManualForm((f) => ({ ...f, period_id: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  >
                    {data.periods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.start_time.slice(0, 5)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Class
                  </label>
                  <select
                    required
                    value={manualForm.class_id}
                    onChange={(e) =>
                      setManualForm((f) => ({ ...f, class_id: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  >
                    {data.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} - {c.section}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Substitute Teacher
                </label>
                <select
                  required
                  value={manualForm.substitute_teacher_id}
                  onChange={(e) =>
                    setManualForm((f) => ({
                      ...f,
                      substitute_teacher_id: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                >
                  {data.teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name}
                      {t.specialization ? ` · ${t.specialization}` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Subject (Optional)
                </label>
                <select
                  value={manualForm.subject_id}
                  onChange={(e) =>
                    setManualForm((f) => ({ ...f, subject_id: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                >
                  <option value="">Same / Unspecified</option>
                  {data.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Reason (Optional)
                </label>
                <input
                  type="text"
                  maxLength={250}
                  value={manualForm.reason}
                  onChange={(e) =>
                    setManualForm((f) => ({ ...f, reason: e.target.value }))
                  }
                  placeholder="e.g. Teacher on exam duty"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingManual}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isSavingManual && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>Assign Proxy</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
