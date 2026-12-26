"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import {
  AlertCircle,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { usePortalContext } from "@/components/portal/PortalShell";
import { getCurrentIstMonth, getTodayIstString } from "@/lib/attendance/format";
import type { PortalAttendanceResponse } from "@/types/portal";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

function getStatusStyle(status: string | undefined, isHoliday: boolean) {
  if (status === "present") {
    return "bg-emerald-500 text-white border-emerald-500 font-bold";
  }
  if (status === "absent") {
    return "bg-rose-500 text-white border-rose-500 font-bold";
  }
  if (status === "half_day") {
    return "bg-amber-400 text-slate-950 border-amber-400 font-bold";
  }
  if (status === "leave") {
    return "bg-sky-500 text-white border-sky-500 font-bold";
  }
  if (status === "late") {
    return "bg-orange-500 text-white border-orange-500 font-bold";
  }
  if (isHoliday) {
    return "bg-purple-100 text-purple-700 border-purple-200 font-bold dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800";
  }
  return "bg-slate-50 text-slate-600 border-slate-100 dark:bg-slate-800/50 dark:text-slate-300 dark:border-slate-800";
}

function getShortCode(status: string | undefined, isHoliday: boolean): string {
  switch (status) {
    case "present":
      return "P";
    case "absent":
      return "A";
    case "half_day":
      return "HD";
    case "leave":
      return "LV";
    case "late":
      return "L";
    default:
      return isHoliday ? "H" : "";
  }
}

