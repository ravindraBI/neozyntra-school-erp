"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  IndianRupee,
  Layers,
  Settings,
  UserCheck,
  UserMinus,
  Users,
} from "lucide-react";
import {
  InlineErrorState,
  SkeletonBar,
} from "@/components/ui/AsyncStates";
import type { DashboardAnalyticsResponse } from "@/types/analytics";
import { formatShortDate, getPlanMeta } from "@/components/super-admin/helpers";
import { formatINR } from "@/lib/fees/calc";
import { getFirstNameTitleCase, toTitleCase } from "@/lib/format/text";
import { formatExamStatusLabel } from "@/types/exams";
import type { DashboardStatsResponse } from "@/types/students";
import { DashboardCharts } from "./DashboardCharts";
import {
  ClassCapacityHeatmapCard,
  DashboardQuickOpsPills,
} from "./DashboardQuickOps";
import { LivePeriodGrid } from "./LivePeriodGrid";
import { useSchoolContext } from "./SchoolContextProvider";

interface IstClockState {
  greeting: string;
  dateLabel: string;
  timeLabel: string;
}

function readIstClock(): IstClockState {
  const now = new Date();
  const hour = Number(
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hour12: false,
    }).format(now)
  );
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
    activeSessionId,
    profile,
    subscription,
  } = useSchoolContext();

  const [clock, setClock] = useState<IstClockState | null>(null);
  const [checklistExpanded, setChecklistExpanded] = useState(false);

  useEffect(() => {
    setClock(readIstClock());
    const id = window.setInterval(() => setClock(readIstClock()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const qs = activeSessionId
    ? `?sessionId=${encodeURIComponent(activeSessionId)}`
    : "";

  const {
    data: stats,
    error: statsError,
    isLoading: isLoadingStats,
    isValidating: isValidatingStats,
    mutate: mutateStats,
  } = useSWR<DashboardStatsResponse>(`/api/school/dashboard-stats${qs}`);
  const {
    data: analytics,
    error: analyticsError,
    isLoading: isLoadingAnalytics,
    isValidating: isValidatingAnalytics,
    mutate: mutateAnalytics,
  } = useSWR<DashboardAnalyticsResponse>(`/api/school/dashboard-analytics${qs}`);

  const statsInitialLoading = isLoadingStats && !stats;
  const statsFailedNoData = Boolean(statsError) && !stats;

  const planMeta = getPlanMeta(school.plan_type);
  const firstName = getFirstNameTitleCase(profile.full_name || profile.email);
  const displaySchoolName = toTitleCase(school.name) || school.name;

  const canFees =
    profile.role === "school_admin" || profile.role === "accountant";
  const canAttendance =
    profile.role === "school_admin" ||
    profile.role === "supervisor" ||
    profile.role === "teacher";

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
        ? "Logo active across receipts and ID cards."
        : "Upload PNG/JPG/WEBP logo (max 2 MB).",
      done: logoUploaded,
      href: "/dashboard/settings?tab=branding",
      cta: logoUploaded ? "Change" : "Upload",
    },
    {
      id: "timings",
      title: "Address & Timings Configured",
      description: addressAndTimingsDone
        ? `${settings?.school_start_time.slice(0, 5)} – ${settings?.school_end_time.slice(0, 5)}`
        : "Add address, timings, and prefixes.",
      done: addressAndTimingsDone,
      href: "/dashboard/settings?tab=branding",
      cta: addressAndTimingsDone ? "Review" : "Configure",
    },
    {
      id: "session",
      title: "Current Academic Session",
      description: currentSessionActive
        ? `Current: ${sessions.find((s) => s.is_current)?.name}`
        : "Mark an academic session as current.",
      done: currentSessionActive,
      href: "/dashboard/settings?tab=rules",
      cta: currentSessionActive ? "Manage" : "Set",
    },
    {
      id: "classes",
      title: "Classes Added",
      description: classesAdded
        ? `${stats?.classesCount ?? 0} active section(s) ready.`
        : "Create or bulk-import classes.",
      done: classesAdded,
      href: "/dashboard/classes",
      cta: classesAdded ? "Manage" : "Add",
    },
    {
      id: "teachers",
      title: "Teachers Added",
      description: teachersAdded
        ? `${stats?.teachersCount ?? 0} active faculty on board.`
        : "Add faculty or bulk import Excel.",
      done: teachersAdded,
      href: "/dashboard/teachers",
      cta: teachersAdded ? "Manage" : "Add",
    },
    {
      id: "students",
      title: "Students Admitted",
      description: studentsAdded
        ? `${activeStudents} active student(s) enrolled.`
        : "Admit or bulk import students.",
      done: studentsAdded,
      href: "/dashboard/admissions",
      cta: studentsAdded ? "Directory" : "Admit",
    },
  ];

  const completedCount = checklistItems.filter((item) => item.done).length;
  const progressPercent = Math.round(
    (completedCount / checklistItems.length) * 100
  );

  const examPct =
    stats?.exams.examId && stats.exams.totalScheduledPapers > 0
      ? Math.min(
          100,
          Math.round(
            (stats.exams.completedPapers / stats.exams.totalScheduledPapers) *
              100
          )
        )
      : 0;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      {/* Light Airy Greeting Header (Zero heavy dark banner!) */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[28px]">
            {clock ? clock.greeting : "Welcome"}, {firstName}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-700">
              {displaySchoolName}
            </span>
            <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              {school.school_code}
            </span>
            {clock && (
              <span className="tabular-nums">
                · {clock.dateLabel}
              </span>
            )}
            <span className="hidden rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 sm:inline-flex">
              {planMeta.label} · Valid {formatShortDate(subscription.validUntilDate)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canAttendance && (
            <Link
              href="/dashboard/attendance"
              className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <ClipboardCheck className="h-3.5 w-3.5 text-[#3B5BFD]" />
              Mark Attendance
            </Link>
          )}
          {canFees && (
            <Link
              href="/dashboard/fees"
              className="nz-accent-btn inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-bold shadow-md shadow-indigo-500/25 transition"
            >
              <IndianRupee className="h-3.5 w-3.5" />
              Collect Fee
            </Link>
          )}
        </div>
      </header>

      {/* Inline error when dashboard stats fail */}
      {statsError && (
        <InlineErrorState
          message={
            statsError instanceof Error
              ? statsError.message
              : "Failed to load dashboard statistics."
          }
          onRetry={() => void mutateStats()}
          retrying={isValidatingStats}
          compact
        />
      )}

      {/* Hero Bento KPI Grid */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {/* #1 Electric Indigo/Blue Gradient Hero Card: Today's Collection */}
        <Link
          href="/dashboard/fees"
          className="group relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#3B5BFD] to-[#5B4DF7] p-4 text-white shadow-lg shadow-indigo-500/25 transition hover:-translate-y-0.5 hover:shadow-xl sm:p-5"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-white/15 blur-xl"
          />
          <div className="relative flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-100 sm:text-[11px]">
              Today&apos;s Fees
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-[#3B5BFD] shadow-sm">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <p className="relative mt-2.5 text-xl font-extrabold tabular-nums sm:text-2xl">
            {statsInitialLoading ? (
              <span className="inline-block h-7 w-28 animate-pulse rounded bg-white/25" />
            ) : statsFailedNoData ? (
              "—"
            ) : (
              formatINR(stats?.fees.todayCollection ?? 0)
            )}
          </p>
          <span className="relative mt-2 inline-flex rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold tabular-nums text-white backdrop-blur">
            {statsInitialLoading ? (
              <span className="inline-block h-3 w-20 animate-pulse rounded bg-white/30" />
            ) : statsFailedNoData ? (
              "Mo: —"
            ) : (
              `Mo: ${formatINR(stats?.fees.monthCollection ?? 0)}`
            )}
          </span>
        </Link>

        {/* 2. Active Students */}
        <Link
          href="/dashboard/students"
          className="erp-card erp-card-interactive group rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Students
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <GraduationCap className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {statsInitialLoading ? (
              <SkeletonBar className="h-7 w-20" />
            ) : statsFailedNoData ? (
              "—"
            ) : (
              activeStudents.toLocaleString("en-IN")
            )}
          </p>
          <span className="mt-2 inline-flex rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold tabular-nums text-indigo-700">
            {statsInitialLoading ? (
              <SkeletonBar className="h-3 w-16" />
            ) : statsFailedNoData ? (
              "—"
            ) : (
              `${quotaPct}% of ${maxStudents}`
            )}
          </span>
        </Link>

        {/* 3. Pending Fees */}
        <Link
          href="/dashboard/fees?tab=defaulters"
          className="erp-card erp-card-interactive group rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Pending Fees
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-xl font-extrabold tabular-nums text-rose-600 sm:text-2xl">
            {statsInitialLoading ? (
              <SkeletonBar className="h-7 w-28" />
            ) : statsFailedNoData ? (
              "—"
            ) : (
              formatINR(stats?.fees.pendingFees ?? 0)
            )}
          </p>
          <span className="mt-2 inline-flex items-center gap-0.5 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
            Defaulters <ArrowRight className="h-2.5 w-2.5" />
          </span>
        </Link>

        {/* 4. Attendance */}
        <Link
          href="/dashboard/attendance"
          className="erp-card erp-card-interactive group rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Attendance
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <ClipboardCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {statsInitialLoading ? (
              <SkeletonBar className="h-7 w-16" />
            ) : stats && stats.attendance.studentAttendancePct !== null ? (
              `${stats.attendance.studentAttendancePct}%`
            ) : (
              "—"
            )}
          </p>
          <span className="mt-2 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold tabular-nums text-emerald-700">
            {statsInitialLoading ? (
              <SkeletonBar className="h-3 w-20" />
            ) : !stats ? (
              "—"
            ) : (
              `${stats.attendance.classesMarked}/${stats.attendance.totalClasses ?? stats.classesCount} marked`
            )}
          </span>
        </Link>

        {/* 5. Teachers */}
        <Link
          href="/dashboard/teachers"
          className="erp-card erp-card-interactive group rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Teachers
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {statsInitialLoading ? (
              <SkeletonBar className="h-7 w-14" />
            ) : !stats ? (
              "—"
            ) : (
              stats.teachersCount.toLocaleString("en-IN")
            )}
          </p>
          <span className="mt-2 inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700">
            Faculty →
          </span>
        </Link>

        {/* 6. Staff Present Today */}
        <Link
          href="/dashboard/attendance?tab=staff"
          className="erp-card erp-card-interactive group rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Staff Today
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
              <UserCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {statsInitialLoading ? (
              <SkeletonBar className="h-7 w-16" />
            ) : !stats ? (
              "—"
            ) : stats.attendance.staffMarked ? (
              `${stats.attendance.staffPresent}/${stats.attendance.totalTeachers}`
            ) : (
              `0/${stats.teachersCount}`
            )}
          </p>
          <span className="mt-2 inline-flex rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700">
            {statsInitialLoading ? (
              <SkeletonBar className="h-3 w-16" />
            ) : !stats ? (
              "—"
            ) : stats.attendance.staffAbsent + stats.attendance.staffOnLeave >
              0 ? (
              `${stats.attendance.staffAbsent + stats.attendance.staffOnLeave} absent`
            ) : stats.attendance.staffMarked ? (
              "All present"
            ) : (
              "Unmarked"
            )}
          </span>
        </Link>

        {/* 7. Active Classes */}
        <Link
          href="/dashboard/classes"
          className="erp-card erp-card-interactive group rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Classes
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {statsInitialLoading ? (
              <SkeletonBar className="h-7 w-14" />
            ) : !stats ? (
              "—"
            ) : (
              stats.classesCount.toLocaleString("en-IN")
            )}
          </p>
          <span className="mt-2 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
            Sections →
          </span>
        </Link>

        {/* 8. TC / Alumni */}
        <Link
          href="/dashboard/tc"
          className="erp-card erp-card-interactive group rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              TC / Alumni
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <UserMinus className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-xl font-extrabold tabular-nums text-slate-900 sm:text-2xl">
            {statsInitialLoading ? (
              <SkeletonBar className="h-7 w-14" />
            ) : !stats ? (
              "—"
            ) : (
              stats.tcDiscontinuedCount.toLocaleString("en-IN")
            )}
          </p>
          <span className="mt-2 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
            Certificates →
          </span>
        </Link>
      </section>

      {/* Quick Ops Action Pills (Absent Today, Unmarked Classes, Birthdays) */}
      <DashboardQuickOpsPills
        sessionId={activeSessionId}
        schoolName={school.name}
      />

      {/* Smart Alert Pills */}
      {stats && (
        <section className="grid gap-2.5 sm:grid-cols-3">
          <Link
            href="/dashboard/substitutes"
            className={`flex items-center justify-between rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
              stats.redFlags.uncoveredAbsentPeriods > 0
                ? "border-rose-300 bg-rose-50 text-rose-800"
                : "border-slate-200/80 bg-white text-slate-600"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {stats.redFlags.uncoveredAbsentPeriods > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              )}
              Uncovered Absent Periods
            </span>
            <span className="font-mono tabular-nums">
              {stats.redFlags.uncoveredAbsentPeriods}
            </span>
          </Link>
          <Link
            href="/dashboard/attendance"
            className={`flex items-center justify-between rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
              stats.redFlags.unmarkedAttendanceClasses > 0
                ? "border-amber-300 bg-amber-50 text-amber-800"
                : "border-slate-200/80 bg-white text-slate-600"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {stats.redFlags.unmarkedAttendanceClasses > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              )}
              Unmarked Classes Today
            </span>
            <span className="font-mono tabular-nums">
              {stats.redFlags.unmarkedAttendanceClasses}
            </span>
          </Link>
          <Link
            href="/dashboard/fees?tab=defaulters"
            className={`flex items-center justify-between rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
              stats.redFlags.overdueDefaultersCount > 0
                ? "border-rose-300 bg-rose-50 text-rose-800"
                : "border-slate-200/80 bg-white text-slate-600"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {stats.redFlags.overdueDefaultersCount > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              )}
              Overdue Fee Defaulters
            </span>
            <span className="font-mono tabular-nums">
              {stats.redFlags.overdueDefaultersCount}
            </span>
          </Link>
        </section>
      )}

      {/* Analytics Row: Trend + Donut Rings */}
      <DashboardCharts
        analytics={analytics ?? null}
        attendancePctToday={stats?.attendance.studentAttendancePct ?? null}
        isLoading={isLoadingAnalytics && !analytics}
        isStatsLoading={statsInitialLoading}
        hasStats={Boolean(stats)}
        error={
          analyticsError
            ? analyticsError instanceof Error
              ? analyticsError.message
              : "Failed to load analytics."
            : null
        }
        isRetrying={isValidatingAnalytics}
        onRetry={() => void mutateAnalytics()}
      />

      {/* Exams Compact Bar */}
      <section className="erp-card flex flex-col gap-3 rounded-2xl px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Award className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-slate-900">
              Exams &amp; Marks Progress{" "}
              {stats?.exams.examId && (
                <span className="ml-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                  {formatExamStatusLabel(stats.exams.examStatus ?? "")}
                </span>
              )}
            </p>
            <p className="text-[11px] tabular-nums text-slate-500">
              {statsInitialLoading ? (
                <SkeletonBar className="mt-0.5 h-3 w-44" />
              ) : !stats ? (
                "Unable to load exam progress."
              ) : stats.exams.examId ? (
                `${stats.exams.examName} · ${stats.exams.completedPapers}/${stats.exams.totalScheduledPapers} papers entered`
              ) : (
                "No active exam in this session yet."
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {stats?.exams.examId && stats.exams.totalScheduledPapers > 0 && (
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#3B5BFD] to-violet-500"
                  style={{ width: `${examPct}%` }}
                />
              </div>
              <span className="font-mono text-xs font-bold tabular-nums">
                {examPct}%
              </span>
            </div>
          )}
          <Link
            href="/dashboard/exams"
            className="nz-accent-btn inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold"
          >
            Open Exams <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </section>

      {/* Live Period Command Grid */}
      <LivePeriodGrid istTimeLabel={clock?.timeLabel ?? null} />

      {/* Bottom Row: Readiness Checklist + Class-wise Strength */}
      <div className="grid gap-4 lg:grid-cols-12">
        <section className="erp-card rounded-3xl p-4 sm:p-5 lg:col-span-7">
          {statsInitialLoading ? (
            <div className="space-y-3" aria-busy="true">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                <div className="space-y-1.5">
                  <SkeletonBar className="h-4 w-44" />
                  <SkeletonBar className="h-3 w-28" />
                </div>
                <SkeletonBar className="h-4 w-24" />
              </div>
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center justify-between py-2">
                  <div className="space-y-1.5">
                    <SkeletonBar className="h-3.5 w-40" />
                    <SkeletonBar className="h-2.5 w-52" />
                  </div>
                  <SkeletonBar className="h-7 w-16 rounded-xl" />
                </div>
              ))}
            </div>
          ) : completedCount === checklistItems.length && !checklistExpanded ? (
            <button
              type="button"
              onClick={() => setChecklistExpanded(true)}
              className="flex w-full items-center justify-between gap-3 rounded-2xl bg-emerald-50/90 px-4 py-2.5 text-left transition hover:bg-emerald-100/80"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                School Setup Complete · {completedCount}/{checklistItems.length}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                Expand <ChevronDown className="h-3.5 w-3.5" />
              </span>
            </button>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    School Readiness Checklist
                  </h2>
                  <p className="text-xs text-slate-500">
                    Live setup status
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold tabular-nums text-slate-700">
                    {completedCount}/{checklistItems.length}
                  </span>
                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  {completedCount === checklistItems.length && (
                    <button
                      type="button"
                      onClick={() => setChecklistExpanded(false)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
              <ul className="mt-3 divide-y divide-slate-100">
                {checklistItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      {item.done ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                      ) : (
                        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900">
                          {item.title}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {item.description}
                        </p>
                      </div>
                    </div>
                    <Link
                      href={item.href}
                      className={`shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-bold ${
                        item.done
                          ? "border border-slate-200 bg-white text-slate-600"
                          : "nz-accent-btn"
                      }`}
                    >
                      {item.cta}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex gap-2 border-t border-slate-100 pt-3">
                <Link
                  href="/dashboard/settings"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <Settings className="h-3.5 w-3.5" /> Settings
                </Link>
                <Link
                  href="/dashboard/import"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Bulk Import
                </Link>
              </div>
            </>
          )}
        </section>

        <ClassCapacityHeatmapCard sessionId={activeSessionId} />
      </div>
    </div>
  );
}
