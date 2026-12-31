"use client";

import Link from "next/link";
import useSWR from "swr";
import {
  AlertCircle,
  Bell,
  BookOpenText,
  CalendarCheck2,
  ChevronRight,
  IndianRupee,
  Loader2,
  Pin,
  UserCheck,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { usePortalContext } from "@/components/portal/PortalShell";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatINR } from "@/lib/fees/calc";
import { toTitleCase } from "@/lib/format/text";
import { buildWhatsAppUrl } from "@/types/sprint4c";
import type { PortalOverviewResponse } from "@/types/portal";

function AttendanceRing({ pct }: { pct: number | null }) {
  const safe = pct === null ? 0 : Math.max(0, Math.min(100, pct));
  const r = 30;
  const c = 2 * Math.PI * r;
  const offset = c - (safe / 100) * c;
  const strokeColor =
    pct === null
      ? "#94A3B8"
      : pct >= 85
        ? "#10B981"
        : pct >= 70
          ? "#F59E0B"
          : "#F43F5E";

  return (
    <div className="relative h-20 w-20 shrink-0">
      <svg className="h-20 w-20 -rotate-90" viewBox="0 0 76 76">
        <circle
          cx="38"
          cy="38"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="7"
          className="text-slate-100 dark:text-slate-800"
        />
        <circle
          cx="38"
          cy="38"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 450ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-sm font-black tabular-nums text-slate-900 dark:text-white">
          {pct === null ? "—" : `${Math.round(pct)}%`}
        </span>
      </div>
    </div>
  );
}

