"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertTriangle,
  Cake,
  CheckCircle2,
  ClipboardX,
  Phone,
  Printer,
  UserX,
  X,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import {
  InlineErrorState,
  SkeletonBar,
} from "@/components/ui/AsyncStates";
import {
  buildAbsenteeWhatsAppUrl,
  formatTenDigitIndianPhone,
} from "@/lib/attendance/format";
import { toTitleCase } from "@/lib/format/text";
import { formatShortDate } from "@/components/super-admin/helpers";
import type { DashboardOpsResponse } from "@/app/api/school/dashboard-ops/route";

interface DashboardQuickOpsProps {
  sessionId: string | null;
  schoolName: string;
}

export function DashboardQuickOpsPills({
  sessionId,
  schoolName,
}: DashboardQuickOpsProps) {
  const qs = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
  const { data, error, isLoading, isValidating, mutate } =
    useSWR<DashboardOpsResponse>(`/api/school/dashboard-ops${qs}`);

  const [openModal, setOpenModal] = useState<
    "absent" | "unmarked" | "birthdays" | null
  >(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!openModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openModal]);

  const opsLoading = isLoading && !data;
  const totalAbsent = data?.totalAbsent ?? 0;
  const unmarkedCount = data?.unmarkedClasses.length ?? 0;
  const birthdaysCount = data?.todaysBirthdays.length ?? 0;
  const displaySchool = toTitleCase(schoolName) || schoolName;
  const dateLabel = data?.date ? formatShortDate(data.date) : "Today";

  function buildTeacherReminderUrl(
    phone: string | null,
    teacherName: string | null,
    classLabel: string
  ): string | null {
    const ten = formatTenDigitIndianPhone(phone);
    if (!ten) return null;
    const msg = `Namaste ${toTitleCase(teacherName) || "Teacher"} ji,\nFriendly reminder from ${displaySchool}: Today's (${dateLabel}) attendance for Class *${classLabel}* is still pending. Please mark it in the Teacher App at the earliest.`;
    return `https://wa.me/91${ten}?text=${encodeURIComponent(msg)}`;
  }

  function buildBirthdayWishUrl(
    phone: string,
    studentName: string,
    classLabel: string | null
  ): string | null {
    const ten = formatTenDigitIndianPhone(phone);
    if (!ten) return null;
    const msg = `🎉 Happy Birthday, *${toTitleCase(studentName)}*! 🎂\n\nWishing you a joyful birthday and a bright, successful year ahead${classLabel ? ` in Class ${classLabel}` : ""}!\n\nWarm wishes,\n*${displaySchool}*`;
    return `https://wa.me/91${ten}?text=${encodeURIComponent(msg)}`;
  }

  return (
    <>
      {error && (
        <InlineErrorState
          message={
            error instanceof Error
              ? error.message
              : "Failed to load today's quick ops."
          }
          onRetry={() => void mutate()}
          retrying={isValidating}
          compact
        />
      )}

      <section className="grid gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setOpenModal("absent")}
          className="ui-press flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left text-xs font-semibold text-[#171717] shadow-[var(--shadow-card)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-muted)] dark:text-[#F5F5F5]"
        >
          <span className="inline-flex items-center gap-2.5">
            <span className="nz-icon-well flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rose-200/80 bg-rose-100 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/20 dark:text-rose-300">
              <UserX className="h-4 w-4 stroke-[2]" />
            </span>
            <span>Absent Today</span>
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${
              data && totalAbsent > 0
                ? "border-rose-200 bg-rose-500/10 text-rose-700 dark:border-rose-500/25 dark:text-rose-400"
                : "border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] dark:text-[#A1A1AA]"
            }`}
          >
            {data && totalAbsent > 0 && (
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
            )}
            {opsLoading ? <SkeletonBar className="h-3.5 w-6" /> : data ? totalAbsent : "—"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setOpenModal("unmarked")}
          className="ui-press flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left text-xs font-semibold text-[#171717] shadow-[var(--shadow-card)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-muted)] dark:text-[#F5F5F5]"
        >
          <span className="inline-flex items-center gap-2.5">
            <span className="nz-icon-well flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-200/80 bg-amber-100 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300">
              {data && unmarkedCount > 0 ? (
                <ClipboardX className="h-4 w-4 stroke-[2]" />
              ) : (
                <CheckCircle2 className="h-4 w-4 stroke-[2] text-emerald-700 dark:text-emerald-300" />
              )}
            </span>
            <span>Unmarked Classes</span>
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${
              data && unmarkedCount > 0
                ? "border-amber-200 bg-amber-500/10 text-amber-700 dark:border-amber-500/25 dark:text-amber-400"
                : "border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] dark:text-[#A1A1AA]"
            }`}
          >
            {data && unmarkedCount > 0 && (
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            )}
            {opsLoading ? <SkeletonBar className="h-3.5 w-6" /> : data ? unmarkedCount : "—"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setOpenModal("birthdays")}
          className="ui-press flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left text-xs font-semibold text-[#171717] shadow-[var(--shadow-card)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-muted)] dark:text-[#F5F5F5]"
        >
          <span className="inline-flex items-center gap-2.5">
            <span className="nz-icon-well flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-violet-200/80 bg-violet-100 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/20 dark:text-violet-300">
              <Cake className="h-4 w-4 stroke-[2]" />
            </span>
            <span>Today&apos;s Birthdays</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#52525B] dark:text-[#A1A1AA]">
            {data && birthdaysCount > 0 && (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            )}
            {opsLoading ? <SkeletonBar className="h-3.5 w-6" /> : data ? birthdaysCount : "—"}
          </span>
        </button>
      </section>

      {/* Absent Today Modal (Portaled to document.body to bypass main transform containing block) */}
      {mounted &&
        openModal === "absent" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Absent Today"
            className="animate-ui-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
            onClick={() => setOpenModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-ui-modal flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-[#2C2C30] dark:bg-[#121212]"
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-5 py-4 dark:border-[#262626]">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Absent Today ({totalAbsent})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Grouped by class · {dateLabel}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {totalAbsent > 0 && (
                    <Link
                      href={`/dashboard/attendance/absent-print?date=${encodeURIComponent(
                        data?.date ?? ""
                      )}${sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ""}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print Absent List (A4)
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpenModal(null)}
                    aria-label="Close modal"
                    className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              <div className="sidebar-scroll flex-1 space-y-4 overflow-y-auto p-5">
                {!data || data.absentGroups.length === 0 ? (
                  <div className="py-12 text-center text-sm text-slate-500 dark:text-zinc-400">
                    No students marked absent today.
                  </div>
                ) : (
                  data.absentGroups.map((group) => (
                    <div
                      key={group.class_id}
                      className="overflow-hidden rounded-2xl border border-slate-200 dark:border-[#262626]"
                    >
                      <div className="flex items-center justify-between bg-slate-50 px-4 py-2 text-xs font-bold text-slate-800 dark:bg-[#1A1A1A] dark:text-white">
                        <span>{group.class_label}</span>
                        <span className="rounded-full border border-rose-200 bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/20 dark:text-rose-300">
                          {group.students.length} absent
                        </span>
                      </div>
                      <ul className="divide-y divide-slate-100 dark:divide-[#262626]">
                        {group.students.map((s) => {
                          const waUrl = buildAbsenteeWhatsAppUrl({
                            phone: s.phone,
                            schoolName: displaySchool,
                            studentName: toTitleCase(s.full_name) || s.full_name,
                            classLabel: group.class_label,
                            attendanceDate: data.date,
                          });
                          return (
                            <li
                              key={s.student_id}
                              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-slate-900 dark:text-white">
                                  {s.roll_no ? `#${s.roll_no} ` : ""}
                                  {toTitleCase(s.full_name)}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                                  Father: {toTitleCase(s.father_name)} ·{" "}
                                  <span className="font-mono">{s.phone}</span>
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {s.phone && (
                                  <a
                                    href={`tel:${s.phone}`}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white"
                                  >
                                    <Phone className="h-3 w-3" />
                                    Call
                                  </a>
                                )}
                                {waUrl && (
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#15803D]"
                                  >
                                    <WhatsAppIcon className="h-3.5 w-3.5" />
                                    Alert
                                  </a>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Unmarked Classes Modal (Portaled to document.body) */}
      {mounted &&
        openModal === "unmarked" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Unmarked Classes"
            className="animate-ui-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
            onClick={() => setOpenModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-ui-modal flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-[#2C2C30] dark:bg-[#121212]"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#262626]">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Unmarked Classes ({unmarkedCount})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Daily attendance pending for {dateLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenModal(null)}
                  aria-label="Close modal"
                  className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="sidebar-scroll flex-1 overflow-y-auto p-5">
                {!data || data.unmarkedClasses.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-8 w-8 text-emerald-500" />
                    All active classes have marked attendance today!
                  </div>
                ) : (
                  <ul className="space-y-2.5">
                    {data.unmarkedClasses.map((cls) => {
                      const waUrl = buildTeacherReminderUrl(
                        cls.class_teacher_phone,
                        cls.class_teacher_name,
                        cls.class_label
                      );
                      return (
                        <li
                          key={cls.class_id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs dark:border-amber-500/30 dark:bg-amber-500/10"
                        >
                          <div>
                            <p className="font-bold text-slate-900 dark:text-white">
                              {cls.class_label}{" "}
                              <span className="ml-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-zinc-700 dark:bg-[#1A1A1A] dark:text-zinc-300">
                                {cls.enrolled_count} students
                              </span>
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-300">
                              Class Teacher:{" "}
                              {cls.class_teacher_name ? (
                                <>
                                  <strong>{cls.class_teacher_name}</strong>
                                  {cls.class_teacher_phone
                                    ? ` · ${cls.class_teacher_phone}`
                                    : ""}
                                </>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                                  <AlertTriangle className="h-3 w-3" />
                                  Not assigned
                                </span>
                              )}
                            </p>
                          </div>
                          {waUrl ? (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#15803D]"
                            >
                              <WhatsAppIcon className="h-3.5 w-3.5" />
                              WhatsApp Reminder
                            </a>
                          ) : (
                            <Link
                              href="/dashboard/attendance"
                              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700 dark:bg-[#1A1A1A] dark:text-zinc-100 dark:hover:bg-zinc-800 dark:hover:text-white"
                            >
                              Mark Now
                            </Link>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Today's Birthdays Modal (Portaled to document.body) */}
      {mounted &&
        openModal === "birthdays" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Today's Birthdays"
            className="animate-ui-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
            onClick={() => setOpenModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-ui-modal flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-[#2C2C30] dark:bg-[#121212]"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#262626]">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Today&apos;s Birthdays ({birthdaysCount})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Send warm wishes directly on WhatsApp · {dateLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenModal(null)}
                  aria-label="Close modal"
                  className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="sidebar-scroll flex-1 overflow-y-auto p-5">
                {!data || data.todaysBirthdays.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-slate-500 dark:text-zinc-400">
                    <Cake className="h-8 w-8 text-slate-300 dark:text-zinc-600" />
                    No student birthdays match today ({dateLabel}).
                  </div>
                ) : (
                  <ul className="space-y-2.5">
                    {data.todaysBirthdays.map((b) => {
                      const waUrl = buildBirthdayWishUrl(
                        b.phone,
                        b.full_name,
                        b.class_label
                      );
                      return (
                        <li
                          key={b.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-[#262626] dark:bg-[#1A1A1A]"
                        >
                          <div>
                            <p className="font-bold text-slate-900 dark:text-white">
                              {toTitleCase(b.full_name)}{" "}
                              {b.age !== null && (
                                <span className="ml-1 rounded-full border border-indigo-200 bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/20 dark:text-indigo-300">
                                  Turns {b.age}
                                </span>
                              )}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-400">
                              {b.class_label ?? "Student"} · Father:{" "}
                              {toTitleCase(b.father_name)}
                            </p>
                          </div>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#15803D]"
                            >
                              <WhatsAppIcon className="h-3.5 w-3.5" />
                              Send Birthday Wish
                            </a>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

export function ClassCapacityHeatmapCard({
  sessionId,
}: {
  sessionId: string | null;
}) {
  const qs = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
  const { data, error, isLoading, isValidating, mutate } =
    useSWR<DashboardOpsResponse>(`/api/school/dashboard-ops${qs}`);

  const items = data?.classCapacity ?? [];

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] lg:col-span-5">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3.5">
        <div>
          <h2 className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
            Class Capacity Heatmap
          </h2>
          <p className="text-xs text-[#737373] dark:text-[#A1A1AA]">
            Enrolled / seat capacity ({data?.sessionName ?? "Session"})
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase text-[#737373] dark:text-[#A1A1AA]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            &lt;75%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            75–95%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            &gt;95%
          </span>
        </div>
      </div>

      {isLoading && !data ? (
        <div className="mt-3 grid grid-cols-2 gap-2.5" aria-busy="true">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <SkeletonBar className="h-3.5 w-16" />
                <SkeletonBar className="h-4 w-8 rounded-full" />
              </div>
              <SkeletonBar className="mt-1.5 h-2.5 w-20" />
              <SkeletonBar className="mt-2 h-1.5 w-full rounded-full" />
            </div>
          ))}
        </div>
      ) : error && !data ? (
        <div className="mt-3">
          <InlineErrorState
            message={
              error instanceof Error
                ? error.message
                : "Failed to load class capacity."
            }
            onRetry={() => void mutate()}
            retrying={isValidating}
            compact
          />
        </div>
      ) : items.length === 0 ? (
        <p className="py-10 text-center text-xs text-[#737373] dark:text-[#A1A1AA]">
          No active classes yet.
        </p>
      ) : (
        <div className="sidebar-scroll mt-3 grid max-h-64 grid-cols-2 gap-2.5 overflow-y-auto pr-1">
          {items.map((cls) => {
            const tone =
              cls.pct > 95
                ? {
                    bar: "bg-rose-500",
                    badge:
                      "border-rose-200 bg-rose-500/10 text-rose-700 dark:border-rose-500/25 dark:text-rose-400",
                  }
                : cls.pct >= 75
                  ? {
                      bar: "bg-amber-500",
                      badge:
                        "border-amber-200 bg-amber-500/10 text-amber-800 dark:border-amber-500/25 dark:text-amber-400",
                    }
                  : {
                      bar: "bg-emerald-500",
                      badge:
                        "border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/25 dark:text-emerald-400",
                    };
            return (
              <div
                key={cls.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-2.5"
              >
                <div className="flex items-center justify-between gap-1 text-xs">
                  <span className="truncate font-semibold text-[#171717] dark:text-[#F5F5F5]">
                    {cls.label}
                  </span>
                  <span
                    className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-semibold tabular-nums ${tone.badge}`}
                  >
                    {cls.pct}%
                  </span>
                </div>
                <p className="mt-0.5 font-mono text-[10px] font-medium tabular-nums text-[#737373] dark:text-[#A1A1AA]">
                  {cls.enrolled} / {cls.max_capacity} seats
                </p>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E4E4E7] dark:bg-[#262626]">
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${tone.bar}`}
                    style={{ width: `${Math.min(100, cls.pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
