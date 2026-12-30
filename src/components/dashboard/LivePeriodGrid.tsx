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
    <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 border-b border-[var(--border)] bg-[var(--surface-muted)] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[#52525B] dark:text-[#A1A1AA]">
              <CalendarClock className="h-4 w-4 stroke-[1.75]" />
            </span>
            <h2 className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
              Live Period Command Grid
            </h2>
            {data?.isLiveNow ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:border-emerald-500/25 dark:text-emerald-400">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                LIVE NOW
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#52525B] dark:text-[#A1A1AA]">
                <Radio className="h-3 w-3 stroke-[1.75]" />
                PREVIEW
              </span>
            )}
            {istTimeLabel && (
              <span className="font-mono text-[11px] font-medium tabular-nums text-[#737373] dark:text-[#A1A1AA]">
                {istTimeLabel} IST
              </span>
            )}
          </div>
          <p className="text-xs text-[#737373] dark:text-[#A1A1AA]">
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
          <div className="flex flex-wrap items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5">
            <button
              type="button"
              onClick={() => setDayOverride(null)}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                dayOverride === null
                  ? "bg-[#171717] text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
                  : "text-[#52525B] hover:bg-[var(--surface-muted)] dark:text-[#A1A1AA]"
              }`}
            >
              Today
            </button>
            {DAY_OPTIONS.map((d) => (
              <button
                key={d.value}
                type="button"
                onClick={() => setDayOverride(d.value)}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  dayOverride === d.value
                    ? "bg-[#171717] text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
                    : "text-[#52525B] hover:bg-[var(--surface-muted)] dark:text-[#A1A1AA]"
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
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[#171717] dark:text-[#F5F5F5]"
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
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[#52525B] hover:bg-[var(--surface-muted)] dark:text-[#A1A1AA]"
          >
            <RefreshCw
              className={`h-4 w-4 stroke-[1.75] ${isValidating ? "animate-spin" : ""}`}
            />
          </button>

          <Link
            href="/dashboard/timetable"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[#171717] hover:bg-[var(--surface-muted)] dark:text-[#F5F5F5]"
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
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 font-medium tabular-nums text-[#171717] dark:text-[#F5F5F5]">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Running: {data.stats.runningCount}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 font-medium tabular-nums text-[#171717] dark:text-[#F5F5F5]">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  Proxy: {data.stats.substitutedCount}
                </span>
                {data.stats.teacherAbsentCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-500/10 px-2.5 py-1 font-semibold tabular-nums text-rose-700 dark:border-rose-500/25 dark:text-rose-400">
                    <AlertTriangle className="h-3 w-3" />
                    Absent: {data.stats.teacherAbsentCount}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 font-medium tabular-nums text-[#737373] dark:text-[#A1A1AA]">
                  <span className="h-1.5 w-1.5 rounded-full bg-zinc-400 dark:bg-zinc-600" />
                  Free: {data.stats.freePeriodCount}
                </span>
              </div>
              <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-0.5">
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
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      statusFilter === pill.id
                        ? "bg-[#171717] text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
                        : "text-[#52525B] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Cards with crisp 1px border, subtle shadow & left status accent (emerald running / zinc free / amber proxy) */}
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
                        className="flex flex-col justify-between rounded-xl border border-[var(--border)] border-l-[3px] border-l-rose-500 bg-[var(--surface)] p-3 shadow-[var(--shadow-card)] dark:border-l-rose-400"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold text-[#171717] dark:text-[#F5F5F5]">
                              {card.class_name}-{card.section}
                            </span>
                            <span className="rounded-md border border-rose-200 bg-rose-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-rose-700 dark:border-rose-500/25 dark:text-rose-400">
                              Absent
                            </span>
                          </div>
                          <p className="mt-1 truncate text-xs font-semibold text-[#171717] dark:text-[#E5E5E5]">
                            {card.subject_name}
                          </p>
                          <p className="truncate text-[10px] font-medium text-[#737373] dark:text-[#A1A1AA]">
                            {card.teacher_name}
                          </p>
                        </div>
                        <Link
                          href={`/dashboard/substitutes?date=${encodeURIComponent(
                            data.date
                          )}`}
                          className="mt-2 inline-flex items-center justify-center gap-1 rounded-lg bg-rose-600 py-1 text-[10px] font-semibold text-white hover:bg-rose-700"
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
                        className="rounded-xl border border-[var(--border)] border-l-[3px] border-l-amber-500 bg-[var(--surface)] p-3 shadow-[var(--shadow-card)] dark:border-l-amber-400"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[#171717] dark:text-[#F5F5F5]">
                            {card.class_name}-{card.section}
                          </span>
                          <span className="inline-flex items-center gap-0.5 rounded-md border border-amber-200 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-700 dark:border-amber-500/25 dark:text-amber-400">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            Proxy
                          </span>
                        </div>
                        <p className="mt-1 truncate text-xs font-semibold text-[#171717] dark:text-[#E5E5E5]">
                          {card.subject_name || "Proxy"}
                        </p>
                        <p className="truncate text-[10px] font-medium text-[#737373] dark:text-[#A1A1AA]">
                          {card.substitute_teacher_name}
                        </p>
                      </div>
                    );
                  }

                  if (card.status === "running") {
                    return (
                      <div
                        key={card.class_id}
                        className="rounded-xl border border-[var(--border)] border-l-[3px] border-l-emerald-500 bg-[var(--surface)] p-3 shadow-[var(--shadow-card)] dark:border-l-emerald-400"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[#171717] dark:text-[#F5F5F5]">
                            {card.class_name}-{card.section}
                          </span>
                          {card.room_no && (
                            <span className="font-mono text-[9px] font-medium text-[#737373] dark:text-[#A1A1AA]">
                              Rm {card.room_no}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-xs font-semibold text-[#171717] dark:text-[#E5E5E5]">
                          {card.subject_name}
                        </p>
                        <p className="truncate text-[10px] font-medium text-[#737373] dark:text-[#A1A1AA]">
                          {card.teacher_name}
                        </p>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={card.class_id}
                      className="rounded-xl border border-[var(--border)] border-l-[3px] border-l-zinc-300 bg-[var(--surface-muted)] p-3 shadow-[var(--shadow-card)] dark:border-l-zinc-700"
                    >
                      <span className="text-xs font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                        {card.class_name}-{card.section}
                      </span>
                      <p className="mt-1.5 text-[11px] italic text-[#737373] dark:text-[#71717A]">
                        Free Period
                      </p>
                    </div>
                  );
                })}
            </div>

            {/* Free Teachers Strip */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#171717] dark:text-[#F5F5F5]">
                <UserCheck className="h-4 w-4 stroke-[1.75] text-emerald-600 dark:text-emerald-400" />
                <span>
                  Free Teachers Now ({data.freeTeachersNow.length})
                </span>
              </div>
              {data.freeTeachersNow.length === 0 ? (
                <p className="mt-1 text-xs text-[#737373] dark:text-[#A1A1AA]">
                  All active present teachers are engaged.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {data.freeTeachersNow.map((t) => (
                    <span
                      key={t.teacher_id}
                      className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-medium text-[#171717] dark:text-[#E5E5E5]"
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
