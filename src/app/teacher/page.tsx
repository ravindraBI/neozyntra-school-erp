"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  Award,
  Bell,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Loader2,
} from "lucide-react";
import { SelfAttendanceCard } from "@/components/teacher/SelfAttendanceCard";
import { getTodayIstString } from "@/lib/attendance/format";
import { formatTime12h } from "@/types/sprint4c";
import type { TeacherHomeResponse } from "@/types/teacher-app";

const WEEK_DAYS = [
  { day: 1, label: "Mon" },
  { day: 2, label: "Tue" },
  { day: 3, label: "Wed" },
  { day: 4, label: "Thu" },
  { day: 5, label: "Fri" },
  { day: 6, label: "Sat" },
];

function getTodayDow(): number {
  const iso = getTodayIstString();
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow >= 1 && dow <= 6 ? dow : 1;
}

export default function TeacherHomePage() {
  const todayIso = getTodayIstString();
  const todayDow = getTodayDow();
  const [selectedDay, setSelectedDay] = useState<number>(todayDow);

  const { data, error, isLoading } = useSWR<TeacherHomeResponse>(
    `/api/teacher/home?date=${encodeURIComponent(todayIso)}`
  );

  const dayLectures = useMemo(() => {
    if (!data) return [];
    if (selectedDay === data.dayOfWeek && !data.isSunday) {
      return data.todayLectures;
    }
    return data.weeklyTimetable
      .filter((w) => w.day_of_week === selectedDay)
      .sort((a, b) => a.period_number - b.period_number);
  }, [data, selectedDay]);

  const totalToday = data?.snapshot.todayLecturesCount ?? 0;
  // Client-initialized IST clock to prevent SSR/client hydration mismatches
  const [currentHHMM, setCurrentHHMM] = useState("");
  useEffect(() => {
    const readIstTime = () =>
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date());
    setCurrentHHMM(readIstTime());
    const id = window.setInterval(() => setCurrentHHMM(readIstTime()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const completedToday = useMemo(() => {
    if (!data || data.isSunday || !currentHHMM) return 0;
    return data.todayLectures.filter(
      (l) => l.end_time.slice(0, 5) <= currentHHMM
    ).length;
  }, [data, currentHHMM]);

  const progressPct =
    totalToday > 0 ? Math.round((completedToday / totalToday) * 100) : 0;
  const ringRadius = 30;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (progressPct / 100) * ringCirc;

  const tiles = [
    {
      label: "Assigned Classes",
      val: data?.snapshot.assignedClassesCount ?? 0,
      href: "/teacher/attendance",
      bg: "bg-[#F1EDFF] dark:bg-violet-950/40",
      text: "text-violet-900 dark:text-violet-200",
      stroke: "#7C3AED",
      path: "M2 18 L12 12 L22 15 L34 6 L46 10 L58 3",
    },
    {
      label: "Today's Lectures",
      val: data?.snapshot.todayLecturesCount ?? 0,
      href: "/teacher/more?view=timetable",
      bg: "bg-[#FFF3E8] dark:bg-amber-950/40",
      text: "text-amber-900 dark:text-amber-200",
      stroke: "#F59E0B",
      path: "M2 16 L14 14 L24 8 L36 12 L48 5 L58 7",
    },
    {
      label: "My Students",
      val: data?.snapshot.myStudentsCount ?? 0,
      href: "/teacher/more",
      bg: "bg-[#E9F4FF] dark:bg-sky-950/40",
      text: "text-sky-900 dark:text-sky-200",
      stroke: "#0284C7",
      path: "M2 19 L14 13 L26 11 L38 7 L50 8 L58 2",
    },
    {
      label: "Active Plans",
      val: data?.snapshot.activePlansCount ?? 0,
      href: "/teacher/diary?tab=plans",
      bg: "bg-[#E9FBF3] dark:bg-emerald-950/40",
      text: "text-emerald-900 dark:text-emerald-200",
      stroke: "#10B981",
      path: "M2 17 L15 10 L27 13 L39 6 L50 4 L58 5",
    },
  ];

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {error instanceof Error ? error.message : "Failed to load dashboard."}
        </div>
      )}

      {/* Geofenced Teacher Self-Attendance Widget */}
      <SelfAttendanceCard />

      {/* Daily Progress Ring Card */}
      <section className="erp-card flex items-center gap-4 rounded-3xl p-4 sm:p-5">
        <div className="relative h-20 w-20 shrink-0">
          <svg className="h-20 w-20 -rotate-90" viewBox="0 0 76 76">
            <circle
              cx="38"
              cy="38"
              r={ringRadius}
              fill="none"
              stroke="currentColor"
              strokeWidth="8"
              className="text-slate-100 dark:text-slate-800"
            />
            <circle
              cx="38"
              cy="38"
              r={ringRadius}
              fill="none"
              stroke="#3B5BFD"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={ringCirc}
              strokeDashoffset={ringOffset}
              className="transition-all duration-500"
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-base font-extrabold tabular-nums text-slate-900">
              {progressPct}%
            </span>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
              LIVE SYNC
            </span>
            {data?.teacherProfile.isClassTeacher && (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                Class Teacher
              </span>
            )}
          </div>
          <p className="mt-1 text-sm font-extrabold text-slate-900">
            {totalToday === 0
              ? "No lectures scheduled today"
              : `${completedToday} of ${totalToday} lectures done`}
          </p>
          <p className="text-xs text-slate-500">
            {totalToday === 0
              ? "Review plans or post updates for your classes."
              : completedToday >= totalToday
              ? "Great work — all today's classes complete!"
              : "Keep going! Tap a lecture below to mark attendance."}
          </p>
        </div>
      </section>

      {/* 2x2 Pastel Overview Tiles with Mini SVG Sparklines */}
      <section className="grid grid-cols-2 gap-3">
        {tiles.map((tile) => (
          <Link
            key={tile.label}
            href={tile.href}
            className={`group flex flex-col justify-between rounded-2xl p-3.5 transition active:scale-[0.98] ${tile.bg}`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                {tile.label}
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5" />
            </div>
            <div className="mt-2.5 flex items-end justify-between gap-2">
              <span
                className={`text-2xl font-extrabold tabular-nums leading-none ${tile.text}`}
              >
                {isLoading && !data ? "…" : tile.val}
              </span>
              <svg
                className="h-5 w-14 shrink-0 overflow-visible"
                viewBox="0 0 60 22"
                fill="none"
              >
                <path
                  d={tile.path}
                  stroke={tile.stroke}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </Link>
        ))}
      </section>

      {/* Circular Pastel Quick Actions Strip */}
      <section className="grid grid-cols-4 gap-2 px-1 py-1 text-center">
        {[
          {
            label: "Attendance",
            href: "/teacher/attendance",
            icon: ClipboardCheck,
            cls: "bg-sky-100 text-sky-600 dark:bg-sky-900/50 dark:text-sky-300",
          },
          {
            label: "Marks",
            href: "/teacher/marks",
            icon: Award,
            cls: "bg-amber-100 text-amber-600 dark:bg-amber-900/50 dark:text-amber-300",
          },
          {
            label: "Logbook",
            href: "/teacher/diary?tab=logbook",
            icon: ClipboardList,
            cls: "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-300",
          },
          {
            label: "Notice",
            href: "/teacher/diary?tab=notices",
            icon: Bell,
            cls: "bg-rose-100 text-rose-600 dark:bg-rose-900/50 dark:text-rose-300",
          },
        ].map((q) => {
          const Icon = q.icon;
          return (
            <Link
              key={q.label}
              href={q.href}
              className="flex flex-col items-center gap-1.5 active:scale-95 transition"
            >
              <span
                className={`flex h-12 w-12 items-center justify-center rounded-full shadow-xs ${q.cls}`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                {q.label}
              </span>
            </Link>
          );
        })}
      </section>

      {/* Question Paper Builder Quick Action Tile */}
      <Link
        href="/teacher/papers"
        className="erp-card flex items-center justify-between gap-3 rounded-2xl border-violet-200/80 bg-gradient-to-r from-violet-50/90 via-indigo-50/70 to-white px-4 py-3 transition hover:border-violet-300 active:scale-[0.99] dark:border-violet-900/60 dark:from-violet-950/40 dark:via-indigo-950/30 dark:to-[#121212]"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white shadow-sm shadow-violet-500/25">
            <FileText className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
              Question Paper
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              Create Hindi &amp; English exam papers · Print A4 PDF
            </p>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" />
      </Link>

      {/* Mon–Sat Day Pill Strip + Color-Coded Lecture Timeline */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-sm font-extrabold text-slate-900">
            Schedule Timeline
          </h2>
          <Link
            href="/teacher/more?view=timetable"
            className="text-xs font-bold text-[#3B5BFD]"
          >
            Full Week →
          </Link>
        </div>

        <div className="grid grid-cols-6 gap-1.5">
          {WEEK_DAYS.map((d) => {
            const active = selectedDay === d.day;
            const isTodayPill = d.day === todayDow;
            return (
              <button
                key={d.day}
                type="button"
                onClick={() => setSelectedDay(d.day)}
                className={`flex flex-col items-center rounded-2xl py-2 text-xs font-bold transition ${
                  active
                    ? "bg-gradient-to-br from-[#3B5BFD] to-[#5B4DF7] text-white shadow-md shadow-indigo-500/25"
                    : "border border-slate-200/70 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                }`}
              >
                <span>{d.label}</span>
                {isTodayPill && (
                  <span
                    className={`mt-1 h-1 w-1 rounded-full ${
                      active ? "bg-white" : "bg-[#3B5BFD]"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {isLoading && !data ? (
          <div className="flex items-center justify-center py-10 text-xs text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Syncing schedule...
          </div>
        ) : dayLectures.length === 0 ? (
          <div className="erp-card rounded-2xl py-8 text-center text-xs text-slate-500">
            No lectures assigned on{" "}
            {WEEK_DAYS.find((d) => d.day === selectedDay)?.label}.
          </div>
        ) : (
          <div className="space-y-2.5">
            {dayLectures.map((lec) => {
              const isDone =
                selectedDay === todayDow &&
                lec.end_time.slice(0, 5) <= currentHHMM;
              const barColor = lec.isProxy
                ? "border-l-amber-500"
                : isDone
                ? "border-l-emerald-500"
                : "border-l-[#3B5BFD]";
              return (
                <div
                  key={lec.id}
                  className={`erp-card flex items-center justify-between gap-3 rounded-2xl border-l-4 p-3.5 ${barColor}`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold tabular-nums text-slate-500">
                        {formatTime12h(lec.start_time)} –{" "}
                        {formatTime12h(lec.end_time)}
                      </span>
                      {lec.isProxy && (
                        <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[9px] font-extrabold uppercase text-white">
                          Proxy
                        </span>
                      )}
                      {isDone && !lec.isProxy && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-700">
                          Done
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-sm font-extrabold text-slate-900">
                      {lec.subject_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {lec.class_label}
                      {lec.room_no ? ` · Room ${lec.room_no}` : ""}
                    </p>
                  </div>
                  <Link
                    href={`/teacher/attendance?classId=${encodeURIComponent(
                      lec.class_id
                    )}`}
                    className="shrink-0 rounded-xl bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-[#3B5BFD] dark:bg-indigo-500/15 dark:text-indigo-300"
                  >
                    Roll Call
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