export default function PortalAttendancePage() {
  const { activeStudentId, activeChild } = usePortalContext();
  const [month, setMonth] = useState(() => getCurrentIstMonth());
  const todayStr = getTodayIstString();

  const { data, error, isLoading } = useSWR<PortalAttendanceResponse>(
    activeStudentId
      ? `/api/portal/attendance?studentId=${encodeURIComponent(
          activeStudentId
        )}&month=${encodeURIComponent(month)}`
      : null
  );

  const calendarCells = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const firstDayOfWeek = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const totalDays = data?.daysInMonth ?? new Date(Date.UTC(y, m, 0)).getUTCDate();
    const recMap = new Map((data?.records ?? []).map((r) => [r.date, r]));

    const holidayDates = new Set<string>();
    for (const h of data?.holidays ?? []) {
      const start = new Date(`${h.start_date}T00:00:00Z`);
      const end = new Date(`${h.end_date}T00:00:00Z`);
      for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
        holidayDates.add(d.toISOString().slice(0, 10));
      }
    }

    const cells: ({
      day: number;
      dateStr: string;
      status?: string;
      remarks?: string | null;
      isHoliday: boolean;
      isSunday: boolean;
    } | null)[] = Array.from({ length: firstDayOfWeek }, () => null);

    for (let day = 1; day <= totalDays; day += 1) {
      const dateStr = `${month}-${String(day).padStart(2, "0")}`;
      const rec = recMap.get(dateStr);
      const dow = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
      cells.push({
        day,
        dateStr,
        status: rec?.status,
        remarks: rec?.remarks,
        isHoliday: holidayDates.has(dateStr),
        isSunday: dow === 0,
      });
    }
    return cells;
  }, [month, data]);

  const ms = data?.monthSummary;
  const ss = data?.sessionSummary;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
            Attendance Calendar
          </h1>
          <p className="text-[11px] text-slate-500">
            {activeChild?.full_name} · {activeChild?.class_label}
          </p>
        </div>
        {ss && (
          <div className="rounded-2xl bg-gradient-to-br from-[#3B5BFD] to-[#5B4DF7] px-3.5 py-2 text-right text-white shadow-sm">
            <p className="text-[9px] font-bold uppercase tracking-wider text-indigo-100">
              Session Avg
            </p>
            <p className="font-mono text-base font-black tabular-nums leading-tight">
              {ss.percentage === null ? "—" : `${ss.percentage.toFixed(1)}%`}
            </p>
          </div>
        )}
      </div>

      {/* Month Selector */}
      <div className="erp-card flex items-center justify-between rounded-2xl p-2">
        <button
          type="button"
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
          aria-label="Previous month"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="flex items-center gap-2">
          <CalendarCheck2 className="h-4 w-4 text-[#3B5BFD]" />
          <input
            type="month"
            value={month}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
            aria-label="Select month"
            className="rounded-lg border-0 bg-transparent text-center text-sm font-extrabold text-slate-900 focus:outline-none dark:text-white"
          />
        </div>
        <button
          type="button"
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
          aria-label="Next month"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error.message || "Failed to load attendance."}</span>
        </div>
      )}

      {/* Summary Chips */}
      {ms && (
        <div className="grid grid-cols-5 gap-1.5 text-center">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 py-2 dark:border-emerald-900/60 dark:bg-emerald-950/40">
            <p className="font-mono text-base font-black text-emerald-700 dark:text-emerald-300">
              {ms.present}
            </p>
            <p className="text-[9px] font-bold uppercase text-emerald-700/80 dark:text-emerald-400">
              P
            </p>
          </div>
          <div className="rounded-2xl border border-rose-200 bg-rose-50 py-2 dark:border-rose-900/60 dark:bg-rose-950/40">
            <p className="font-mono text-base font-black text-rose-700 dark:text-rose-300">
              {ms.absent}
            </p>
            <p className="text-[9px] font-bold uppercase text-rose-700/80 dark:text-rose-400">
              A
            </p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50 py-2 dark:border-amber-900/60 dark:bg-amber-950/40">
            <p className="font-mono text-base font-black text-amber-700 dark:text-amber-300">
              {ms.half_day}
            </p>
            <p className="text-[9px] font-bold uppercase text-amber-700/80 dark:text-amber-400">
              HD
            </p>
          </div>
          <div className="rounded-2xl border border-sky-200 bg-sky-50 py-2 dark:border-sky-900/60 dark:bg-sky-950/40">
            <p className="font-mono text-base font-black text-sky-700 dark:text-sky-300">
              {ms.leave}
            </p>
            <p className="text-[9px] font-bold uppercase text-sky-700/80 dark:text-sky-400">
              LV
            </p>
          </div>
          <div className="rounded-2xl border border-orange-200 bg-orange-50 py-2 dark:border-orange-900/60 dark:bg-orange-950/40">
            <p className="font-mono text-base font-black text-orange-700 dark:text-orange-300">
              {ms.late}
            </p>
            <p className="text-[9px] font-bold uppercase text-orange-700/80 dark:text-orange-400">
              L
            </p>
          </div>
        </div>
      )}

      {/* Calendar Grid */}
      <section className="erp-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-xs font-extrabold text-slate-900 dark:text-white">
            {formatMonthLabel(month)}
          </p>
          {ms && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              Month:{" "}
              {ms.percentage === null ? "—" : `${ms.percentage.toFixed(1)}%`}
            </span>
          )}
        </div>

        {isLoading && !data ? (
          <div className="flex items-center justify-center py-12 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#3B5BFD]" />
            Loading calendar...
          </div>
        ) : (
          <>
            <div className="mb-2 grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase text-slate-400">
              {WEEKDAYS.map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} />;
                const isToday = cell.dateStr === todayStr;
                const code = getShortCode(cell.status, cell.isHoliday);
                return (
                  <div
                    key={cell.dateStr}
                    title={cell.remarks || cell.status || (cell.isHoliday ? "Holiday" : "")}
                    className={`flex h-11 flex-col items-center justify-center rounded-xl border text-xs transition ${getStatusStyle(
                      cell.status,
                      cell.isHoliday
                    )} ${isToday ? "ring-2 ring-[#3B5BFD] ring-offset-1 dark:ring-offset-slate-900" : ""} ${
                      cell.isSunday && !cell.status && !cell.isHoliday ? "opacity-50" : ""
                    }`}
                  >
                    <span className="leading-none">{cell.day}</span>
                    {code && (
                      <span className="mt-0.5 text-[8px] font-black leading-none opacity-90">
                        {code}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Legend */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3 text-[10px] font-semibold text-slate-500 dark:border-slate-800">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Present
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Absent
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Half Day
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" /> Leave
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Late
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-purple-400" /> Holiday
          </span>
        </div>
      </section>

      {/* Month Holidays List */}
      {data && data.holidays.length > 0 && (
        <section className="erp-card rounded-3xl p-4 space-y-2">
          <p className="text-xs font-extrabold text-slate-900 dark:text-white">
            Holidays This Month
          </p>
          {data.holidays.map((h, i) => (
            <div
              key={`${h.title}-${i}`}
              className="flex items-center justify-between rounded-xl bg-purple-50/70 px-3 py-2 text-xs text-purple-900 dark:bg-purple-950/40 dark:text-purple-200"
            >
              <span className="font-bold">{h.title}</span>
              <span className="font-mono text-[10px]">{h.start_date}</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
