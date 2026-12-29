"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Radio,
  RefreshCw,
  UserCheck,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import {
  InlineErrorState,
  SkeletonBar,
} from "@/components/ui/AsyncStates";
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
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [dayOverride, setDayOverride] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "running" | "absent"
  >("all");

  const swrKey = useMemo(() => {
    const params = new URLSearchParams();
    if (activeSessionId) params.set("sessionId", activeSessionId);
    if (selectedPeriodId) params.set("periodId", selectedPeriodId);
    if (dayOverride !== null) params.set("dayOfWeek", String(dayOverride));
    return `/api/school/live-grid?${params.toString()}`;
  }, [activeSessionId, selectedPeriodId, dayOverride]);

  const { data, error, isLoading, isValidating, mutate } =
    useSWR<LiveGridResponse>(swrKey);

  return (
    <section className="erp-card overflow-hidden rounded-3xl">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/50 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
              <CalendarClock className="h-4 w-4" />
            </span>
            <h2 className="text-sm font-bold text-slate-900">
              Live Period Command Grid
            </h2>
            {data?.isLiveNow ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                LIVE NOW
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/70 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:bg-slate-800 dark:text-slate-300">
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
                ? "Sunday holiday — choose Mon–Sat to preview classes."
                : `${getDayName(data.dayOfWeek)} · ${
                    data.selectedPeriod
                      ? `${data.selectedPeriod.name} (${formatTime12h(
                          data.selectedPeriod.start_time
                        )} – ${formatTime12h(data.selectedPeriod.end_time)})`
                      : "No periods configured"
                  }`
              : "Syncing live period status..."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setDayOverride(null)}
              className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                dayOverride === null
                  ? "bg-[#3B5BFD] text-white"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300"
              }`}
            >
              Today
            </button>
            {DAY_OPTIONS.map((d) => (
              <button
                key={d.value}
                type="button"
                onClick={() => setDayOverride(d.value)}
                className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                  dayOverride === d.value
                    ? "bg-[#3B5BFD] text-white"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300"
                }`}
              >
                {d.short}
              </button>
            ))}
          </div>

          {data && data.periods.length > 0 && (
            <select
              aria-label="Select period"
              value={selectedPeriodId || data.selectedPeriod?.id || ""}
              onChange={(e) => setSelectedPeriodId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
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
            onClick={() => void mutate()}
            title="Refresh live grid"
            className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
          >
            <RefreshCw
              className={`h-4 w-4 ${isValidating ? "animate-spin" : ""}`}
            />
          </button>

          <Link
            href="/dashboard/timetable"
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
          >
            <span>Timetable</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 sm:p-5">
        {error && (
          <div className="mb-4">
            <InlineErrorState
              message={
                error instanceof Error ? error.message : "Failed to load grid."
              }
              onRetry={() => void mutate()}
              retrying={isValidating}
              compact
            />
          </div>
        )}

        {isLoading && !data ? (
          <div className="space-y-4" aria-busy="true">
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3].map((i) => (
                <SkeletonBar key={i} className="h-6 w-20 rounded-full" />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                <div
                  key={i}
                  className="rounded-2xl border border-slate-200/80 bg-white p-3"
                >
                  <SkeletonBar className="h-3.5 w-14" />
                  <SkeletonBar className="mt-2 h-3.5 w-24" />
                  <SkeletonBar className="mt-1.5 h-2.5 w-20" />
                </div>
              ))}
            </div>
          </div>
        ) : !data && error ? (
          <p className="py-8 text-center text-xs text-slate-500">
            Grid unavailable. Use Retry above to try again.
          </p>
        ) : !data || data.periods.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500">
            No bell schedule configured yet.{" "}
            <Link
              href="/dashboard/timetable?tab=schedule"
              className="font-semibold text-indigo-600 hover:underline"
            >
              Seed your 8-period schedule
            </Link>{" "}
            to activate the Live Period Grid.
          </div>
        ) : data.isSunday ? (
          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 py-8 text-center text-xs font-medium text-sky-900">
            Sunday holiday — click <strong>Mon–Sat</strong> above to preview.
          </div>
        ) : (
          <div className="space-y-4">
            {/* Counts & Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-bold text-indigo-700">
                  Running: {data.stats.runningCount}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-bold text-emerald-700">
                  Proxy: {data.stats.substitutedCount}
                </span>
                {data.stats.teacherAbsentCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 font-bold text-rose-700">
                    <AlertTriangle className="h-3 w-3" />
                    Absent: {data.stats.teacherAbsentCount}
                  </span>
                )}
                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-bold text-slate-600">
                  Free: {data.stats.freePeriodCount}
                </span>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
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
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      statusFilter === pill.id
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Cards with crisp vertical color-accent left bar */}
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
                        className="flex flex-col justify-between rounded-2xl border border-rose-200 border-l-4 border-l-rose-500 bg-rose-50/70 p-3 shadow-xs dark:bg-rose-950/30"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-extrabold text-rose-950 dark:text-rose-200">
                              {card.class_name}-{card.section}
                            </span>
                            <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                              Absent
                            </span>
                          </div>
                          <p className="mt-1 truncate text-xs font-bold text-rose-900 dark:text-rose-300">
                            {card.subject_name}
                          </p>
                          <p className="truncate text-[10px] font-medium text-rose-700 dark:text-rose-400">
                            {card.teacher_name}
                          </p>
                        </div>
                        <Link
                          href={`/dashboard/substitutes?date=${encodeURIComponent(
                            data.date
                          )}`}
                          className="mt-2 inline-flex items-center justify-center gap-1 rounded-xl bg-rose-600 py-1 text-[10px] font-bold text-white"
                        >
                          Assign Proxy <ArrowRight className="h-2.5 w-2.5" />
                        </Link>
                      </div>
                    );
                  }

                  if (card.status === "substituted") {
                    return (
                      <div
                        key={card.class_id}
                        className="rounded-2xl border border-emerald-200 border-l-4 border-l-emerald-500 bg-emerald-50/50 p-3 shadow-xs dark:bg-emerald-950/30"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-extrabold text-emerald-950 dark:text-emerald-200">
                            {card.class_name}-{card.section}
                          </span>
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            Proxy
                          </span>
                        </div>
                        <p className="mt-1 truncate text-xs font-bold text-emerald-900 dark:text-emerald-300">
                          {card.subject_name || "Proxy"}
                        </p>
                        <p className="truncate text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                          {card.substitute_teacher_name}
                        </p>
                      </div>
                    );
                  }

                  if (card.status === "running") {
                    return (
                      <div
                        key={card.class_id}
                        className="rounded-2xl border border-slate-200/80 border-l-4 border-l-[#3B5BFD] bg-white p-3 shadow-xs dark:border-slate-700 dark:bg-slate-800/70"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-extrabold text-slate-900">
                            {card.class_name}-{card.section}
                          </span>
                          {card.room_no && (
                            <span className="font-mono text-[9px] font-semibold text-slate-400">
                              Rm {card.room_no}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-xs font-bold text-indigo-700 dark:text-indigo-300">
                          {card.subject_name}
                        </p>
                        <p className="truncate text-[10px] font-medium text-slate-500">
                          {card.teacher_name}
                        </p>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={card.class_id}
                      className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40"
                    >
                      <span className="text-xs font-semibold text-slate-500">
                        {card.class_name}-{card.section}
                      </span>
                      <p className="mt-1.5 text-[11px] italic text-slate-400">
                        Free Period
                      </p>
                    </div>
                  );
                })}
            </div>

            {/* Free Teachers Strip */}
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <UserCheck className="h-4 w-4 text-emerald-600" />
                <span>
                  Free Teachers Now ({data.freeTeachersNow.length})
                </span>
              </div>
              {data.freeTeachersNow.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">
                  All active present teachers are engaged.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {data.freeTeachersNow.map((t) => (
                    <span
                      key={t.teacher_id}
                      className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-800 dark:border-emerald-800 dark:bg-slate-800 dark:text-emerald-200"
                    >
                      {t.full_name}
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
