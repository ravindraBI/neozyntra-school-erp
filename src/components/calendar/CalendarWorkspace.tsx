"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  List,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { SkeletonBar } from "@/components/ui/AsyncStates";
import { formatShortDate } from "@/components/super-admin/helpers";
import {
  getCurrentIstMonth,
  getTodayIstString,
} from "@/lib/attendance/format";
import { normalizeWorkingDays } from "@/lib/school/working-days";
import type { CalendarEventItem, CalendarEventType } from "@/types/sprint4c";

const EVENT_COLORS: Record<string, { pill: string; dot: string; label: string }> = {
  holiday: {
    pill: "bg-rose-50 text-rose-700 border-rose-200",
    dot: "bg-rose-500",
    label: "Holiday",
  },
  exam: {
    pill: "bg-violet-50 text-violet-700 border-violet-200",
    dot: "bg-violet-500",
    label: "Exam",
  },
  event: {
    pill: "bg-indigo-50 text-indigo-700 border-indigo-200",
    dot: "bg-indigo-500",
    label: "Event",
  },
  ptm: {
    pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
    label: "PTM",
  },
  meeting: {
    pill: "bg-sky-50 text-sky-700 border-sky-200",
    dot: "bg-sky-500",
    label: "Meeting",
  },
  vacation: {
    pill: "bg-amber-50 text-amber-700 border-amber-200",
    dot: "bg-amber-500",
    label: "Vacation",
  },
};

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthHeading(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

export function CalendarWorkspace() {
  const { activeSessionId, profile, settings } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";
  const workingDaysSet = useMemo(
    () => new Set<string>(normalizeWorkingDays(settings?.working_days)),
    [settings?.working_days]
  );

  const [view, setView] = useState<"grid" | "list">("grid");
  const [month, setMonth] = useState(getCurrentIstMonth());
  const [typeFilter, setTypeFilter] = useState("all");
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSeeding, setIsSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    event_type: "event" as CalendarEventType,
    start_date: getTodayIstString(),
    end_date: getTodayIstString(),
    audience: "all",
    description: "",
  });
  const [isSaving, setIsSaving] = useState(false);

  const loadEvents = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (activeSessionId) params.set("sessionId", activeSessionId);
      if (view === "grid") params.set("month", month);
      if (typeFilter !== "all") params.set("type", typeFilter);
      const res = await fetch(`/api/school/calendar?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        events?: CalendarEventItem[];
        error?: string;
      };
      if (!res.ok || !json.events) {
        setError(json.error || "Failed to load calendar events.");
        return;
      }
      setEvents(json.events);
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId, view, month, typeFilter]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const calendarCells = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const firstDayDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0=Sun
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: { dateStr: string | null; day: number | null }[] = [];
    for (let i = 0; i < firstDayDow; i++) cells.push({ dateStr: null, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${month}-${String(d).padStart(2, "0")}`;
      cells.push({ dateStr, day: d });
    }
    while (cells.length % 7 !== 0) cells.push({ dateStr: null, day: null });
    return cells;
  }, [month]);

  function openCreate(defaultDate?: string) {
    const d = defaultDate || getTodayIstString();
    setEditingId(null);
    setForm({
      title: "",
      event_type: "event",
      start_date: d,
      end_date: d,
      audience: "all",
      description: "",
    });
    setModalOpen(true);
  }

  function openEdit(ev: CalendarEventItem) {
    if (!ev.editable) return;
    setEditingId(ev.id);
    setForm({
      title: ev.title,
      event_type: (ev.event_type as CalendarEventType) || "event",
      start_date: ev.start_date,
      end_date: ev.end_date,
      audience: ev.audience || "all",
      description: ev.description || "",
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const url = editingId
        ? `/api/school/calendar/${editingId}`
        : "/api/school/calendar";
      const res = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          academic_session_id: activeSessionId,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save event.");
        return;
      }
      setNoticeMsg(editingId ? "Event updated." : "Calendar event added.");
      setModalOpen(false);
      await loadEvents();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(ev: CalendarEventItem) {
    if (!ev.editable) return;
    if (!window.confirm(`Delete "${ev.title}"?`)) return;
    const res = await fetch(`/api/school/calendar/${ev.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNoticeMsg("Event removed.");
      await loadEvents();
    }
  }

  async function handleSeed() {
    setIsSeeding(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/school/calendar/seed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ academic_session_id: activeSessionId }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        inserted?: number;
        skipped?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || "Failed to load sample events.");
        return;
      }
      setNoticeMsg(
        `Loaded ${json.inserted ?? 0} editable 2026–27 sample events (${json.skipped ?? 0} already existed).`
      );
      await loadEvents();
    } finally {
      setIsSeeding(false);
    }
  }

  const today = getTodayIstString();

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            School Calendar &amp; Events
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Academic holidays, functions, PTMs, and vacations. Exam windows auto-sync from Exams.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => void handleSeed()}
                disabled={isSeeding}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
              >
                {isSeeding ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Load Sample 2026–27 Events
              </button>
              <button
                type="button"
                onClick={() => openCreate()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Add Event
              </button>
            </>
          )}
        </div>
      </div>

      {/* Feedback */}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {noticeMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setView("grid")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                view === "grid"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Month Grid
            </button>
            <button
              type="button"
              onClick={() => setView("list")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                view === "list"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Timeline List
            </button>
          </div>

          {view === "grid" && (
            <div className="flex items-center gap-1 pl-2">
              <button
                type="button"
                onClick={() => setMonth((m) => shiftMonth(m, -1))}
                className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4 text-slate-600" />
              </button>
              <span className="min-w-[130px] text-center text-sm font-bold text-slate-900">
                {formatMonthHeading(month)}
              </span>
              <button
                type="button"
                onClick={() => setMonth((m) => shiftMonth(m, 1))}
                className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4 text-slate-600" />
              </button>
            </div>
          )}
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-400 focus:outline-none"
        >
          <option value="all">All Event Types</option>
          {Object.entries(EVENT_COLORS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-3 px-1">
        {Object.entries(EVENT_COLORS).map(([k, v]) => (
          <span
            key={k}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600"
          >
            <span className={`h-2 w-2 rounded-full ${v.dot}`} />
            {v.label}
          </span>
        ))}
      </div>

      {/* Body */}
      {isLoading ? (
        <div
          aria-busy="true"
          className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]"
        >
          <div className="grid grid-cols-7 gap-px border-b border-[var(--border)] bg-[var(--surface-muted)] p-2.5">
            {Array.from({ length: 7 }).map((_, i) => (
              <SkeletonBar key={i} className="mx-auto h-3.5 w-10" />
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px bg-[var(--border)]">
            {Array.from({ length: 28 }).map((_, i) => (
              <div key={i} className="h-20 bg-[var(--surface)] p-2">
                <SkeletonBar className="h-3 w-5" />
                {i % 5 === 0 && <SkeletonBar className="mt-2 h-4 w-full rounded" />}
              </div>
            ))}
          </div>
        </div>
      ) : view === "grid" ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => {
              const isOff = !workingDaysSet.has(d);
              return (
                <div
                  key={d}
                  className={`py-2.5 ${isOff ? "bg-rose-50/70 text-rose-600" : ""}`}
                >
                  {d}
                  {isOff && (
                    <span className="ml-1 hidden text-[9px] font-bold sm:inline">
                      (Off)
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {calendarCells.map((cell, idx) => {
              if (!cell.dateStr) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="min-h-[96px] bg-slate-50/50"
                  />
                );
              }
              const dayEvents = events.filter(
                (e) =>
                  e.start_date <= cell.dateStr! && e.end_date >= cell.dateStr!
              );
              const isToday = cell.dateStr === today;
              const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
              const dow = new Date(`${cell.dateStr}T00:00:00Z`).getUTCDay();
              const isWeeklyOff = !workingDaysSet.has(weekdayNames[dow]);
              return (
                <div
                  key={cell.dateStr}
                  className={`group min-h-[96px] p-1.5 transition hover:bg-slate-50/80 ${
                    isToday
                      ? "bg-indigo-50/40"
                      : isWeeklyOff
                        ? "bg-rose-50/25"
                        : ""
                  }`}
                >
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-1">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                          isToday
                            ? "bg-indigo-600 text-white"
                            : isWeeklyOff
                              ? "text-rose-600"
                              : "text-slate-700"
                        }`}
                      >
                        {cell.day}
                      </span>
                      {isWeeklyOff && (
                        <span className="hidden rounded bg-rose-100/80 px-1 py-0.5 text-[9px] font-semibold text-rose-700 sm:inline">
                          Off
                        </span>
                      )}
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => openCreate(cell.dateStr!)}
                        title="Add event on this day"
                        className="opacity-0 rounded p-0.5 text-slate-400 hover:bg-indigo-100 hover:text-indigo-700 group-hover:opacity-100"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <div className="mt-1 space-y-1">
                    {dayEvents.slice(0, 3).map((ev) => {
                      const style =
                        EVENT_COLORS[ev.event_type] ?? EVENT_COLORS.event;
                      return (
                        <button
                          key={`${ev.id}-${cell.dateStr}`}
                          type="button"
                          onClick={() => ev.editable && isAdmin && openEdit(ev)}
                          className={`block w-full truncate rounded border px-1.5 py-0.5 text-left text-[10px] font-semibold ${style.pill} ${
                            ev.editable && isAdmin
                              ? "cursor-pointer hover:brightness-95"
                              : "cursor-default"
                          }`}
                          title={`${ev.title} (${ev.start_date} to ${ev.end_date})`}
                        >
                          {ev.title}
                        </button>
                      );
                    })}
                    {dayEvents.length > 3 && (
                      <p className="px-1 text-[10px] font-medium text-slate-400">
                        +{dayEvents.length - 3} more
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {events.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center text-sm text-slate-500">
              No calendar events found for this session.
            </div>
          ) : (
            events.map((ev) => {
              const style = EVENT_COLORS[ev.event_type] ?? EVENT_COLORS.event;
              const isMultiDay = ev.start_date !== ev.end_date;
              return (
                <div
                  key={ev.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${style.dot}`}
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${style.pill}`}
                        >
                          {style.label}
                        </span>
                        {ev.source === "exam" && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            Auto-synced from Exams
                          </span>
                        )}
                        <span className="text-xs font-medium tabular-nums text-slate-500">
                          {formatShortDate(ev.start_date)}
                          {isMultiDay ? ` – ${formatShortDate(ev.end_date)}` : ""}
                        </span>
                      </div>
                      <h3 className="mt-1 text-sm font-bold text-slate-900">
                        {ev.title}
                      </h3>
                      {ev.description && (
                        <p className="mt-0.5 text-xs text-slate-500">
                          {ev.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {isAdmin && ev.editable && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(ev)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(ev)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                {editingId ? "Edit Calendar Event" : "Add Calendar Event"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Event Title *
                <input
                  required
                  value={form.title}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, title: e.target.value }))
                  }
                  placeholder="e.g., Annual Sports Day"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Event Type
                <select
                  value={form.event_type}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      event_type: e.target.value as CalendarEventType,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                >
                  {Object.entries(EVENT_COLORS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Start Date *
                  <input
                    required
                    type="date"
                    value={form.start_date}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        start_date: e.target.value,
                        end_date:
                          f.end_date < e.target.value
                            ? e.target.value
                            : f.end_date,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  End Date *
                  <input
                    required
                    type="date"
                    value={form.end_date}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, end_date: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                  />
                </label>
              </div>
              <label className="block text-xs font-semibold text-slate-700">
                Description
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Event
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