function getTodayBadge(status: string | null) {
  switch (status) {
    case "present":
      return { label: "Present Today", cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800" };
    case "absent":
      return { label: "Absent Today", cls: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800" };
    case "half_day":
      return { label: "Half Day", cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800" };
    case "leave":
      return { label: "On Leave", cls: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800" };
    case "late":
      return { label: "Marked Late", cls: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800" };
    default:
      return { label: "Not Marked Yet", cls: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700" };
  }
}

export default function PortalHomePage() {
  const { activeStudentId, activeChild, mode, school, family } = usePortalContext();
  const isParent = mode === "parent";

  const { data, error, isLoading } = useSWR<PortalOverviewResponse>(
    activeStudentId
      ? `/api/portal/overview?studentId=${encodeURIComponent(activeStudentId)}`
      : null
  );

  const child = data?.selectedChild ?? activeChild;
  const initials = (child?.full_name || "S").slice(0, 1).toUpperCase();
  const todayBadge = getTodayBadge(data?.todayAttendanceStatus ?? null);
  const waHref = buildWhatsAppUrl(
    school.phone,
    `Namaste ${toTitleCase(school.name)} Office,\nMessage from ${
      isParent ? `Parent (${toTitleCase(family.father_name)})` : "Student"
    } regarding *${toTitleCase(child?.full_name ?? "")}* (${child?.class_label ?? ""}${
      child?.admission_no ? `, Adm: ${child.admission_no}` : ""
    }).`
  );

  if (error) {
    return (
      <div className="erp-card flex items-start gap-2.5 rounded-3xl border-rose-200 bg-rose-50 p-5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{error.message || "Unable to load portal dashboard."}</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Child Hero Card */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#131D35] to-[#1E1B4B] p-5 text-white shadow-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-indigo-500/30 blur-3xl"
        />
        <div className="relative flex items-center gap-3.5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#3B5BFD] to-violet-500 text-2xl font-black text-white ring-2 ring-white/25">
            {child?.photo_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={child.photo_url}
                alt={child.full_name}
                className="h-full w-full object-cover"
              />
            ) : (
              initials
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-extrabold tracking-tight">
              {toTitleCase(child?.full_name ?? "Student")}
            </h1>
            <p className="mt-0.5 text-xs font-semibold text-indigo-200">
              {child?.class_label}
              {child?.roll_no ? ` · Roll #${child.roll_no}` : ""}
            </p>
            <p className="mt-1 font-mono text-[10px] text-slate-300">
              Adm: {child?.admission_no}
              {child?.scholar_no ? ` · Sch: ${child.scholar_no}` : ""}
            </p>
          </div>
        </div>

        <div className="relative mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/[0.08] px-3.5 py-2.5 text-[11px] ring-1 ring-inset ring-white/10 backdrop-blur">
          <span className="inline-flex items-center gap-1.5 text-slate-200">
            <UserCheck className="h-3.5 w-3.5 text-indigo-300" />
            Class Teacher:{" "}
            <strong className="text-white">
              {child?.class_teacher_name
                ? toTitleCase(child.class_teacher_name)
                : "Not Assigned"}
            </strong>
          </span>
          <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold">
            {isParent ? `Family ${family.family_code}` : "Student Mode"}
          </span>
        </div>
      </section>

      {isLoading && !data ? (
        <div className="erp-card flex items-center justify-center gap-2 rounded-3xl py-10 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-[#3B5BFD]" />
          Loading latest updates...
        </div>
      ) : null}

      {/* Attendance Ring Card */}
      {data && (
        <Link
          href="/portal/attendance"
          className="erp-card erp-card-interactive flex items-center justify-between gap-4 rounded-3xl p-4"
        >
          <div className="flex items-center gap-3.5">
            <AttendanceRing pct={data.monthAttendance.percentage} />
            <div>
              <p className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <CalendarCheck2 className="h-3.5 w-3.5 text-[#3B5BFD]" />
                This Month Attendance
              </p>
              <span
                className={`mt-1 inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${todayBadge.cls}`}
              >
                {todayBadge.label}
              </span>
              <p className="mt-1.5 text-[11px] text-slate-500">
                {data.monthAttendance.present} P · {data.monthAttendance.absent} A ·{" "}
                {data.monthAttendance.marked_days} marked
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
        </Link>
      )}

      {/* Pending Fee Alert Card (Parent Mode ONLY) */}
      {isParent && data && data.pendingFeeTotal !== null && (
        <Link
          href="/portal/fees"
          className={`erp-card erp-card-interactive flex items-center justify-between gap-3 rounded-3xl p-4 ${
            data.pendingFeeTotal > 0
              ? "border-amber-200/90 bg-gradient-to-r from-amber-50/90 to-white dark:border-amber-900/60 dark:from-amber-950/35 dark:to-[#111827]"
              : "border-emerald-200/90 bg-gradient-to-r from-emerald-50/90 to-white dark:border-emerald-900/60 dark:from-emerald-950/35 dark:to-[#111827]"
          }`}
        >
          <div className="flex items-center gap-3">
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                data.pendingFeeTotal > 0
                  ? "bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300"
                  : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"
              }`}
            >
              <IndianRupee className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Family Fee Status
              </p>
              <p className="font-mono text-lg font-black tabular-nums text-slate-900 dark:text-white">
                {data.pendingFeeTotal > 0
                  ? `${formatINR(data.pendingFeeTotal)} Pending`
                  : "All Fees Cleared ✓"}
              </p>
              <p className="text-[11px] text-slate-500">
                Tap to view dues &amp; download digital receipts
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
        </Link>
      )}

      {/* Today's Homework Preview */}
      {data && (
        <section className="erp-card rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-white">
              <BookOpenText className="h-4 w-4 text-[#3B5BFD]" />
              Today&apos;s Diary &amp; Homework
            </h2>
            <Link
              href="/portal/more?tab=diary"
              className="text-[11px] font-bold text-[#3B5BFD] hover:underline"
            >
              {data.todayHomeworkCount > 0
                ? `${data.todayHomeworkCount} task${data.todayHomeworkCount === 1 ? "" : "s"} →`
                : "View all →"}
            </Link>
          </div>

          {data.todayHomeworkPreview.length === 0 ? (
            <p className="rounded-2xl bg-slate-50 px-3.5 py-4 text-center text-xs text-slate-500 dark:bg-slate-800/60">
              No homework posted for today yet. Check Diary for recent entries.
            </p>
          ) : (
            <div className="space-y-2">
              {data.todayHomeworkPreview.map((hw) => (
                <div
                  key={hw.id}
                  className="rounded-2xl border border-slate-100 bg-slate-50/80 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-indigo-700 dark:text-indigo-300">
                      {hw.subject_name}
                    </span>
                    {hw.period_no && (
                      <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-900">
                        P{hw.period_no}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-medium text-slate-800 dark:text-slate-100">
                    {hw.homework || hw.topic_taught}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Latest 3 Notices */}
      {data && (
        <section className="erp-card rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-white">
              <Bell className="h-4 w-4 text-rose-500" />
              Latest Notices
            </h2>
            <Link
              href="/portal/more?tab=notices"
              className="text-[11px] font-bold text-[#3B5BFD] hover:underline"
            >
              See all →
            </Link>
          </div>

          {data.latestNotices.length === 0 ? (
            <p className="rounded-2xl bg-slate-50 px-3.5 py-4 text-center text-xs text-slate-500 dark:bg-slate-800/60">
              No school circulars posted yet.
            </p>
          ) : (
            <div className="space-y-2">
              {data.latestNotices.map((n) => (
                <div
                  key={n.id}
                  className="rounded-2xl border border-slate-100 bg-slate-50/80 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-slate-900 dark:text-white">
                      {n.is_pinned && (
                        <Pin className="mr-1 inline h-3 w-3 text-amber-500" />
                      )}
                      {n.title}
                    </p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                        n.priority === "urgent"
                          ? "bg-rose-100 text-rose-700"
                          : n.priority === "important"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {n.priority}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
                    {n.body}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-400">
                    {formatShortDate(n.created_at.slice(0, 10))}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 1-Tap WhatsApp School Office */}
      {school.phone && (
        <a
          href={waHref}
          target="_blank"
          rel="noreferrer"
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#16A34A] px-4 py-3 text-xs font-extrabold text-white shadow-lg shadow-emerald-600/25 transition hover:bg-[#15803D] active:scale-[0.99]"
        >
          <WhatsAppIcon className="h-4 w-4" />
          WhatsApp School Office
        </a>
      )}
    </div>
  );
}
