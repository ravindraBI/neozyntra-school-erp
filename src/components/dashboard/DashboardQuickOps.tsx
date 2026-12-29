"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertTriangle,
  Cake,
  CheckCircle2,
  ClipboardX,
  MessageCircle,
  Phone,
  Printer,
  UserX,
  X,
} from "lucide-react";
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
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-left text-xs font-bold transition active:scale-[0.99] ${
            data && totalAbsent > 0
              ? "border-rose-200 bg-rose-50/90 text-rose-800 hover:bg-rose-100/80 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
              : "erp-card text-slate-700 hover:border-indigo-300"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                data && totalAbsent > 0
                  ? "bg-rose-600 text-white"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              <UserX className="h-3.5 w-3.5" />
            </span>
            <span>Absent Today</span>
          </span>
          <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-slate-900 dark:bg-slate-900 dark:text-white">
            {opsLoading ? <SkeletonBar className="h-3.5 w-6" /> : data ? totalAbsent : "—"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setOpenModal("unmarked")}
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-left text-xs font-bold transition active:scale-[0.99] ${
            data && unmarkedCount > 0
              ? "border-amber-200 bg-amber-50/90 text-amber-900 hover:bg-amber-100/80 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
              : "erp-card text-slate-700 hover:border-emerald-300"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                data && unmarkedCount > 0
                  ? "bg-amber-500 text-white"
                  : "bg-emerald-50 text-emerald-600"
              }`}
            >
              {data && unmarkedCount > 0 ? (
                <ClipboardX className="h-3.5 w-3.5" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
            </span>
            <span>Unmarked Classes</span>
          </span>
          <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-slate-900 dark:bg-slate-900 dark:text-white">
            {opsLoading ? <SkeletonBar className="h-3.5 w-6" /> : data ? unmarkedCount : "—"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setOpenModal("birthdays")}
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-left text-xs font-bold transition active:scale-[0.99] ${
            data && birthdaysCount > 0
              ? "border-indigo-200 bg-indigo-50/90 text-indigo-900 hover:bg-indigo-100/80 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200"
              : "erp-card text-slate-700 hover:border-indigo-300"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                data && birthdaysCount > 0
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              <Cake className="h-3.5 w-3.5" />
            </span>
            <span>Today&apos;s Birthdays</span>
          </span>
          <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-slate-900 dark:bg-slate-900 dark:text-white">
            {opsLoading ? <SkeletonBar className="h-3.5 w-6" /> : data ? birthdaysCount : "—"}
          </span>
        </button>
      </section>

      {/* Absent Today Modal */}
      {openModal === "absent" && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          onClick={() => setOpenModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Absent Today ({totalAbsent})
                </h2>
                <p className="text-xs text-slate-500">
                  Grouped by class · {dateLabel}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {totalAbsent > 0 && (
                  <Link
                    href={`/dashboard/attendance/absent-print?date=${encodeURIComponent(
                      data?.date ?? ""
                    )}${sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ""}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print Absent List (A4)
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setOpenModal(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {!data || data.absentGroups.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  No students marked absent today.
                </div>
              ) : (
                data.absentGroups.map((group) => (
                  <div
                    key={group.class_id}
                    className="overflow-hidden rounded-2xl border border-slate-200"
                  >
                    <div className="flex items-center justify-between bg-slate-50 px-4 py-2 text-xs font-bold text-slate-800">
                      <span>{group.class_label}</span>
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        {group.students.length} absent
                      </span>
                    </div>
                    <ul className="divide-y divide-slate-100">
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
                              <p className="font-bold text-slate-900">
                                {s.roll_no ? `#${s.roll_no} ` : ""}
                                {toTitleCase(s.full_name)}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Father: {toTitleCase(s.father_name)} ·{" "}
                                <span className="font-mono">{s.phone}</span>
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {s.phone && (
                                <a
                                  href={`tel:${s.phone}`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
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
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#1ebe5a]"
                                >
                                  <MessageCircle className="h-3 w-3" />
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
        </div>
      )}

      {/* Unmarked Classes Modal */}
      {openModal === "unmarked" && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          onClick={() => setOpenModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Unmarked Classes ({unmarkedCount})
                </h2>
                <p className="text-xs text-slate-500">
                  Daily attendance pending for {dateLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {!data || data.unmarkedClasses.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-emerald-700">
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
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/40 px-4 py-3 text-xs"
                      >
                        <div>
                          <p className="font-bold text-slate-900">
                            {cls.class_label}{" "}
                            <span className="ml-1 rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                              {cls.enrolled_count} students
                            </span>
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-600">
                            Class Teacher:{" "}
                            {cls.class_teacher_name ? (
                              <>
                                <strong>{cls.class_teacher_name}</strong>
                                {cls.class_teacher_phone
                                  ? ` · ${cls.class_teacher_phone}`
                                  : ""}
                              </>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-700">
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
                            className="inline-flex items-center gap-1 rounded-xl bg-[#25D366] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#1ebe5a]"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            WhatsApp Reminder
                          </a>
                        ) : (
                          <Link
                            href="/dashboard/attendance"
                            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700"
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
        </div>
      )}

      {/* Today's Birthdays Modal */}
      {openModal === "birthdays" && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          onClick={() => setOpenModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Today&apos;s Birthdays ({birthdaysCount})
                </h2>
                <p className="text-xs text-slate-500">
                  Send warm wishes directly on WhatsApp · {dateLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {!data || data.todaysBirthdays.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-slate-500">
                  <Cake className="h-8 w-8 text-slate-300" />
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
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200/80 bg-indigo-50/40 px-4 py-3 text-xs"
                      >
                        <div>
                          <p className="font-bold text-slate-900">
                            {toTitleCase(b.full_name)}{" "}
                            {b.age !== null && (
                              <span className="ml-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                                Turns {b.age}
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-600">
                            {b.class_label ?? "Student"} · Father:{" "}
                            {toTitleCase(b.father_name)}
                          </p>
                        </div>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-xl bg-[#25D366] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#1ebe5a]"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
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
        </div>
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
    <section className="erp-card rounded-3xl p-5 lg:col-span-5">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Class Capacity Heatmap
          </h2>
          <p className="text-xs text-slate-500">
            Enrolled / seat capacity ({data?.sessionName ?? "Session"})
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase text-slate-500">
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
              className="rounded-2xl border border-slate-100 bg-slate-50/70 p-2.5"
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
        <p className="py-10 text-center text-xs text-slate-400">
          No active classes yet.
        </p>
      ) : (
        <div className="mt-3 grid max-h-64 grid-cols-2 gap-2.5 overflow-y-auto pr-1">
          {items.map((cls) => {
            const tone =
              cls.pct > 95
                ? {
                    bar: "bg-rose-500",
                    badge: "bg-rose-50 text-rose-700 border-rose-200",
                  }
                : cls.pct >= 75
                  ? {
                      bar: "bg-amber-500",
                      badge: "bg-amber-50 text-amber-800 border-amber-200",
                    }
                  : {
                      bar: "bg-emerald-500",
                      badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
                    };
            return (
              <div
                key={cls.id}
                className="rounded-2xl border border-slate-100 bg-slate-50/70 p-2.5"
              >
                <div className="flex items-center justify-between gap-1 text-xs">
                  <span className="truncate font-bold text-slate-900">
                    {cls.label}
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-bold ${tone.badge}`}
                  >
                    {cls.pct}%
                  </span>
                </div>
                <p className="mt-0.5 font-mono text-[10px] font-semibold tabular-nums text-slate-500">
                  {cls.enrolled} / {cls.max_capacity} seats
                </p>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className={`h-full rounded-full transition-all ${tone.bar}`}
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
