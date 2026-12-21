"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Radio,
  RefreshCw,
  UserCheck,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import {
  DAY_OPTIONS,
  formatTime12h,
  getDayName,
} from "@/lib/timetable/helpers";
import type { LiveGridResponse } from "@/types/timetable";

interface LivePeriodGridProps {
  istTimeLabel: string | null;
}

export function LivePeriodGrid({ istTimeLabel }: LivePeriodGridProps) {
  const { activeSessionId } = useSchoolContext();
  const [data, setData] = useState<LiveGridResponse | null>(null);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [dayOverride, setDayOverride] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "running" | "absent">("all");

  const loadGrid = useCallback(
    async (periodIdVal: string, dayVal: number | null) => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (activeSessionId) params.set("sessionId", activeSessionId);
        if (periodIdVal) params.set("periodId", periodIdVal);
        if (dayVal !== null) params.set("dayOfWeek", String(dayVal));

        const res = await fetch(`/api/school/live-grid?${params.toString()}`, {
          cache: "no-store",
        });
        const json = (await res.json().catch(() => ({}))) as Partial<
          LiveGridResponse & { error?: string }
        >;
        if (!res.ok || !json.grid) {
          setError(json.error || "Failed to load live period grid.");
          return;
        }
        setData(json as LiveGridResponse);
        if (!periodIdVal && json.selectedPeriod?.id) {
          setSelectedPeriodId(json.selectedPeriod.id);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Network error.");
      } finally {
        setIsLoading(false);
      }
    },
    [activeSessionId]
  );

  useEffect(() => {
    void loadGrid(selectedPeriodId, dayOverride);
  }, [selectedPeriodId, dayOverride, loadGrid]);

  return (
    <section className="erp-card overflow-hidden rounded-2xl">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-indigo-50/30 px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Live Period Command Grid
            </h2>
            {data?.isLiveNow ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 ring-1 ring-inset ring-emerald-500/30">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
                </span>
                LIVE NOW
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/5 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 ring-1 ring-inset ring-slate-300/70">
                <Radio className="h-3 w-3" />
                PREVIEW
              </span>
            )}
            {istTimeLabel && (
              <span className="font-mono text-[11px] font-medium tabular-nums text-slate-500">
                {istTimeLabel} IST
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {data
              ? data.isSunday
                ? "Today is Sunday. Pick Mon–Sat below to preview any day's period grid."
                : `${getDayName(data.dayOfWeek)} · ${
                    data.selectedPeriod
                      ? `${data.selectedPeriod.name} (${formatTime12h(
                          data.selectedPeriod.start_time
                        )} – ${formatTime12h(data.selectedPeriod.end_time)})`
                      : "No periods configured"
                  }`
              : "Loading live class status..."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Day Toggle */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setDayOverride(null)}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                dayOverride === null
                  ? "bg-[#0F172A] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Today
            </button>
            {DAY_OPTIONS.map((d) => (
              <button
                key={d.value}
                type="button"
                onClick={() => setDayOverride(d.value)}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  dayOverride === d.value
                    ? "bg-[#0F172A] text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {d.short}
              </button>
            ))}
          </div>

          {/* Period Selector */}
          {data && data.periods.length > 0 && (
            <select
              aria-label="Select period"
              value={selectedPeriodId || data.selectedPeriod?.id || ""}
              onChange={(e) => setSelectedPeriodId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              {data.periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatTime12h(p.start_time)})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => void loadGrid(selectedPeriodId, dayOverride)}
            title="Refresh live grid"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          <Link
            href="/dashboard/timetable"
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
          >
            <span>Timetable</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Body */}
      <div className="p-5">
        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
            {error}
          </div>
        )}

        {isLoading && !data ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading live period grid...
          </div>
        ) : !data || data.periods.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500">
            No bell schedule configured yet.{" "}
            <Link
              href="/dashboard/timetable?tab=schedule"
              className="font-semibold text-indigo-700 hover:underline"
            >
              Seed your 8-period schedule
            </Link>{" "}
            to activate the Live Period Grid.
          </div>
        ) : data.isSunday ? (
          <div className="rounded-xl border border-sky-200 bg-sky-50 py-8 text-center text-xs font-medium text-sky-900">
            Sunday holiday — click <strong>Mon</strong> through{" "}
            <strong>Sat</strong> above to preview the class grid.
          </div>
        ) : (
          <div className="space-y-5">
            {/* Compact Status Counts & Quick Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-800">
                  Running: {data.stats.runningCount}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                  Proxy Covered: {data.stats.substitutedCount}
                </span>
                {data.stats.teacherAbsentCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 font-bold text-rose-800">
                    <AlertTriangle className="h-3 w-3" />
                    Absent: {data.stats.teacherAbsentCount}
                  </span>
                )}
                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">
                  Free: {data.stats.freePeriodCount}
                </span>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "running", label: "Running" },
                    { id: "absent", label: "Absent" },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      statusFilter === pill.id
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Class Cards Grid (2-col on mobile!) */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {data.grid
                .filter((card) => {
                  if (statusFilter === "running") {
                    return (
                      card.status === "running" || card.status === "substituted"
                    );
                  }
                  if (statusFilter === "absent") {
                    return card.status === "teacher_absent";
                  }
                  return true;
                })
                .map((card) => {
                if (card.status === "teacher_absent") {
                  return (
                    <div
                      key={card.class_id}
                      className="flex flex-col justify-between rounded-xl border-2 border-rose-400 bg-rose-50 p-3.5 shadow-xs"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-rose-950">
                            {card.class_name} - {card.section}
                          </span>
                          <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                            Absent
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs font-bold text-rose-900">
                          {card.subject_name}
                        </p>
                        <p className="text-[11px] font-medium text-rose-700">
                          {card.teacher_name}
                          {card.room_no ? ` · Rm ${card.room_no}` : ""}
                        </p>
                      </div>
                      <Link
                        href={`/dashboard/substitutes?date=${encodeURIComponent(
                          data.date
                        )}`}
                        className="mt-3 inline-flex items-center justify-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700"
                      >
                        <span>Assign Proxy</span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                  );
                }

                if (card.status === "substituted") {
                  return (
                    <div
                      key={card.class_id}
                      className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3.5 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-emerald-950">
                          {card.class_name} - {card.section}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                          <CheckCircle2 className="h-2.5 w-2.5" />
                          Proxy
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs font-bold text-emerald-900">
                        {card.subject_name || "Proxy Class"}
                      </p>
                      <p className="text-[11px] font-semibold text-emerald-800">
                        {card.substitute_teacher_name}
                      </p>
                      <p className="text-[10px] text-emerald-700">
                        {card.original_teacher_name
                          ? `for ${card.original_teacher_name}`
                          : "Manual coverage"}
                        {card.room_no ? ` · Rm ${card.room_no}` : ""}
                      </p>
                    </div>
                  );
                }

                if (card.status === "running") {
                  return (
                    <div
                      key={card.class_id}
                      className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {card.class_name} - {card.section}
                        </span>
                        {card.room_no && (
                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 ring-1 ring-inset ring-slate-200">
                            Rm {card.room_no}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs font-bold text-indigo-900">
                        {card.subject_name}
                      </p>
                      <p className="truncate text-[11px] font-medium text-slate-600">
                        {card.teacher_name}
                      </p>
                    </div>
                  );
                }

                return (
                  <div
                    key={card.class_id}
                    className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-600">
                        {card.class_name} - {card.section}
                      </span>
                      {card.room_no && (
                        <span className="font-mono text-[10px] text-slate-400">
                          Rm {card.room_no}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-xs italic text-slate-400">
                      Free / No Lecture
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Free Teachers Now Strip */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <UserCheck className="h-4 w-4 text-emerald-600" />
                <span>
                  Free / Available Teachers Now ({data.freeTeachersNow.length})
                </span>
              </div>
              {data.freeTeachersNow.length === 0 ? (
                <p className="mt-1.5 text-xs text-slate-500">
                  All active present teachers are engaged in this period.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {data.freeTeachersNow.map((t) => (
                    <span
                      key={t.teacher_id}
                      className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-800"
                    >
                      {t.full_name}
                      {t.specialization ? (
                        <span className="ml-1 text-[10px] text-slate-400">
                          ({t.specialization})
                        </span>
                      ) : null}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
