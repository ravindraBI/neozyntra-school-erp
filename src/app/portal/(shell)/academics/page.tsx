"use client";

import { useState } from "react";
import useSWR from "swr";
import {
  AlertCircle,
  Award,
  CalendarDays,
  FileBadge2,
  Loader2,
  Printer,
} from "lucide-react";
import { usePortalContext } from "@/components/portal/PortalShell";
import {
  PortalHallTicketModal,
  PortalReportCardModal,
} from "@/components/portal/PortalPrintables";
import { formatShortDate } from "@/components/super-admin/helpers";
import { getGradeBadgeClass } from "@/lib/exams/grading";
import { formatExamTypeLabel } from "@/types/exams";
import type {
  PortalAcademicsResponse,
  PortalExamResultCard,
  PortalHallTicketExam,
} from "@/types/portal";

export default function PortalAcademicsPage() {
  const { activeStudentId, activeChild } = usePortalContext();
  const [tab, setTab] = useState<"results" | "halltickets">("results");
  const [selectedCard, setSelectedCard] = useState<PortalExamResultCard | null>(null);
  const [selectedHallTicket, setSelectedHallTicket] =
    useState<PortalHallTicketExam | null>(null);

  const { data, error, isLoading } = useSWR<PortalAcademicsResponse>(
    activeStudentId
      ? `/api/portal/academics?studentId=${encodeURIComponent(activeStudentId)}`
      : null
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
          Academics &amp; Exams
        </h1>
        <p className="text-[11px] text-slate-500">
          {activeChild?.full_name} · {activeChild?.class_label}
        </p>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
        <button
          type="button"
          onClick={() => setTab("results")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
            tab === "results"
              ? "bg-white text-[#3B5BFD] shadow-sm dark:bg-slate-900 dark:text-indigo-400"
              : "text-slate-600 dark:text-slate-400"
          }`}
        >
          <Award className="h-3.5 w-3.5" />
          Results ({data?.publishedResults.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab("halltickets")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
            tab === "halltickets"
              ? "bg-white text-[#3B5BFD] shadow-sm dark:bg-slate-900 dark:text-indigo-400"
              : "text-slate-600 dark:text-slate-400"
          }`}
        >
          <FileBadge2 className="h-3.5 w-3.5" />
          Hall Tickets ({data?.upcomingExams.length ?? 0})
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error.message || "Unable to load exam records."}</span>
        </div>
      )}

      {isLoading && !data ? (
        <div className="erp-card flex items-center justify-center gap-2 rounded-3xl py-16 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-[#3B5BFD]" />
          Loading exams &amp; marks...
        </div>
      ) : tab === "results" ? (
        !data || data.publishedResults.length === 0 ? (
          <div className="erp-card rounded-3xl py-14 text-center">
            <Award className="mx-auto h-9 w-9 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-200">
              No published results yet
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Draft or in-progress exams stay hidden until published by your school.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {data.publishedResults.map((card) => (
              <div key={card.exam.id} className="erp-card rounded-3xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      {formatExamTypeLabel(card.exam.exam_type)}
                    </span>
                    <h2 className="mt-1 text-base font-extrabold text-slate-900 dark:text-white">
                      {card.exam.name}
                    </h2>
                  </div>
                  <span
                    className={`inline-flex rounded-xl px-2.5 py-1 text-xs font-black ring-1 ${getGradeBadgeClass(
                      card.student.overallGrade
                    )}`}
                  >
                    {card.student.overallGrade}
                  </span>
                </div>

                {/* KPI Strip */}
                <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-slate-50 p-2.5 text-center text-xs dark:bg-slate-800/60">
                  <div>
                    <p className="font-mono font-black text-slate-900 dark:text-white">
                      {card.student.totalObtained}/{card.student.totalMax}
                    </p>
                    <p className="text-[9px] text-slate-500">Total</p>
                  </div>
                  <div>
                    <p className="font-mono font-black text-[#3B5BFD] dark:text-indigo-400">
                      {card.student.percentage.toFixed(1)}%
                    </p>
                    <p className="text-[9px] text-slate-500">Score</p>
                  </div>
                  <div>
                    <p className="font-mono font-black text-slate-900 dark:text-white">
                      {card.student.rank !== null ? `#${card.student.rank}` : "—"}
                    </p>
                    <p className="text-[9px] text-slate-500">Rank</p>
                  </div>
                  <div>
                    <p
                      className={`font-black ${
                        card.student.resultStatus === "PASS"
                          ? "text-emerald-600"
                          : card.student.resultStatus === "FAIL"
                            ? "text-rose-600"
                            : "text-amber-600"
                      }`}
                    >
                      {card.student.resultStatus}
                    </p>
                    <p className="text-[9px] text-slate-500">Status</p>
                  </div>
                </div>

                {/* Subject Marks List */}
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                  {card.student.subjects.map((s) => (
                    <div
                      key={s.schedule_id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {s.subject_name}
                      </span>
                      <div className="flex items-center gap-2 font-mono">
                        <span className="text-slate-700 dark:text-slate-200">
                          {!s.entered
                            ? "—"
                            : s.is_absent
                              ? "AB"
                              : `${s.total_marks}/${s.max_total}`}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ring-1 ${getGradeBadgeClass(
                            s.grade
                          )}`}
                        >
                          {s.grade || "—"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedCard(card)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#0F172A] py-2.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print A4 Report Card
                </button>
              </div>
            ))}
          </div>
        )
      ) : !data || data.upcomingExams.length === 0 ? (
        <div className="erp-card rounded-3xl py-14 text-center">
          <CalendarDays className="mx-auto h-9 w-9 text-slate-300" />
          <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-200">
            No upcoming exam schedules
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Scheduled exam hall tickets will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {data.upcomingExams.map((ht) => (
            <div key={ht.exam.id} className="erp-card rounded-3xl p-4 space-y-3">
              <div>
                <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                  Upcoming · {formatExamTypeLabel(ht.exam.exam_type)}
                </span>
                <h2 className="mt-1 text-base font-extrabold text-slate-900 dark:text-white">
                  {ht.exam.name}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {ht.exam.start_date ? formatShortDate(ht.exam.start_date) : "Dates TBA"}
                  {ht.exam.end_date ? ` – ${formatShortDate(ht.exam.end_date)}` : ""} ·{" "}
                  {ht.dateSheet.length} papers
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedHallTicket(ht)}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#3B5BFD] to-[#5B4DF7] py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95"
              >
                <Printer className="h-3.5 w-3.5" />
                View / Print Hall Ticket
              </button>
            </div>
          ))}
        </div>
      )}

      {selectedCard && data && (
        <PortalReportCardModal
          card={selectedCard}
          school={data.school}
          onClose={() => setSelectedCard(null)}
        />
      )}

      {selectedHallTicket && data && (
        <PortalHallTicketModal
          htExam={selectedHallTicket}
          data={data}
          onClose={() => setSelectedHallTicket(null)}
        />
      )}
    </div>
  );
}
