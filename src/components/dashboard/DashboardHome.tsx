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
  const studentBreakdown = stats?.studentsBreakdown;
  const boysCount = studentBreakdown?.boys ?? 0;
  const girlsCount = studentBreakdown?.girls ?? 0;
  const tcIssuedCount = studentBreakdown?.tcIssued ?? 0;
  const discontinuedCount = studentBreakdown?.discontinued ?? 0;
  const totalEnrolledCount =
    studentBreakdown?.totalEnrolled ??
    activeStudents + (stats?.tcDiscontinuedCount ?? 0);
  const studentTeacherRatio =
    stats && stats.teachersCount > 0
      ? Math.round(activeStudents / stats.teachersCount)
      : null;
  const avgClassStrength =
    stats && stats.classesCount > 0
      ? Math.round(activeStudents / stats.classesCount)
      : null;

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
      {/* Light Airy Greeting Header */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#171717] dark:text-[#F5F5F5] sm:text-[26px]">
            {clock ? clock.greeting : "Welcome"}, {firstName}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#666666] dark:text-[#A1A1AA]">
            <span className="font-semibold text-[#171717] dark:text-[#E5E5E5]">
              {displaySchoolName}
            </span>
            <span className="rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#171717] dark:text-[#D4D4D8]">
              {school.school_code}
            </span>
            {clock && (
              <span className="tabular-nums">
                · {clock.dateLabel}
              </span>
            )}
            <span className="hidden items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-medium text-[#52525B] dark:text-[#A1A1AA] sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {planMeta.label} · Valid {formatShortDate(subscription.validUntilDate)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canAttendance && (
            <Link
              href="/dashboard/attendance"
              className="ui-press inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-[var(--shadow-card)] hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:border-[#2C2C30] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:hover:border-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <ClipboardCheck className="h-3.5 w-3.5 stroke-[2] text-indigo-700 dark:text-indigo-300" />
              Mark Attendance
            </Link>
          )}
          {canFees && (
            <Link
              href="/dashboard/fees"
              className="nz-accent-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold shadow-[var(--shadow-card)]"
            >
              <IndianRupee className="h-3.5 w-3.5 stroke-[1.75]" />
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

      {/* Actionable Flowora-Inspired Bento KPI Grid */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {/* 1. STUDENTS */}
        <Link
          href="/dashboard/students"
          className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] transition-[border-color,box-shadow,transform] duration-150 hover:border-[var(--border-hover)] hover:shadow-[var(--shadow-card-hover)] sm:p-5"
        >
          <span
            aria-hidden="true"
            className="nz-kpi-hairline absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-indigo-500 to-blue-500"
          />
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-[#A1A1AA]">
                Students
              </span>
              <span className="nz-icon-well flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-200/80 bg-indigo-100 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/20 dark:text-indigo-300">
                <GraduationCap className="h-4 w-4 stroke-[2]" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              <p className="text-2xl font-bold tracking-tight tabular-nums text-[#0F172A] dark:text-[#F5F5F5]">
                {statsInitialLoading ? (
                  <SkeletonBar className="h-7 w-20" />
                ) : statsFailedNoData ? (
                  "—"
                ) : (
                  activeStudents.toLocaleString("en-IN")
                )}
              </p>
              <span className="text-[11px] font-medium text-[#64748B] dark:text-[#A1A1AA]">
                Active
              </span>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-[var(--border)] pt-2.5 text-[11px] tabular-nums text-[#475569] dark:text-[#A1A1AA]">
            {statsInitialLoading ? (
              <SkeletonBar className="h-3.5 w-full" />
            ) : statsFailedNoData ? (
              <span>Breakdown unavailable</span>
            ) : (
              <>
                <span className="font-medium text-[#0F172A] dark:text-[#E5E5E5]">
                  B: {boysCount.toLocaleString("en-IN")} / G:{" "}
                  {girlsCount.toLocaleString("en-IN")}
                </span>
                <span className="text-[#CBD5E1] dark:text-[#3F3F46]">·</span>
                <span>TC ({tcIssuedCount.toLocaleString("en-IN")})</span>
                <span className="text-[#CBD5E1] dark:text-[#3F3F46]">·</span>
                <span>Enrolled {totalEnrolledCount.toLocaleString("en-IN")}</span>
              </>
            )}
          </div>
        </Link>

        {/* 2. PENDING FEES */}
        <Link
          href="/dashboard/fees?tab=defaulters"
          className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] transition-[border-color,box-shadow,transform] duration-150 hover:border-[var(--border-hover)] hover:shadow-[var(--shadow-card-hover)] sm:p-5"
        >
          <span
            aria-hidden="true"
            className="nz-kpi-hairline absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-rose-500 to-amber-500"
          />
          <div>
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-[#A1A1AA]"
                title="Gross pending: Old Arrears across all families + Current Session unpaid/partial student dues (before family-level concessions & 3rd-child auto-waivers)"
              >
                Pending Fees (Gross)
              </span>
              <span className="nz-icon-well flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rose-200/80 bg-rose-100 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/20 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 stroke-[2]" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              <p className="text-2xl font-bold tracking-tight tabular-nums text-[#0F172A] dark:text-[#F5F5F5]">
                {statsInitialLoading ? (
                  <SkeletonBar className="h-7 w-28" />
                ) : statsFailedNoData ? (
                  "—"
                ) : (
                  formatINR(stats?.fees.pendingFees ?? 0)
                )}
              </p>
            </div>
          </div>
          <div className="mt-3 space-y-1 border-t border-[var(--border)] pt-2.5 text-[11px] tabular-nums text-[#475569] dark:text-[#A1A1AA]">
            {statsInitialLoading ? (
              <SkeletonBar className="h-3.5 w-full" />
            ) : statsFailedNoData ? (
              <span>Breakdown unavailable</span>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                    {(stats?.fees.defaultersCount ?? stats?.redFlags.overdueDefaultersCount ?? 0).toLocaleString("en-IN")} Defaulters
                  </span>
                  <span className="text-amber-700 dark:text-amber-400">
                    Old: {formatINR(stats?.fees.oldArrearsPending ?? 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10.5px] text-[#64748B] dark:text-[#A1A1AA]">
                  <span>
                    Session Dues:{" "}
                    <strong className="font-semibold text-[#0F172A] dark:text-[#E5E5E5]">
                      {formatINR(
                        stats?.fees.currentSessionPending ??
                          stats?.fees.pendingFees ??
                          0
                      )}
                    </strong>
                    <span className="ml-1 text-[9.5px] opacity-75">
                      (pre-waiver)
                    </span>
                  </span>
                  <ArrowRight className="h-3 w-3 opacity-60 transition-transform group-hover:translate-x-0.5" />
                </div>
              </>
            )}
          </div>
        </Link>

        {/* 3. TODAY'S FEES */}
        <Link
          href="/dashboard/fees"
          className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] transition-[border-color,box-shadow,transform] duration-150 hover:border-[var(--border-hover)] hover:shadow-[var(--shadow-card-hover)] sm:p-5"
        >
          <span
            aria-hidden="true"
            className="nz-kpi-hairline absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-emerald-500 to-teal-500"
          />
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-[#A1A1AA]">
                Today&apos;s Fees
              </span>
              <span className="nz-icon-well flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200/80 bg-emerald-100 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300">
                <IndianRupee className="h-4 w-4 stroke-[2]" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-[#0F172A] dark:text-[#F5F5F5]">
              {statsInitialLoading ? (
                <SkeletonBar className="h-7 w-28" />
              ) : statsFailedNoData ? (
                "—"
              ) : (
                formatINR(stats?.fees.todayCollection ?? 0)
              )}
            </p>
          </div>
          <div className="mt-3 space-y-1 border-t border-[var(--border)] pt-2.5 text-[11px] tabular-nums text-[#475569] dark:text-[#A1A1AA]">
            {statsInitialLoading ? (
              <SkeletonBar className="h-3.5 w-full" />
            ) : statsFailedNoData ? (
              <span>Breakdown unavailable</span>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span>
                    Cash:{" "}
                    <strong className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatINR(stats?.fees.todayCash ?? 0)}
                    </strong>
                  </span>
                  <span>
                    Online:{" "}
                    <strong className="font-semibold text-indigo-700 dark:text-indigo-400">
                      {formatINR(stats?.fees.todayOnline ?? 0)}
                    </strong>
                  </span>
                </div>
                <div className="text-[10.5px] text-[#64748B] dark:text-[#A1A1AA]">
                  This Month:{" "}
                  <strong className="font-semibold text-[#0F172A] dark:text-[#E5E5E5]">
                    {formatINR(stats?.fees.monthCollection ?? 0)}
                  </strong>
                </div>
              </>
            )}
          </div>
        </Link>

        {/* 4. ATTENDANCE */}
        <Link
          href="/dashboard/attendance"
          className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] transition-[border-color,box-shadow,transform] duration-150 hover:border-[var(--border-hover)] hover:shadow-[var(--shadow-card-hover)] sm:p-5"
        >
          <span
            aria-hidden="true"
            className="nz-kpi-hairline absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-sky-500 to-indigo-500"
          />
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-[#A1A1AA]">
                Attendance
              </span>
              <span className="nz-icon-well flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-200/80 bg-sky-100 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/20 dark:text-sky-300">
                <ClipboardCheck className="h-4 w-4 stroke-[2]" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-[#0F172A] dark:text-[#F5F5F5]">
              {statsInitialLoading ? (
                <SkeletonBar className="h-7 w-16" />
              ) : stats && stats.attendance.studentAttendancePct !== null ? (
                `${stats.attendance.studentAttendancePct}%`
              ) : (
                "—"
              )}
            </p>
          </div>
          <div className="mt-3 space-y-1 border-t border-[var(--border)] pt-2.5 text-[11px] tabular-nums text-[#475569] dark:text-[#A1A1AA]">
            {statsInitialLoading ? (
              <SkeletonBar className="h-3.5 w-full" />
            ) : !stats ? (
              <span>Breakdown unavailable</span>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[#0F172A] dark:text-[#E5E5E5]">
                    Classes: {stats.attendance.classesMarked}/
                    {stats.attendance.totalClasses ?? stats.classesCount}
                  </span>
                  <span className="text-[10.5px] text-[#64748B] dark:text-[#A1A1AA]">
                    marked
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10.5px]">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    P: {stats.attendance.presentStudents.toLocaleString("en-IN")}
                  </span>
                  <span className="text-[#CBD5E1] dark:text-[#3F3F46]">·</span>
                  <span className="font-semibold text-rose-700 dark:text-rose-400">
                    A: {stats.attendance.absentStudents.toLocaleString("en-IN")}
                  </span>
                </div>
              </>
            )}
          </div>
        </Link>

        {/* 5. Teachers */}
        <Link
          href="/dashboard/teachers"
          className="group relative flex items-center justify-between gap-3 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-hover)] hover:shadow-[var(--shadow-card-hover)]"
        >
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-[#A1A1AA]">
              Teachers
            </span>
            <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[#0F172A] dark:text-[#F5F5F5]">
              {statsInitialLoading ? (
                <SkeletonBar className="h-6 w-12" />
              ) : !stats ? (
                "—"
              ) : (
                stats.teachersCount.toLocaleString("en-IN")
              )}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-[#64748B] dark:text-[#A1A1AA]">
              {studentTeacherRatio !== null
                ? `Ratio ${studentTeacherRatio}:1 students`
                : "Active faculty"}
            </p>
          </div>
          <span className="nz-icon-well flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-violet-200/80 bg-violet-100 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/20 dark:text-violet-300">
            <Users className="h-5 w-5 stroke-[2]" />
          </span>
        </Link>

        {/* 6. Staff Present Today */}
        <Link
          href="/dashboard/attendance?tab=staff"
          className="group relative flex items-center justify-between gap-3 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-hover)] hover:shadow-[var(--shadow-card-hover)]"
        >
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-[#A1A1AA]">
              Staff Today
            </span>
            <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[#0F172A] dark:text-[#F5F5F5]">
              {statsInitialLoading ? (
                <SkeletonBar className="h-6 w-16" />
              ) : !stats ? (
                "—"
              ) : stats.attendance.staffMarked ? (
                `${stats.attendance.staffPresent}/${stats.attendance.totalTeachers}`
              ) : (
                `0/${stats.teachersCount}`
              )}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-[#64748B] dark:text-[#A1A1AA]">
              {statsInitialLoading ? (
                <SkeletonBar className="h-3 w-16" />
              ) : !stats ? (
                "—"
              ) : stats.attendance.staffAbsent + stats.attendance.staffOnLeave >
                0 ? (
                `${stats.attendance.staffAbsent} absent · ${stats.attendance.staffOnLeave} leave`
              ) : stats.attendance.staffMarked ? (
                "All present today"
              ) : (
                "Pending mark"
              )}
            </p>
          </div>
          <span className="nz-icon-well flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-teal-200/80 bg-teal-100 text-teal-700 dark:border-teal-500/30 dark:bg-teal-500/20 dark:text-teal-300">
            <UserCheck className="h-5 w-5 stroke-[2]" />
          </span>
        </Link>

        {/* 7. Active Classes */}
        <Link
          href="/dashboard/classes"
          className="group relative flex items-center justify-between gap-3 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-hover)] hover:shadow-[var(--shadow-card-hover)]"
        >
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-[#A1A1AA]">
              Classes
            </span>
            <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[#0F172A] dark:text-[#F5F5F5]">
              {statsInitialLoading ? (
                <SkeletonBar className="h-6 w-12" />
              ) : !stats ? (
                "—"
              ) : (
                stats.classesCount.toLocaleString("en-IN")
              )}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-[#64748B] dark:text-[#A1A1AA]">
              {avgClassStrength !== null
                ? `Avg ${avgClassStrength} / section`
                : "Active sections"}
            </p>
          </div>
          <span className="nz-icon-well flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-200/80 bg-blue-100 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/20 dark:text-blue-300">
            <Layers className="h-5 w-5 stroke-[2]" />
          </span>
        </Link>

        {/* 8. TC / Alumni */}
        <Link
          href="/dashboard/tc"
          className="group relative flex items-center justify-between gap-3 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-hover)] hover:shadow-[var(--shadow-card-hover)]"
        >
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-[#A1A1AA]">
              TC / Alumni
            </span>
            <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[#0F172A] dark:text-[#F5F5F5]">
              {statsInitialLoading ? (
                <SkeletonBar className="h-6 w-12" />
              ) : !stats ? (
                "—"
              ) : (
                stats.tcDiscontinuedCount.toLocaleString("en-IN")
              )}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-[#64748B] dark:text-[#A1A1AA]">
              {statsInitialLoading ? (
                <SkeletonBar className="h-3 w-20" />
              ) : studentBreakdown ? (
                `${tcIssuedCount} TC · ${discontinuedCount} left`
              ) : (
                "Certificates & exits"
              )}
            </p>
          </div>
          <span className="nz-icon-well flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-200/80 bg-amber-100 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300">
            <UserMinus className="h-5 w-5 stroke-[2]" />
          </span>
        </Link>
      </section>

      {/* Quick Ops Action Pills (Absent Today, Unmarked Classes, Birthdays) */}
      <DashboardQuickOpsPills
        sessionId={activeSessionId}
        schoolName={school.name}
      />

      {/* Non-duplicate Operational Alert Row (Uncovered Absent Periods & Overdue Fee Defaulters only) */}
      {stats && (
        <section className="grid gap-2.5 sm:grid-cols-2">
          <Link
            href="/dashboard/substitutes"
            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs font-medium text-[#171717] shadow-[var(--shadow-card)] transition-colors duration-150 hover:border-[var(--border-hover)] hover:bg-[var(--surface-muted)] dark:text-[#F5F5F5]"
          >
            <span className="inline-flex items-center gap-2">
              {stats.redFlags.uncoveredAbsentPeriods > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5 stroke-[1.75] text-rose-600 dark:text-rose-400" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 stroke-[1.75] text-emerald-600 dark:text-emerald-400" />
              )}
              <span>Uncovered Absent Periods</span>
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                stats.redFlags.uncoveredAbsentPeriods > 0
                  ? "border-rose-200 bg-rose-500/10 text-rose-700 dark:border-rose-500/25 dark:text-rose-400"
                  : "border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] dark:text-[#A1A1AA]"
              }`}
            >
              {stats.redFlags.uncoveredAbsentPeriods}
            </span>
          </Link>
          <Link
            href="/dashboard/fees?tab=defaulters"
            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs font-medium text-[#171717] shadow-[var(--shadow-card)] transition-colors duration-150 hover:border-[var(--border-hover)] hover:bg-[var(--surface-muted)] dark:text-[#F5F5F5]"
          >
            <span className="inline-flex items-center gap-2">
              {stats.redFlags.overdueDefaultersCount > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5 stroke-[1.75] text-amber-600 dark:text-amber-400" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 stroke-[1.75] text-emerald-600 dark:text-emerald-400" />
              )}
              <span>Overdue Fee Defaulters</span>
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                stats.redFlags.overdueDefaultersCount > 0
                  ? "border-amber-200 bg-amber-500/10 text-amber-700 dark:border-amber-500/25 dark:text-amber-400"
                  : "border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] dark:text-[#A1A1AA]"
              }`}
            >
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
      <section className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="nz-icon-well flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-violet-200/80 bg-violet-100 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/20 dark:text-violet-300">
            <Award className="h-4 w-4 stroke-[2]" />
          </span>
          <div>
            <p className="text-xs font-semibold text-[#171717] dark:text-[#F5F5F5]">
              Exams &amp; Marks Progress{" "}
              {stats?.exams.examId && (
                <span className="ml-1 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                  {formatExamStatusLabel(stats.exams.examStatus ?? "")}
                </span>
              )}
            </p>
            <p className="text-[11px] tabular-nums text-[#737373] dark:text-[#A1A1AA]">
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
              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--surface-subtle)] dark:bg-[#262626]">
                <div
                  className="h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{ width: `${examPct}%`, backgroundColor: "var(--accent)" }}
                />
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#171717] dark:text-[#F5F5F5]">
                {examPct}%
              </span>
            </div>
          )}
          <Link
            href="/dashboard/exams"
            className="nz-accent-btn inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold"
          >
            Open Exams <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </section>

      {/* Live Period Command Grid */}
      <LivePeriodGrid istTimeLabel={clock?.timeLabel ?? null} />

      {/* Bottom Row: Readiness Checklist (self-start) + Class-wise Strength */}
      <div className="grid items-start gap-4 lg:grid-cols-12">
        <section
          className={`self-start rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)] lg:col-span-7 ${
            !statsInitialLoading &&
            completedCount === checklistItems.length &&
            !checklistExpanded
              ? "overflow-hidden p-0"
              : "p-4 sm:p-5"
          }`}
        >
          {statsInitialLoading ? (
            <div className="space-y-3" aria-busy="true">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3.5">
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
                  <SkeletonBar className="h-7 w-16 rounded-lg" />
                </div>
              ))}
            </div>
          ) : completedCount === checklistItems.length && !checklistExpanded ? (
            <button
              type="button"
              onClick={() => setChecklistExpanded(true)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-[var(--surface-muted)] dark:bg-[#121212] dark:hover:bg-[#1A1A1A]"
            >
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#171717] dark:text-[#F5F5F5]">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-emerald-200 bg-emerald-500/10 text-emerald-600 dark:border-emerald-500/25 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5 stroke-[1.75]" />
                </span>
                <span>
                  School Setup Complete ·{" "}
                  <span className="tabular-nums">
                    {completedCount}/{checklistItems.length}
                  </span>
                </span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Expand <ChevronDown className="h-3 w-3" />
              </span>
            </button>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3.5">
                <div>
                  <h2 className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
                    School Readiness Checklist
                  </h2>
                  <p className="text-xs text-[#737373] dark:text-[#A1A1AA]">
                    Live setup status
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold tabular-nums text-[#171717] dark:text-[#F5F5F5]">
                    {completedCount}/{checklistItems.length}
                  </span>
                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--surface-subtle)] dark:bg-[#262626]">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  {completedCount === checklistItems.length && (
                    <button
                      type="button"
                      onClick={() => setChecklistExpanded(false)}
                      className="rounded-lg p-1 text-[#737373] hover:bg-[var(--surface-muted)] dark:text-[#A1A1AA]"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
              <ul className="mt-2 divide-y divide-[var(--border)]">
                {checklistItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      {item.done ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 stroke-[1.75] text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Circle className="mt-0.5 h-4 w-4 shrink-0 stroke-[1.75] text-[#D4D4D8] dark:text-[#52525B]" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#171717] dark:text-[#F5F5F5]">
                          {item.title}
                        </p>
                        <p className="truncate text-[11px] text-[#737373] dark:text-[#A1A1AA]">
                          {item.description}
                        </p>
                      </div>
                    </div>
                    <Link
                      href={item.href}
                      className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                        item.done
                          ? "border border-[var(--border)] bg-[var(--surface)] text-[#52525B] hover:bg-[var(--surface-muted)] dark:text-[#A1A1AA]"
                          : "nz-accent-btn"
                      }`}
                    >
                      {item.cta}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex gap-2 border-t border-[var(--border)] pt-3">
                <Link
                  href="/dashboard/settings"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 hover:text-slate-900 dark:border-[#2C2C30] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  <Settings className="h-3.5 w-3.5 stroke-[1.75]" /> Settings
                </Link>
                <Link
                  href="/dashboard/import"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 hover:text-slate-900 dark:border-[#2C2C30] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 stroke-[1.75]" /> Bulk Import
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
