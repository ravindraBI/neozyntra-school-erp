"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  GraduationCap,
  IndianRupee,
  Layers,
  Loader2,
  Settings,
  UserCheck,
  UserMinus,
  Users,
} from "lucide-react";
import type { DashboardAnalyticsResponse } from "@/types/analytics";
import { formatShortDate, getPlanMeta } from "@/components/super-admin/helpers";
import { formatINR } from "@/lib/fees/calc";
import { getFirstNameTitleCase, toTitleCase } from "@/lib/format/text";
import { formatExamStatusLabel } from "@/types/exams";
import type { DashboardStatsResponse } from "@/types/students";
import { DashboardCharts } from "./DashboardCharts";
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
  const [analytics, setAnalytics] =
    useState<DashboardAnalyticsResponse | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(true);
  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(true);
  const [checklistExpanded, setChecklistExpanded] = useState(false);

  useEffect(() => {
    setClock(readIstClock());
    const id = window.setInterval(() => setClock(readIstClock()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadDashboard() {
      setIsLoadingStats(true);
      setIsLoadingAnalytics(true);
      const qs = activeSessionId
        ? `?sessionId=${encodeURIComponent(activeSessionId)}`
        : "";
      try {
        const [statsRes, analyticsRes] = await Promise.all([
          fetch(`/api/school/dashboard-stats${qs}`, { cache: "no-store" }),
          fetch(`/api/school/dashboard-analytics${qs}`, { cache: "no-store" }),
        ]);

        if (!cancelled && statsRes.ok) {
          const data = (await statsRes.json()) as DashboardStatsResponse;
          setStats(data);
        }
        if (!cancelled && analyticsRes.ok) {
          const data =
            (await analyticsRes.json()) as DashboardAnalyticsResponse;
          setAnalytics(data);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingStats(false);
          setIsLoadingAnalytics(false);
        }
      }
    }
    void loadDashboard();
    return () => {
      cancelled = true;
    };
  }, [activeSessionId]);

  const planMeta = getPlanMeta(school.plan_type);
  const firstName = getFirstNameTitleCase(profile.full_name || profile.email);
  const displaySchoolName = toTitleCase(school.name) || school.name;

  const canFees =
    profile.role === "school_admin" || profile.role === "accountant";
  const canAttendance =
    profile.role === "school_admin" || profile.role === "teacher";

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
        ? "Logo is active across sidebar and PDF documents."
        : "Upload PNG/JPG/WEBP logo (max 2 MB).",
      done: logoUploaded,
      href: "/dashboard/settings?tab=branding",
      cta: logoUploaded ? "Change" : "Upload",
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
      title: "Current Academic Session",
      description: currentSessionActive
        ? `Current: ${sessions.find((s) => s.is_current)?.name}`
        : "Mark an academic session as current.",
      done: currentSessionActive,
      href: "/dashboard/settings?tab=sessions",
      cta: currentSessionActive ? "Manage" : "Set",
    },
    {
      id: "classes",
      title: "Classes Added",
      description: classesAdded
        ? `${stats?.classesCount ?? 0} active section(s) ready.`
        : "Create or bulk-import classes and sections.",
      done: classesAdded,
      href: "/dashboard/classes",
      cta: classesAdded ? "Manage" : "Add",
    },
    {
      id: "teachers",
      title: "Teachers Added",
      description: teachersAdded
        ? `${stats?.teachersCount ?? 0} active staff on board.`
        : "Add faculty profiles or bulk import Excel.",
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

  const maxClassCount = Math.max(
    1,
    ...(stats?.classStrength.map((c) => c.enrolled_count) ?? [1])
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
      {/* Compact Hero Command Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1120] via-[#0F172A] to-[#1E1B4B] px-5 py-5 text-white shadow-lg shadow-slate-900/15 sm:px-6">
        {/* Ambient radial violet glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-indigo-500/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 h-48 w-72 rounded-full bg-violet-600/15 blur-3xl"
        />

        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 font-medium text-indigo-200 ring-1 ring-inset ring-white/15 backdrop-blur">
                <Clock className="h-3 w-3" />
                <span className="tabular-nums">
                  {clock
                    ? `${clock.dateLabel} · ${clock.timeLabel} IST`
                    : "Syncing IST clock..."}
                </span>
              </span>
              <span className="rounded-full bg-white/[0.08] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-200 ring-1 ring-inset ring-white/10">
                {school.school_code}
              </span>
            </div>

            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-[26px]">
                {clock ? clock.greeting : "Welcome"}, {firstName}
              </h1>
              <p className="mt-0.5 text-xs font-medium text-slate-300 sm:text-sm">
                {displaySchoolName}
                {activeSession ? ` · Session ${activeSession.name}` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Compact Glass Plan Chip */}
            <div className="min-w-[195px] rounded-xl bg-white/[0.07] px-3.5 py-2.5 ring-1 ring-inset ring-white/15 backdrop-blur">
              <div className="flex items-center justify-between gap-3 text-[11px]">
                <span className="font-semibold text-white">
                  {planMeta.label}
                  {subscription.normalizedStatus === "trial" ? " Trial" : ""}
                </span>
                <span className="font-medium tabular-nums text-indigo-200">
                  {activeStudents}/{maxStudents} students
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    quotaPct >= 95
                      ? "bg-rose-400"
                      : quotaPct >= 80
                        ? "bg-amber-400"
                        : "bg-gradient-to-r from-indigo-400 to-emerald-400"
                  }`}
                  style={{ width: `${quotaPct}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] text-slate-400">
                Valid until {formatShortDate(subscription.validUntilDate)}
              </p>
            </div>

            {/* Quick CTAs */}
            <div className="flex flex-wrap items-center gap-2">
              {canFees && (
                <Link
                  href="/dashboard/fees"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-slate-900 shadow-sm transition hover:bg-indigo-50"
                >
                  <IndianRupee className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Collect Fee</span>
                </Link>
              )}
              {canAttendance && (
                <Link
                  href="/dashboard/attendance"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-bold text-white shadow-sm shadow-indigo-950/50 transition hover:bg-indigo-400"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  <span>Mark Attendance</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Smart Alert Strip */}
      {stats && (
        <section className="grid gap-2.5 sm:grid-cols-3">
          <Link
            href="/dashboard/substitutes"
            className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
              stats.redFlags.uncoveredAbsentPeriods > 0
                ? "border-rose-300 bg-rose-50 text-rose-900 shadow-xs hover:bg-rose-100"
                : "border-emerald-200/70 bg-white text-slate-600 hover:border-emerald-300"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {stats.redFlags.uncoveredAbsentPeriods > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              )}
              <span>Uncovered Absent Periods</span>
            </span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                stats.redFlags.uncoveredAbsentPeriods > 0
                  ? "bg-rose-600 text-white"
                  : "bg-emerald-50 text-emerald-700"
              }`}
            >
              {stats.redFlags.uncoveredAbsentPeriods}
            </span>
          </Link>

          <Link
            href="/dashboard/attendance"
            className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
              stats.redFlags.unmarkedAttendanceClasses > 0
                ? "border-amber-300 bg-amber-50 text-amber-900 shadow-xs hover:bg-amber-100"
                : "border-emerald-200/70 bg-white text-slate-600 hover:border-emerald-300"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {stats.redFlags.unmarkedAttendanceClasses > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              )}
              <span>Unmarked Classes Today</span>
            </span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                stats.redFlags.unmarkedAttendanceClasses > 0
                  ? "bg-amber-500 text-white"
                  : "bg-emerald-50 text-emerald-700"
              }`}
            >
              {stats.redFlags.unmarkedAttendanceClasses}
            </span>
          </Link>

          <Link
            href="/dashboard/fees?tab=defaulters"
            className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
              stats.redFlags.overdueDefaultersCount > 0
                ? "border-rose-300 bg-rose-50 text-rose-900 shadow-xs hover:bg-rose-100"
                : "border-emerald-200/70 bg-white text-slate-600 hover:border-emerald-300"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {stats.redFlags.overdueDefaultersCount > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              )}
              <span>Overdue Fee Defaulters</span>
            </span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                stats.redFlags.overdueDefaultersCount > 0
                  ? "bg-rose-600 text-white"
                  : "bg-emerald-50 text-emerald-700"
              }`}
            >
              {stats.redFlags.overdueDefaultersCount}
            </span>
          </Link>
        </section>
      )}

      {/* Compact 2x4 Bento KPI Grid (2-col on mobile!) */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {/* 1. Active Students */}
        <Link
          href="/dashboard/students"
          className="erp-card erp-card-interactive group rounded-2xl p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Active Students
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-200/70 sm:h-8 sm:w-8">
              <GraduationCap className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {isLoadingStats ? (
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            ) : (
              activeStudents.toLocaleString("en-IN")
            )}
          </p>
          <p className="mt-1 truncate text-[10px] font-medium tabular-nums text-slate-500 sm:text-[11px]">
            {quotaPct}% of {maxStudents} quota
          </p>
        </Link>

        {/* 2. Active Teachers */}
        <Link
          href="/dashboard/teachers"
          className="erp-card erp-card-interactive group rounded-2xl p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Active Teachers
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600 ring-1 ring-inset ring-sky-200/70 sm:h-8 sm:w-8">
              <Users className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {isLoadingStats ? (
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            ) : (
              (stats?.teachersCount ?? 0).toLocaleString("en-IN")
            )}
          </p>
          <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-sky-600 group-hover:underline sm:text-[11px]">
            Faculty <ArrowRight className="h-3 w-3" />
          </p>
        </Link>

        {/* 3. Active Classes */}
        <Link
          href="/dashboard/classes"
          className="erp-card erp-card-interactive group rounded-2xl p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Active Classes
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-200/70 sm:h-8 sm:w-8">
              <Layers className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {isLoadingStats ? (
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            ) : (
              (stats?.classesCount ?? 0).toLocaleString("en-IN")
            )}
          </p>
          <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 group-hover:underline sm:text-[11px]">
            Sections <ArrowRight className="h-3 w-3" />
          </p>
        </Link>

        {/* 4. TC / Discontinued */}
        <Link
          href="/dashboard/students"
          className="erp-card erp-card-interactive group rounded-2xl p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              TC / Alumni
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200 sm:h-8 sm:w-8">
              <UserMinus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {isLoadingStats ? (
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            ) : (
              (stats?.tcDiscontinuedCount ?? 0).toLocaleString("en-IN")
            )}
          </p>
          <p className="mt-1 truncate text-[10px] font-medium text-slate-500 sm:text-[11px]">
            Discontinued / TC
          </p>
        </Link>

        {/* 5. Today's Collection */}
        <Link
          href="/dashboard/fees"
          className="erp-card erp-card-interactive group rounded-2xl p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Today&apos;s Fees
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-200/70 sm:h-8 sm:w-8">
              <IndianRupee className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {isLoadingStats ? (
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            ) : (
              formatINR(stats?.fees.todayCollection ?? 0)
            )}
          </p>
          <p className="mt-1 truncate text-[10px] font-medium tabular-nums text-emerald-700 sm:text-[11px]">
            Mo: {formatINR(stats?.fees.monthCollection ?? 0)}
          </p>
        </Link>

        {/* 6. Pending / Overdue Fees */}
        <Link
          href="/dashboard/fees?tab=defaulters"
          className="erp-card erp-card-interactive group rounded-2xl p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Pending Fees
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-200/70 sm:h-8 sm:w-8">
              <IndianRupee className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-xl font-bold tabular-nums text-rose-600 sm:text-2xl">
            {isLoadingStats ? (
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            ) : (
              formatINR(stats?.fees.pendingFees ?? 0)
            )}
          </p>
          <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 group-hover:underline sm:text-[11px]">
            Defaulters <ArrowRight className="h-3 w-3" />
          </p>
        </Link>

        {/* 7. Today's Attendance */}
        <Link
          href="/dashboard/attendance"
          className="erp-card erp-card-interactive group rounded-2xl p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Attendance
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-200/70 sm:h-8 sm:w-8">
              <ClipboardCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          {isLoadingStats ? (
            <p className="mt-2">
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            </p>
          ) : stats && stats.attendance.studentAttendancePct !== null ? (
            <>
              <p className="mt-2 font-display text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
                {stats.attendance.studentAttendancePct}%
              </p>
              <p className="mt-1 truncate text-[10px] font-medium tabular-nums text-slate-500 sm:text-[11px]">
                {stats.attendance.presentStudents}P/{stats.attendance.absentStudents}A ·{" "}
                {stats.attendance.classesMarked}/{stats.attendance.totalClasses}
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 font-display text-lg font-bold text-amber-600 sm:text-xl">
                Unmarked
              </p>
              <p className="mt-1 truncate text-[10px] font-medium tabular-nums text-slate-500 sm:text-[11px]">
                0/{stats?.attendance.totalClasses ?? stats?.classesCount ?? 0} classes
              </p>
            </>
          )}
        </Link>

        {/* 8. Teachers & Staff Today */}
        <Link
          href="/dashboard/attendance?tab=staff"
          className="erp-card erp-card-interactive group rounded-2xl p-3.5 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-[11px]">
              Staff Today
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-600 ring-1 ring-inset ring-violet-200/70 sm:h-8 sm:w-8">
              <UserCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </span>
          </div>
          {isLoadingStats ? (
            <p className="mt-2">
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            </p>
          ) : (
            <>
              <p className="mt-2 font-display text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
                {stats?.attendance.staffMarked
                  ? `${stats.attendance.staffPresent}/${stats.attendance.totalTeachers}`
                  : `0/${stats?.teachersCount ?? 0}`}
              </p>
              {(stats?.attendance.staffAbsent ?? 0) +
                (stats?.attendance.staffOnLeave ?? 0) >
              0 ? (
                <p className="mt-1">
                  <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    {(stats?.attendance.staffAbsent ?? 0) +
                      (stats?.attendance.staffOnLeave ?? 0)}{" "}
                    Absent
                  </span>
                </p>
              ) : (
                <p className="mt-1 truncate text-[10px] font-medium text-slate-500 sm:text-[11px]">
                  {!stats?.attendance.staffMarked
                    ? "Not marked"
                    : "All present"}
                </p>
              )}
            </>
          )}
        </Link>
      </section>

      {/* Interactive Charts Row */}
      <DashboardCharts analytics={analytics} isLoading={isLoadingAnalytics} />

      {/* Exams & Marks Compact Bar */}
      <section className="erp-card flex flex-col gap-3 rounded-2xl px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-inset ring-amber-200/80">
            <Award className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900">
              Exams &amp; Marks Progress{" "}
              {stats?.exams.examId ? (
                <span className="ml-1.5 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                  {formatExamStatusLabel(stats.exams.examStatus ?? "")}
                </span>
              ) : null}
            </p>
            <p className="truncate text-[11px] text-slate-500 tabular-nums">
              {stats?.exams.examId
                ? `${stats.exams.examName} · ${stats.exams.completedPapers} / ${stats.exams.totalScheduledPapers} subject papers entered`
                : "No active exam in this session yet."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {stats?.exams.examId && stats.exams.totalScheduledPapers > 0 && (
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-300"
                  style={{ width: `${examPct}%` }}
                />
              </div>
              <span className="font-mono text-xs font-bold tabular-nums text-slate-700">
                {examPct}%
              </span>
            </div>
          )}
          <Link
            href={
              stats?.exams.examId
                ? `/dashboard/exams?examId=${encodeURIComponent(stats.exams.examId)}`
                : "/dashboard/exams"
            }
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0B1120] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            <span>Open Exams</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </section>

      {/* Elevated Live Period Command Grid */}
      <LivePeriodGrid istTimeLabel={clock?.timeLabel ?? null} />

      {/* Bottom Row: Onboarding Checklist & Class Strength */}
      <div className="grid gap-4 lg:grid-cols-12">
        <section className="erp-card rounded-2xl p-4 sm:p-5 lg:col-span-7">
          {completedCount === checklistItems.length && !checklistExpanded ? (
            <button
              type="button"
              onClick={() => setChecklistExpanded(true)}
              className="flex w-full items-center justify-between gap-3 rounded-xl bg-emerald-50/90 px-3.5 py-2.5 text-left transition hover:bg-emerald-100/80"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                School Setup Complete · {completedCount}/{checklistItems.length}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                Expand
                <ChevronDown className="h-3.5 w-3.5" />
              </span>
            </button>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    School Readiness Checklist
                  </h2>
                  <p className="text-xs text-slate-500">
                    Live configuration status from your database
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold tabular-nums text-slate-700">
                    {completedCount}/{checklistItems.length}
                  </span>
                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  {completedCount === checklistItems.length && (
                    <button
                      type="button"
                      onClick={() => setChecklistExpanded(false)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                      aria-label="Collapse checklist"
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
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      {item.done ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                      ) : (
                        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {item.title}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {item.description}
                        </p>
                      </div>
                    </div>
                    <Link
                      href={item.href}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        item.done
                          ? "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          : "bg-indigo-600 text-white hover:bg-indigo-700"
                      }`}
                    >
                      {item.cta}
                    </Link>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3.5">
                <Link
                  href="/dashboard/settings"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Settings className="h-3.5 w-3.5 text-slate-500" />
                  Settings
                </Link>
                <Link
                  href="/dashboard/import"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Bulk Import
                </Link>
              </div>
            </>
          )}
        </section>

        <section className="erp-card rounded-2xl p-5 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Class-wise Strength
              </h2>
              <p className="text-xs text-slate-500">
                Active enrollments ({activeSession?.name ?? "Session"})
              </p>
            </div>
            <Link
              href="/dashboard/students"
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              View All
            </Link>
          </div>

          {isLoadingStats ? (
            <div className="flex items-center justify-center py-10 text-xs text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading strength...
            </div>
          ) : !stats || stats.classStrength.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No active classes yet.{" "}
              <Link
                href="/dashboard/classes"
                className="font-semibold text-indigo-600 hover:underline"
              >
                Add classes
              </Link>
            </div>
          ) : (
            <ul className="mt-3 max-h-64 space-y-2.5 overflow-y-auto pr-1">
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
                      <span className="font-mono font-bold tabular-nums text-slate-600">
                        {cls.enrolled_count}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-300"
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
