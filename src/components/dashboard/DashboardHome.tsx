"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  CalendarCheck2,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  GraduationCap,
  IndianRupee,
  Layers,
  Loader2,
  Settings,
  AlertTriangle,
  UserCheck,
  UserMinus,
  Users,
} from "lucide-react";
import { formatShortDate, getPlanMeta } from "@/components/super-admin/helpers";
import { formatExamStatusLabel } from "@/types/exams";
import { formatINR } from "@/lib/fees/calc";
import type { DashboardStatsResponse } from "@/types/students";
import { LivePeriodGrid } from "./LivePeriodGrid";
import { useSchoolContext } from "./SchoolContextProvider";

interface IstClockState {
  greeting: string;
  dateLabel: string;
  timeLabel: string;
}

function readIstClock(): IstClockState {
  const now = new Date();
  const hourStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  }).format(now);
  const hour = Number(hourStr);
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const dateLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(now);

  const timeLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  })
    .format(now)
    .toUpperCase();

  return { greeting, dateLabel, timeLabel };
}

export function DashboardHome() {
  const {
    school,
    settings,
    sessions,
    activeSession,
    activeSessionId,
    profile,
    subscription,
  } = useSchoolContext();

  const [clock, setClock] = useState<IstClockState | null>(null);
  const [stats, setStats] = useState<DashboardStatsResponse | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(true);

  useEffect(() => {
    setClock(readIstClock());
    const id = window.setInterval(() => setClock(readIstClock()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadStats() {
      setIsLoadingStats(true);
      try {
        const qs = activeSessionId
          ? `?sessionId=${encodeURIComponent(activeSessionId)}`
          : "";
        const res = await fetch(`/api/school/dashboard-stats${qs}`, {
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as DashboardStatsResponse;
        if (!cancelled) setStats(data);
      } finally {
        if (!cancelled) setIsLoadingStats(false);
      }
    }
    void loadStats();
    return () => {
      cancelled = true;
    };
  }, [activeSessionId]);

  const planMeta = getPlanMeta(school.plan_type);
  const firstName =
    (profile.full_name || profile.email || "Admin").trim().split(/\s+/)[0] ||
    "Admin";

  const activeStudents = stats?.activeStudents ?? 0;
  const maxStudents = stats?.maxStudents ?? school.max_students;
  const quotaPct =
    maxStudents > 0
      ? Math.min(100, Math.round((activeStudents / maxStudents) * 100))
      : 0;

  const logoUploaded = Boolean(school.logo_url);
  const addressAndTimingsDone = Boolean(
    school.address?.trim() &&
      settings?.school_start_time &&
      settings?.school_end_time
  );
  const currentSessionActive = sessions.some((s) => s.is_current);
  const classesAdded = stats?.readiness.classesAdded ?? false;
  const teachersAdded = stats?.readiness.teachersAdded ?? false;
  const studentsAdded = stats?.readiness.studentsAdded ?? false;

  const checklistItems = [
    {
      id: "logo",
      title: "School Logo Uploaded",
      description: logoUploaded
        ? "Your logo is live in the ERP sidebar."
        : "Upload a PNG/JPG/WEBP logo (max 2 MB).",
      done: logoUploaded,
      href: "/dashboard/settings?tab=branding",
      cta: logoUploaded ? "Change Logo" : "Upload Logo",
    },
    {
      id: "timings",
      title: "Address & Timings Configured",
      description: addressAndTimingsDone
        ? `${settings?.school_start_time.slice(0, 5)} – ${settings?.school_end_time.slice(0, 5)} · ${settings?.receipt_prefix ?? "REC"} / ${settings?.tc_prefix ?? "TC"}`
        : "Add address, school timings, and prefixes.",
      done: addressAndTimingsDone,
      href: "/dashboard/settings?tab=branding",
      cta: addressAndTimingsDone ? "Review" : "Configure",
    },
    {
      id: "session",
      title: "Current Academic Session Active",
      description: currentSessionActive
        ? `Current: ${sessions.find((s) => s.is_current)?.name}`
        : "Mark an academic session as current.",
      done: currentSessionActive,
      href: "/dashboard/settings?tab=sessions",
      cta: currentSessionActive ? "Manage" : "Set Session",
    },
    {
      id: "classes",
      title: "Classes Added",
      description: classesAdded
        ? `${stats?.classesCount ?? 0} active class section(s) ready.`
        : "Create or bulk-import classes and sections.",
      done: classesAdded,
      href: "/dashboard/classes",
      cta: classesAdded ? "Manage" : "Add Classes",
    },
    {
      id: "teachers",
      title: "Teachers Added",
      description: teachersAdded
        ? `${stats?.teachersCount ?? 0} active teacher(s) on board.`
        : "Add faculty profiles or bulk import from Excel.",
      done: teachersAdded,
      href: "/dashboard/teachers",
      cta: teachersAdded ? "Manage" : "Add Teachers",
    },
    {
      id: "students",
      title: "Students Imported / Admitted",
      description: studentsAdded
        ? `${activeStudents} active student(s) enrolled.`
        : "Admit your first student or bulk import from Excel.",
      done: studentsAdded,
      href: "/dashboard/admissions",
      cta: studentsAdded ? "Directory" : "Admit Student",
    },
  ];

  const completedCount = checklistItems.filter((item) => item.done).length;
  const progressPercent = Math.round(
    (completedCount / checklistItems.length) * 100
  );

  const maxClassCount = Math.max(
    1,
    ...(stats?.classStrength.map((c) => c.enrolled_count) ?? [1])
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Greeting & Live IST Clock */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                <CalendarCheck2 className="h-3.5 w-3.5" />
                <span>
                  Session: {activeSession ? activeSession.name : "Not Set"}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                <span className="tabular-nums">
                  {clock
                    ? `${clock.dateLabel} · ${clock.timeLabel} IST`
                    : "Loading IST time..."}
                </span>
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {clock ? clock.greeting : "Welcome"}, {firstName}
            </h1>
            <p className="text-sm text-slate-500">
              {school.name}{" "}
              <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                {school.school_code}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Plan
              </p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {planMeta.label}
                {subscription.normalizedStatus === "trial" ? " (Trial)" : ""}
              </p>
            </div>
            <div className="h-7 w-px bg-slate-200" />
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Valid Until
              </p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {formatShortDate(subscription.validUntilDate)}
              </p>
            </div>
            <div className="h-7 w-px bg-slate-200" />
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Max Students
              </p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {maxStudents.toLocaleString("en-IN")}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Daily Red-Flag Command Strip */}
      {stats && (
        <section className="grid gap-3 sm:grid-cols-3">
          <Link
            href="/dashboard/substitutes"
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold transition ${
              stats.redFlags.uncoveredAbsentPeriods > 0
                ? "border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100"
                : "border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {stats.redFlags.uncoveredAbsentPeriods > 0 ? (
                <AlertTriangle className="h-4 w-4 text-rose-600" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              )}
              <span>Uncovered Absent Periods</span>
            </span>
            <span className="font-mono text-sm font-bold">
              {stats.redFlags.uncoveredAbsentPeriods}
            </span>
          </Link>

          <Link
            href="/dashboard/attendance"
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold transition ${
              stats.redFlags.unmarkedAttendanceClasses > 0
                ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                : "border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {stats.redFlags.unmarkedAttendanceClasses > 0 ? (
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              )}
              <span>Unmarked Attendance Classes</span>
            </span>
            <span className="font-mono text-sm font-bold">
              {stats.redFlags.unmarkedAttendanceClasses}
            </span>
          </Link>

          <Link
            href="/dashboard/fees?tab=defaulters"
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold transition ${
              stats.redFlags.overdueDefaultersCount > 0
                ? "border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100"
                : "border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {stats.redFlags.overdueDefaultersCount > 0 ? (
                <AlertTriangle className="h-4 w-4 text-rose-600" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              )}
              <span>Overdue Fee Defaulters</span>
            </span>
            <span className="font-mono text-sm font-bold">
              {stats.redFlags.overdueDefaultersCount}
            </span>
          </Link>
        </section>
      )}

      {/* Live KPI Row */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Active Students + Plan Usage Progress Bar */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Active Students
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-200">
              <GraduationCap className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
            {isLoadingStats ? (
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            ) : (
              activeStudents.toLocaleString("en-IN")
            )}
          </p>
          <div className="mt-3 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Plan Usage</span>
              <span className="tabular-nums">
                {activeStudents} / {maxStudents} ({quotaPct}%)
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  quotaPct >= 95
                    ? "bg-red-500"
                    : quotaPct >= 80
                      ? "bg-amber-500"
                      : "bg-indigo-600"
                }`}
                style={{ width: `${quotaPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Teachers */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Active Teachers
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-inset ring-sky-200">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
            {isLoadingStats ? (
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            ) : (
              (stats?.teachersCount ?? 0).toLocaleString("en-IN")
            )}
          </p>
          <Link
            href="/dashboard/teachers"
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline"
          >
            <span>Manage staff</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {/* Classes */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Active Classes
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-200">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
            {isLoadingStats ? (
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            ) : (
              (stats?.classesCount ?? 0).toLocaleString("en-IN")
            )}
          </p>
          <Link
            href="/dashboard/classes"
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
          >
            <span>Manage sections</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {/* TC / Discontinued */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              TC / Discontinued
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-200">
              <UserMinus className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
            {isLoadingStats ? (
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            ) : (
              (stats?.tcDiscontinuedCount ?? 0).toLocaleString("en-IN")
            )}
          </p>
          <Link
            href="/dashboard/students"
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:underline"
          >
            <span>View directory</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {/* Today's Collection — Live Fee KPI */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Today&apos;s Collection
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-200">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-bold tracking-tight text-slate-900">
            {isLoadingStats ? (
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            ) : (
              formatINR(stats?.fees.todayCollection ?? 0)
            )}
          </p>
          <p className="mt-2 text-[11px] font-medium text-emerald-700">
            This month:{" "}
            <span className="font-mono font-semibold">
              {formatINR(stats?.fees.monthCollection ?? 0)}
            </span>
          </p>
        </div>

        {/* Pending / Overdue Fees — Live Fee KPI */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Pending / Overdue Fees
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-200">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-bold tracking-tight text-rose-700">
            {isLoadingStats ? (
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            ) : (
              formatINR(stats?.fees.pendingFees ?? 0)
            )}
          </p>
          <Link
            href="/dashboard/fees?tab=defaulters"
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline"
          >
            <span>Open Defaulters list</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {/* Today's Student Attendance — Live KPI */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Today&apos;s Attendance
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-200">
              <ClipboardCheck className="h-4 w-4" />
            </span>
          </div>
          {isLoadingStats ? (
            <p className="mt-3">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </p>
          ) : stats && stats.attendance.studentAttendancePct !== null ? (
            <>
              <p className="mt-3 font-mono text-3xl font-bold tracking-tight text-slate-900">
                {stats.attendance.studentAttendancePct}%
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-slate-600">
                <span className="font-semibold text-emerald-700">
                  {stats.attendance.presentStudents} Present
                </span>{" "}
                /{" "}
                <span className="font-semibold text-rose-700">
                  {stats.attendance.absentStudents} Absent
                </span>{" "}
                · {stats.attendance.classesMarked}/
                {stats.attendance.totalClasses} Classes Marked
              </p>
            </>
          ) : (
            <>
              <p className="mt-3 text-lg font-bold tracking-tight text-amber-700">
                Not Marked Yet
              </p>
              <p className="mt-1 text-[11px] font-medium text-slate-500">
                0/{stats?.attendance.totalClasses ?? stats?.classesCount ?? 0}{" "}
                Classes Marked today
              </p>
            </>
          )}
          <Link
            href="/dashboard/attendance"
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
          >
            <span>Open Attendance</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {/* Teachers & Staff Today — Live KPI */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Teachers &amp; Staff Today
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-inset ring-sky-200">
              <UserCheck className="h-4 w-4" />
            </span>
          </div>
          {isLoadingStats ? (
            <p className="mt-3">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </p>
          ) : (
            <>
              <p className="mt-3 font-mono text-3xl font-bold tracking-tight text-slate-900">
                {stats?.attendance.staffMarked
                  ? `${stats.attendance.staffPresent} / ${stats.attendance.totalTeachers}`
                  : `0 / ${stats?.teachersCount ?? 0}`}
              </p>
              {(stats?.attendance.staffAbsent ?? 0) +
                (stats?.attendance.staffOnLeave ?? 0) >
              0 ? (
                <p className="mt-1.5">
                  <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                    {(stats?.attendance.staffAbsent ?? 0) +
                      (stats?.attendance.staffOnLeave ?? 0)}{" "}
                    Absent Today
                  </span>
                </p>
              ) : (
                <p className="mt-1.5 text-[11px] font-medium text-slate-500">
                  {!stats?.attendance.staffMarked
                    ? "Staff attendance not marked yet"
                    : stats.attendance.staffMarked ===
                        stats.attendance.staffPresent
                      ? "All marked staff present"
                      : `${stats.attendance.staffMarked} of ${stats.attendance.totalTeachers} marked today`}
                </p>
              )}
            </>
          )}
          <Link
            href="/dashboard/attendance?tab=staff"
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline"
          >
            <span>Mark / view staff</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {/* Exams & Marks Progress — Live KPI */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:col-span-2 lg:col-span-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200">
                <Award className="h-5 w-5" />
              </span>
              <div>
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Exams &amp; Marks Progress
                </span>
                {isLoadingStats ? (
                  <p className="mt-1">
                    <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
                  </p>
                ) : stats?.exams.examId ? (
                  <>
                    <p className="mt-0.5 font-mono text-2xl font-bold tracking-tight text-slate-900">
                      {stats.exams.completedPapers} /{" "}
                      {stats.exams.totalScheduledPapers} Papers
                    </p>
                    <p className="text-xs font-medium text-slate-500">
                      {stats.exams.examName} ·{" "}
                      <span className="font-semibold text-indigo-700">
                        {formatExamStatusLabel(stats.exams.examStatus ?? "")}
                      </span>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-0.5 text-base font-bold text-slate-800">
                      No Active Exam Yet
                    </p>
                    <p className="text-xs text-slate-500">
                      Create an exam to schedule papers and enter marks.
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {stats?.exams.examId && stats.exams.totalScheduledPapers > 0 && (
                <div className="flex items-center gap-2">
                  <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (stats.exams.completedPapers /
                              stats.exams.totalScheduledPapers) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-600">
                    {Math.round(
                      (stats.exams.completedPapers /
                        stats.exams.totalScheduledPapers) *
                        100
                    )}
                    %
                  </span>
                </div>
              )}
              <Link
                href={
                  stats?.exams.examId
                    ? `/dashboard/exams?examId=${encodeURIComponent(stats.exams.examId)}`
                    : "/dashboard/exams"
                }
                className="inline-flex items-center gap-1 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <span>Open Exams &amp; Marks</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Live Period Command Grid */}
      <LivePeriodGrid istTimeLabel={clock?.timeLabel ?? null} />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* School Onboarding Checklist */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                School Onboarding Checklist
              </h2>
              <p className="text-xs text-slate-500">
                Live readiness tracked from your database.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-semibold text-slate-700">
                {completedCount} / {checklistItems.length}
              </span>
              <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          </div>

          <ul className="mt-4 divide-y divide-slate-100">
            {checklistItems.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-2.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2.5">
                  {item.done ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  ) : (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500">{item.description}</p>
                  </div>
                </div>

                <Link
                  href={item.href}
                  className={`inline-flex shrink-0 items-center justify-center gap-1 self-start rounded-lg px-3 py-1 text-xs font-semibold transition sm:self-center ${
                    item.done
                      ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      : "bg-[#0F172A] text-white hover:bg-slate-800"
                  }`}
                >
                  <span>{item.cta}</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex flex-wrap gap-2.5 border-t border-slate-100 pt-4">
            <Link
              href="/dashboard/settings"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Settings className="h-3.5 w-3.5 text-slate-500" />
              <span>School Settings</span>
            </Link>
            <Link
              href="/dashboard/import"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Bulk Data Import</span>
            </Link>
          </div>
        </section>

        {/* Class-wise Strength Overview */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Class-wise Strength
              </h2>
              <p className="text-xs text-slate-500">
                Active enrollments ({stats?.activeSessionName ?? activeSession?.name ?? "Session"})
              </p>
            </div>
            <Link
              href="/dashboard/students"
              className="text-xs font-semibold text-indigo-700 hover:underline"
            >
              View All
            </Link>
          </div>

          {isLoadingStats ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading class strength...
            </div>
          ) : !stats || stats.classStrength.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No active classes yet.{" "}
              <Link
                href="/dashboard/classes"
                className="font-semibold text-indigo-700 hover:underline"
              >
                Add classes
              </Link>{" "}
              to track enrollment strength.
            </div>
          ) : (
            <ul className="mt-4 max-h-80 space-y-3 overflow-y-auto pr-1">
              {stats.classStrength.map((cls) => {
                const pct = Math.round(
                  (cls.enrolled_count / maxClassCount) * 100
                );
                return (
                  <li key={cls.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">
                        {cls.name} - {cls.section}
                      </span>
                      <span className="font-mono font-semibold text-slate-600">
                        {cls.enrolled_count}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                        style={{
                          width: `${cls.enrolled_count > 0 ? Math.max(pct, 6) : 0}%`,
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
