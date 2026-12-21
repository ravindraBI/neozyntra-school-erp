"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  Bell,
  BookOpenCheck,
  ClipboardCheck,
  ClipboardList,
  Loader2,
  Users,
} from "lucide-react";
import { useTeacherContext } from "@/components/teacher/TeacherAppShell";
import { formatShortDate } from "@/components/super-admin/helpers";
import { getTodayIstString } from "@/lib/attendance/format";
import { toTitleCase } from "@/lib/format/text";
import { formatTime12h } from "@/types/sprint4c";
import type { TeacherHomeResponse } from "@/types/teacher-app";

export default function TeacherHomePage() {
  const { refreshTick, teacher, school } = useTeacherContext();
  const [data, setData] = useState<TeacherHomeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/teacher/home?date=${encodeURIComponent(getTodayIstString())}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => ({}))) as Partial<
          TeacherHomeResponse & { error?: string }
        >;
        if (!res.ok || !json.snapshot) {
          if (!cancelled) setError(json.error || "Failed to load dashboard.");
          return;
        }
        if (!cancelled) setData(json as TeacherHomeResponse);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  const todayFormatted = formatShortDate(getTodayIstString());

  return (
    <div className="space-y-4">
      {/* Obsidian-Indigo Welcome Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B1120] via-[#0F172A] to-[#1E1B4B] p-5 text-white shadow-lg">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-indigo-500/25 blur-3xl"
        />
        <div className="relative space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-200">
              {data?.teacherProfile.isClassTeacher
                ? "CLASS TEACHER"
                : "TEACHER"}
            </span>
            <span className="text-[11px] font-medium tabular-nums text-slate-300">
              {todayFormatted}
            </span>
          </div>
          <h1 className="text-xl font-extrabold tracking-tight">
            Namaste, {toTitleCase(teacher.full_name)}
          </h1>
          <p className="text-xs text-slate-300">
            {toTitleCase(school.name)} ·{" "}
            <span className="font-mono text-indigo-200">
              {teacher.emp_code}
            </span>
          </p>
          <p className="text-[11px] text-slate-400">
            Classes:{" "}
            {data?.teacherProfile.assignedClassesSummary ?? "Loading..."}
          </p>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Teaching Snapshot 2x3 Grid */}
      <section className="erp-card rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Teaching Snapshot
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            LIVE SYNC
          </span>
        </div>

        {loading && !data ? (
          <div className="flex items-center justify-center py-6 text-xs text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Syncing...
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2.5 text-center">
            {[
              { label: "Classes", val: data?.snapshot.assignedClassesCount ?? 0 },
              { label: "Students", val: data?.snapshot.myStudentsCount ?? 0 },
              { label: "Today", val: data?.snapshot.todayLecturesCount ?? 0 },
              { label: "Weekly", val: data?.snapshot.weeklyPeriodsCount ?? 0 },
              { label: "Plans", val: data?.snapshot.activePlansCount ?? 0 },
              { label: "Notices", val: data?.snapshot.noticesCount ?? 0 },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-xl bg-slate-50 px-2 py-2.5 dark:bg-slate-800/70"
              >
                <p className="text-lg font-extrabold tabular-nums text-slate-900">
                  {k.val}
                </p>
                <p className="text-[10px] font-medium text-slate-500">
                  {k.label}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Today's Lectures */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-sm font-bold text-slate-900">
            Today&apos;s Lectures
          </h2>
          <Link
            href="/teacher/more?view=timetable"
            className="text-xs font-semibold text-indigo-600"
          >
            Weekly Grid →
          </Link>
        </div>

        {!data || data.isSunday ? (
          <div className="erp-card rounded-2xl p-4 text-center text-xs text-slate-500">
            Sunday holiday — no lectures scheduled today.
          </div>
        ) : data.todayLectures.length === 0 ? (
          <div className="erp-card rounded-2xl p-4 text-center text-xs text-slate-500">
            No lectures assigned for today.
          </div>
        ) : (
          <div className="space-y-2">
            {data.todayLectures.map((lec) => (
              <div
                key={lec.id}
                className={`erp-card flex items-center justify-between gap-3 rounded-2xl p-3.5 ${
                  lec.isProxy ? "border-amber-300 ring-1 ring-amber-200" : ""
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                      {lec.period_name}
                    </span>
                    {lec.isProxy && (
                      <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        PROXY
                      </span>
                    )}
                    <span className="text-[11px] tabular-nums text-slate-500">
                      {formatTime12h(lec.start_time)} –{" "}
                      {formatTime12h(lec.end_time)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-slate-900">
                    {lec.subject_name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {lec.class_label}
                    {lec.room_no ? ` · Room ${lec.room_no}` : ""}
                  </p>
                </div>
                <Link
                  href={`/teacher/attendance?classId=${encodeURIComponent(lec.class_id)}`}
                  className="shrink-0 rounded-xl bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-700"
                >
                  Roll Call
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Quick Actions 2-Col Grid */}
      <section className="space-y-2.5">
        <h2 className="px-0.5 text-sm font-bold text-slate-900">
          Quick Actions
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          {[
            {
              label: "Take Attendance",
              href: "/teacher/attendance",
              icon: ClipboardCheck,
              color: "bg-sky-50 text-sky-600",
            },
            {
              label: "Enter Marks",
              href: "/teacher/marks",
              icon: Award,
              color: "bg-amber-50 text-amber-600",
            },
            {
              label: "Daily Logbook",
              href: "/teacher/diary?tab=logbook",
              icon: ClipboardList,
              color: "bg-emerald-50 text-emerald-600",
            },
            {
              label: "Lesson Plans",
              href: "/teacher/diary?tab=plans",
              icon: BookOpenCheck,
              color: "bg-indigo-50 text-indigo-600",
            },
            {
              label: "Student Directory",
              href: "/teacher/more",
              icon: Users,
              color: "bg-violet-50 text-violet-600",
            },
            {
              label: "Class Notice",
              href: "/teacher/diary?tab=notices",
              icon: Bell,
              color: "bg-rose-50 text-rose-600",
            },
          ].map((a) => {
            const Icon = a.icon;
            return (
              <Link
                key={a.label}
                href={a.href}
                className="erp-card flex items-center gap-2.5 rounded-2xl p-3.5 text-xs font-bold text-slate-800 transition active:scale-[0.98]"
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${a.color}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span>{a.label}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Notices */}
      {data && data.recentNotices.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-bold text-slate-900">Recent Notices</h2>
            <Link
              href="/teacher/diary?tab=notices"
              className="text-xs font-semibold text-indigo-600"
            >
              All →
            </Link>
          </div>
          {data.recentNotices.slice(0, 3).map((n) => (
            <div key={n.id} className="erp-card rounded-2xl p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">{n.title}</span>
                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                  {n.priority}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-slate-500">{n.body}</p>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
