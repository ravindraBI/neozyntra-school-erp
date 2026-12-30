"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, KeyRound, LayoutGrid, Printer } from "lucide-react";
import { formatShortDate } from "@/components/super-admin/helpers";
import {
  DEVANAGARI_FONT_STACK,
  computeSectionMarks,
  formatDurationLabel,
  formatMarksValue,
  type PrintableQuestionPaperPayload,
  type QuestionPaperLayoutMode,
} from "@/types/question-papers";

interface PrintableQuestionPaperViewProps {
  data: PrintableQuestionPaperPayload;
  backHref: string;
}

function QuestionPaperSheet({
  data,
  compact,
  showAnswerKey,
}: {
  data: PrintableQuestionPaperPayload;
  compact: boolean;
  showAnswerKey: boolean;
}) {
  const { paper, school, settings, class_label, subject_name, session_name } =
    data;

  let qCounter = 0;

  return (
    <div
      className={`flex h-full flex-col justify-between bg-white text-black ${
        compact ? "p-3.5 text-[10px]" : "p-7 text-[13px] sm:p-9"
      }`}
      style={{
        fontFamily: DEVANAGARI_FONT_STACK,
        backgroundColor: "#ffffff",
        color: "#000000",
        colorScheme: "light",
      }}
    >
      <div>
        {/* School Letterhead Header */}
        <header
          className={`flex items-center gap-3 border-b-2 border-black ${
            compact ? "pb-2" : "pb-3"
          }`}
        >
          {school.logo_url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={school.logo_url}
              alt={school.name}
              className={`shrink-0 object-contain ${
                compact ? "h-10 w-10" : "h-14 w-14"
              }`}
            />
          ) : (
            <div
              className={`flex shrink-0 items-center justify-center rounded-md border border-black font-black text-black ${
                compact ? "h-10 w-10 text-xs" : "h-14 w-14 text-lg"
              }`}
            >
              {(settings.short_name || school.name).slice(0, 2).toUpperCase()}
            </div>
          )}

          <div className="flex-1 text-center leading-tight">
            <h1
              className={`font-extrabold uppercase tracking-wide text-black ${
                compact ? "text-[13px]" : "text-xl"
              }`}
            >
              {school.name}
            </h1>
            {school.address && (
              <p
                className={`mt-0.5 text-black/80 ${
                  compact ? "text-[8.5px]" : "text-[11px]"
                }`}
              >
                {school.address}
                {school.phone ? ` · Ph: ${school.phone}` : ""}
              </p>
            )}
            <p
              className={`mt-1 font-extrabold uppercase tracking-wider text-black ${
                compact ? "text-[10px]" : "text-[13px]"
              }`}
            >
              {paper.exam_name}
              {session_name ? ` — Session ${session_name}` : ""}
              {showAnswerKey ? " [ANSWER KEY]" : ""}
            </p>
          </div>
          <div className={compact ? "w-10 shrink-0" : "w-14 shrink-0"} />
        </header>

        {/* Paper Title */}
        <p
          className={`text-center font-bold text-black ${
            compact ? "mt-1.5 text-[10.5px]" : "mt-2.5 text-[14px]"
          }`}
        >
          {paper.title}
        </p>

        {/* Official Bordered Metadata Grid */}
        <table
          className={`w-full border-collapse border border-black text-black ${
            compact ? "mt-1.5 text-[8.5px]" : "mt-2.5 text-[11.5px]"
          }`}
        >
          <tbody>
            <tr>
              <td className="border border-black px-2 py-1 font-semibold">
                Class: <span className="font-bold">{class_label ?? "—"}</span>
              </td>
              <td className="border border-black px-2 py-1 font-semibold">
                Subject: <span className="font-bold">{subject_name ?? "—"}</span>
              </td>
              <td className="border border-black px-2 py-1 font-semibold">
                Time:{" "}
                <span className="font-bold">
                  {formatDurationLabel(paper.duration_minutes)}
                </span>
              </td>
              <td className="border border-black px-2 py-1 font-semibold">
                Max. Marks:{" "}
                <span className="font-bold tabular-nums">
                  {formatMarksValue(paper.max_marks)}
                </span>
              </td>
              <td className="border border-black px-2 py-1 font-semibold">
                Date:{" "}
                <span className="font-bold">
                  {paper.exam_date ? formatShortDate(paper.exam_date) : "—"}
                </span>
              </td>
            </tr>
            <tr>
              <td colSpan={3} className="border border-black px-2 py-1">
                Student Name: __________________________________
              </td>
              <td colSpan={2} className="border border-black px-2 py-1">
                Roll No.: ______________
              </td>
            </tr>
          </tbody>
        </table>

        {/* General Instructions */}
        {paper.instructions && paper.instructions.trim() && (
          <div
            className={`border border-black/60 bg-slate-50 px-2.5 py-1.5 ${
              compact ? "mt-1.5 text-[8px]" : "mt-2.5 text-[11px]"
            }`}
            style={{ lineHeight: compact ? 1.4 : 1.55 }}
          >
            <p className="font-bold uppercase tracking-wide text-black">
              General Instructions / सामान्य निर्देश:
            </p>
            <p className="whitespace-pre-line text-black/90">
              {paper.instructions}
            </p>
          </div>
        )}

        {/* Sections & Questions */}
        <div className={compact ? "mt-2 space-y-2" : "mt-4 space-y-4"}>
          {paper.sections.map((section, sIdx) => {
            const secMarks = computeSectionMarks(section);
            return (
              <div key={section.id || sIdx}>
                {/* Section Header */}
                <div
                  className={`flex items-baseline justify-between border-b border-black pb-0.5 ${
                    compact ? "mb-1" : "mb-2"
                  }`}
                >
                  <div className="min-w-0">
                    <h2
                      className={`font-extrabold text-black ${
                        compact ? "text-[10px]" : "text-[13.5px]"
                      }`}
                    >
                      {section.title}
                    </h2>
                    {section.instructions && (
                      <p
                        className={`italic text-black/80 ${
                          compact ? "text-[8px]" : "text-[11px]"
                        }`}
                      >
                        {section.instructions}
                      </p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 pl-2 font-bold tabular-nums text-black ${
                      compact ? "text-[8.5px]" : "text-[11.5px]"
                    }`}
                  >
                    [{formatMarksValue(secMarks)} Marks]
                  </span>
                </div>

                {/* Questions List */}
                <div className={compact ? "space-y-1.5" : "space-y-3"}>
                  {section.questions.map((q, qIdx) => {
                    qCounter += 1;
                    const qNum = qCounter;
                    const hasOr =
                      typeof q.or_text === "string" && q.or_text.trim().length > 0;

                    return (
                      <div
                        key={q.id || `${sIdx}-${qIdx}`}
                        className="break-inside-avoid"
                      >
                        <div className="flex items-start gap-2">
                          <span
                            className={`shrink-0 font-bold tabular-nums text-black ${
                              compact ? "min-w-[20px]" : "min-w-[28px]"
                            }`}
                          >
                            Q{qNum}.
                          </span>
                          <div className="min-w-0 flex-1">
                            <p
                              className="whitespace-pre-line font-medium text-black"
                              style={{ lineHeight: compact ? 1.4 : 1.6 }}
                            >
                              {q.text}
                              {q.type === "true_false" && (
                                <span className="ml-2 text-[0.9em] italic text-black/75">
                                  (True / False)
                                </span>
                              )}
                            </p>

                            {q.type === "mcq" && Array.isArray(q.options) && (
                              <div
                                className={`grid grid-cols-2 gap-x-4 text-black ${
                                  compact
                                    ? "mt-0.5 gap-y-0.5 text-[8.5px]"
                                    : "mt-1.5 gap-y-1 text-[12px]"
                                }`}
                              >
                                {(["A", "B", "C", "D"] as const).map(
                                  (lbl, oi) => (
                                    <div key={lbl} className="leading-snug">
                                      <span className="font-bold">({lbl})</span>{" "}
                                      {q.options?.[oi] ?? ""}
                                    </div>
                                  )
                                )}
                              </div>
                            )}

                            {/* OR / अथवा Formatting */}
                            {hasOr && (
                              <div className={compact ? "mt-1" : "mt-2"}>
                                <p
                                  className={`text-center font-extrabold tracking-widest text-black ${
                                    compact ? "text-[8px]" : "text-[11px]"
                                  }`}
                                >
                                  — OR / अथवा —
                                </p>
                                <p
                                  className="whitespace-pre-line font-medium text-black"
                                  style={{ lineHeight: compact ? 1.4 : 1.6 }}
                                >
                                  {q.or_text}
                                </p>
                                {q.type === "mcq" &&
                                  Array.isArray(q.or_options) && (
                                    <div
                                      className={`grid grid-cols-2 gap-x-4 text-black ${
                                        compact
                                          ? "mt-0.5 gap-y-0.5 text-[8.5px]"
                                          : "mt-1 gap-y-1 text-[12px]"
                                      }`}
                                    >
                                      {(["A", "B", "C", "D"] as const).map(
                                        (lbl, oi) => (
                                          <div
                                            key={`or-${lbl}`}
                                            className="leading-snug"
                                          >
                                            <span className="font-bold">
                                              ({lbl})
                                            </span>{" "}
                                            {q.or_options?.[oi] ?? ""}
                                          </div>
                                        )
                                      )}
                                    </div>
                                  )}
                              </div>
                            )}

                            {/* Answer Key Box */}
                            {showAnswerKey && (
                              <div
                                className={`mt-1 rounded border border-emerald-700 bg-emerald-50 px-2 py-0.5 text-emerald-950 ${
                                  compact ? "text-[8px]" : "text-[11px]"
                                }`}
                              >
                                <span className="font-bold">Ans: </span>
                                <span className="whitespace-pre-line">
                                  {q.answer_hint?.trim() || "—"}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Right-Aligned Marks Column */}
                          <span
                            className={`shrink-0 text-right font-bold tabular-nums text-black ${
                              compact ? "min-w-[28px]" : "min-w-[44px]"
                            }`}
                          >
                            [{formatMarksValue(q.marks)}]
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <footer
        className={`border-t border-black/50 text-center font-bold tracking-wider text-black ${
          compact ? "mt-3 pt-1.5 text-[8.5px]" : "mt-8 pt-2.5 text-[11px]"
        }`}
      >
        --- End of Question Paper ---
      </footer>
    </div>
  );
}

export function PrintableQuestionPaperView({
  data,
  backHref,
}: PrintableQuestionPaperViewProps) {
  const [layout, setLayout] = useState<QuestionPaperLayoutMode>(
    data.paper.layout_mode === "two_up" ? "two_up" : "single"
  );
  const [showAnswerKey, setShowAnswerKey] = useState(false);
  const isTwoUp = layout === "two_up";

  return (
    <div className="min-h-screen bg-slate-100 p-2 sm:p-5 dark:bg-slate-950 print:min-h-0 print:bg-white print:p-0">
      <style jsx global>{`
        @media print {
          @page {
            size: ${isTwoUp ? "A4 landscape" : "A4 portrait"};
            margin: ${isTwoUp ? "5mm" : "10mm"};
          }
          html,
          html.dark,
          body,
          html.dark body {
            background: #ffffff !important;
            color: #000000 !important;
            color-scheme: light !important;
          }
        }
      `}</style>

      {/* Sticky Non-Print Toolbar */}
      <div
        data-app-chrome="true"
        className={`sticky top-2 z-20 mx-auto mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-md backdrop-blur-md print:hidden ${
          isTwoUp ? "max-w-[297mm]" : "max-w-[210mm]"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href={backHref}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
          <div className="min-w-0">
            <p className="truncate text-xs font-extrabold text-slate-900 sm:text-sm">
              {data.paper.title}
            </p>
            <p className="truncate text-[10px] text-slate-500">
              {data.class_label ?? "Class"} · {data.subject_name ?? "Subject"} ·{" "}
              {formatMarksValue(data.paper.max_marks)} Marks
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setLayout("single")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                layout === "single"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              1-Per-Page A4
            </button>
            <button
              type="button"
              onClick={() => setLayout("two_up")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                layout === "two_up"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <LayoutGrid className="h-3 w-3" />
              2-Per-Page Compact
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowAnswerKey((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              showAnswerKey
                ? "border-emerald-600 bg-emerald-600 text-white"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            {showAnswerKey ? "Answer Key: ON" : "Toggle Answer Key"}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-black px-4 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Forced Pure White A4 Paper Canvas */}
      <article
        className={`print-paper mx-auto w-full border border-slate-300 bg-white text-black shadow-xl print:max-w-none print:border-0 print:shadow-none ${
          isTwoUp ? "max-w-[297mm] min-h-[200mm]" : "max-w-[210mm] min-h-[280mm]"
        }`}
        style={{
          backgroundColor: "#ffffff",
          color: "#000000",
          colorScheme: "light",
        }}
      >
        {isTwoUp ? (
          <div className="grid min-h-[196mm] grid-cols-1 divide-y divide-dashed divide-slate-400 md:grid-cols-2 md:divide-x md:divide-y-0 print:grid-cols-2 print:divide-x print:divide-y-0">
            <div className="min-w-0">
              <QuestionPaperSheet
                data={data}
                compact
                showAnswerKey={showAnswerKey}
              />
            </div>
            <div className="min-w-0">
              <QuestionPaperSheet
                data={data}
                compact
                showAnswerKey={showAnswerKey}
              />
            </div>
          </div>
        ) : (
          <QuestionPaperSheet
            data={data}
            compact={false}
            showAnswerKey={showAnswerKey}
          />
        )}
      </article>
    </div>
  );
}
