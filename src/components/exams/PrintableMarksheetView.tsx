"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Loader2, Printer } from "lucide-react";
import type {
  AllClassesResultsResponse,
  ClassResultsResponse,
} from "@/types/exams";

interface PrintableMarksheetViewProps {
  examId: string;
  classId?: string | null;
  allClasses?: boolean;
}

export function PrintableMarksheetView({
  examId,
  classId = null,
  allClasses = false,
}: PrintableMarksheetViewProps) {
  const [sheets, setSheets] = useState<ClassResultsResponse[]>([]);
  const [examTitle, setExamTitle] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const qs = allClasses
          ? `examId=${encodeURIComponent(examId)}&allClasses=true`
          : `examId=${encodeURIComponent(examId)}&classId=${encodeURIComponent(
              classId ?? ""
            )}`;
        const res = await fetch(`/api/school/exams/results?${qs}`, {
          cache: "no-store",
        });
        const json = (await res.json().catch(() => ({}))) as Partial<
          AllClassesResultsResponse & ClassResultsResponse & { error?: string }
        >;
        if (!res.ok) {
          if (!cancelled) {
            setError(json.error || "Failed to load marksheet data.");
          }
          return;
        }
        if (!cancelled) {
          if (allClasses && Array.isArray(json.classes)) {
            setSheets(json.classes);
            setExamTitle(json.exam?.name ?? "");
          } else if (json.students) {
            setSheets([json as ClassResultsResponse]);
            setExamTitle(json.exam?.name ?? "");
          } else {
            setSheets([]);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Network error.");
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [examId, classId, allClasses]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span>
          Preparing {allClasses ? "all-classes" : "class"} landscape
          marksheet...
        </span>
      </div>
    );
  }

  if (error || sheets.length === 0) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="text-sm font-semibold">Unable to Load Marksheet</p>
            <p className="mt-1 text-xs">
              {error || "No scheduled classes with marks data found for this exam."}
            </p>
            <Link
              href="/dashboard/exams?tab=reports"
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Exams
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <style>{`@media print { @page { size: A4 landscape; margin: 7mm; } }`}</style>

      {/* Action Bar */}
      <div
        data-app-chrome="true"
        className="mx-auto flex max-w-[297mm] flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-xs print:hidden"
      >
        <div>
          <p className="text-sm font-bold text-slate-900">
            {allClasses
              ? `Combined All-Classes Marksheets (${sheets.length} classes)`
              : `Class Landscape Marksheet`}
          </p>
          <p className="text-xs text-slate-500">
            {examTitle} · Print layout set to A4 Landscape
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/dashboard/exams?tab=reports"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Exams</span>
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / Save PDF (Landscape)</span>
          </button>
        </div>
      </div>

      {/* Landscape Sheets */}
      <div className="space-y-8 print:space-y-0">
        {sheets.map((sheet, sheetIdx) => {
          const isLast = sheetIdx === sheets.length - 1;
          const hasExcluded = sheet.schedules.some(
            (s) =>
              !s.include_in_total ||
              !s.include_in_percentage ||
              !s.include_in_result
          );

          return (
            <section
              key={sheet.classItem.id}
              className={`print-paper mx-auto w-full max-w-[297mm] border border-slate-300 bg-white p-4 text-slate-900 shadow-lg print:max-w-none print:border-0 print:p-0 print:shadow-none ${
                !isLast ? "break-after-page" : ""
              }`}
              style={{
                pageBreakAfter: !isLast ? "always" : "auto",
                backgroundColor: "#ffffff",
                color: "#0f172a",
                colorScheme: "light",
                WebkitPrintColorAdjust: "exact",
                printColorAdjust: "exact",
              }}
            >
              <div className="border-2 border-slate-900 p-3.5">
                {/* School Header */}
                <header className="flex items-center gap-3 border-b-2 border-slate-900 pb-2.5">
                  {sheet.school.logo_url ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={sheet.school.logo_url}
                      alt={sheet.school.name}
                      className="h-12 w-12 shrink-0 rounded object-contain ring-1 ring-slate-300"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-slate-900 text-sm font-bold text-white">
                      {sheet.school.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="flex-1 text-center">
                    <h1 className="text-lg font-extrabold uppercase tracking-wide">
                      {sheet.school.name}
                    </h1>
                    {sheet.school.address && (
                      <p className="text-[10px] text-slate-600">
                        {sheet.school.address}
                      </p>
                    )}
                    <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-800">
                      Official Class Marksheet Broadsheet · {sheet.exam.name} ·{" "}
                      Class {sheet.classItem.name} - {sheet.classItem.section} ·{" "}
                      Session {sheet.session.name}
                    </p>
                  </div>
                  <div className="w-12 text-right font-mono text-[9px] font-bold text-slate-500">
                    Pass: {sheet.exam.passing_percentage}%
                  </div>
                </header>

                {/* Broadsheet Table */}
                <div className="mt-2.5 overflow-x-auto print:overflow-visible">
                  <table className="w-full border-collapse border border-slate-700 text-[9.5px]">
                    <thead>
                      <tr className="bg-slate-100">
                        <th
                          rowSpan={2}
                          className="border border-slate-700 px-1.5 py-1 text-center font-bold"
                        >
                          Roll
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-700 px-1.5 py-1 text-center font-bold"
                        >
                          Scholar No
                        </th>
                        <th
                          rowSpan={2}
                          className="min-w-[125px] border border-slate-700 px-2 py-1 text-left font-bold"
                        >
                          Student Name
                        </th>
                        {sheet.schedules.map((sc) => {
                          const hasPr = sc.max_practical_marks > 0;
                          const exclMark =
                            !sc.include_in_total ||
                            !sc.include_in_percentage ||
                            !sc.include_in_result
                              ? "*"
                              : "";
                          return (
                            <th
                              key={sc.id}
                              colSpan={hasPr ? 3 : 1}
                              className="border border-slate-700 px-1 py-1 text-center font-bold"
                            >
                              {sc.subject_code || sc.subject_name.slice(0, 8)}
                              {exclMark}
                              <span className="block font-mono text-[8px] font-normal text-slate-600">
                                /{sc.max_total_marks}
                              </span>
                            </th>
                          );
                        })}
                        <th
                          rowSpan={2}
                          className="border border-slate-700 px-1.5 py-1 text-center font-bold"
                        >
                          Grand Total
                          <span className="block font-mono text-[8px] font-normal text-slate-600">
                            /{sheet.summary.highestMax}
                          </span>
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-700 px-1.5 py-1 text-center font-bold"
                        >
                          %
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-700 px-1 py-1 text-center font-bold"
                        >
                          Grd
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-700 px-1 py-1 text-center font-bold"
                        >
                          Rank
                        </th>
                        <th
                          rowSpan={2}
                          className="border border-slate-700 px-1.5 py-1 text-center font-bold"
                        >
                          Result
                        </th>
                      </tr>
                      <tr className="bg-slate-50 text-[8px]">
                        {sheet.schedules.map((sc) =>
                          sc.max_practical_marks > 0 ? (
                            <th
                              key={`${sc.id}-sub`}
                              colSpan={3}
                              className="border border-slate-700 p-0"
                            >
                              <div className="grid grid-cols-3 divide-x divide-slate-500">
                                <span className="py-0.5 text-center font-semibold">
                                  Th
                                </span>
                                <span className="py-0.5 text-center font-semibold">
                                  Pr
                                </span>
                                <span className="py-0.5 text-center font-bold">
                                  Tot
                                </span>
                              </div>
                            </th>
                          ) : (
                            <th
                              key={`${sc.id}-sub`}
                              className="border border-slate-700 px-1 py-0.5 text-center font-semibold"
                            >
                              Tot
                            </th>
                          )
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {sheet.students.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8 + sheet.schedules.length * 3}
                            className="border border-slate-700 px-3 py-6 text-center text-slate-500"
                          >
                            No active students enrolled in this class.
                          </td>
                        </tr>
                      ) : (
                        sheet.students.map((st) => (
                          <tr key={st.student_id}>
                            <td className="border border-slate-700 px-1.5 py-1 text-center font-mono">
                              {st.roll_no || "—"}
                            </td>
                            <td className="border border-slate-700 px-1.5 py-1 text-center font-mono">
                              {st.scholar_no || st.admission_no}
                            </td>
                            <td className="border border-slate-700 px-2 py-1 font-semibold uppercase">
                              {st.full_name}
                            </td>
                            {st.subjects.map((sub) => {
                              if (sub.max_practical > 0) {
                                return (
                                  <td
                                    key={sub.schedule_id}
                                    colSpan={3}
                                    className="border border-slate-700 p-0 font-mono"
                                  >
                                    <div className="grid grid-cols-3 divide-x divide-slate-400 text-center">
                                      <span className="py-1">
                                        {!sub.entered
                                          ? "—"
                                          : sub.is_absent
                                            ? "AB"
                                            : sub.theory_marks ?? 0}
                                      </span>
                                      <span className="py-1">
                                        {!sub.entered
                                          ? "—"
                                          : sub.is_absent
                                            ? "AB"
                                            : sub.practical_marks ?? 0}
                                      </span>
                                      <span
                                        className={`py-1 font-bold ${
                                          sub.passed === false
                                            ? "text-rose-700"
                                            : ""
                                        }`}
                                      >
                                        {!sub.entered
                                          ? "—"
                                          : sub.is_absent
                                            ? "AB"
                                            : sub.total_marks}
                                      </span>
                                    </div>
                                  </td>
                                );
                              }
                              return (
                                <td
                                  key={sub.schedule_id}
                                  className={`border border-slate-700 px-1 py-1 text-center font-mono font-bold ${
                                    sub.passed === false ? "text-rose-700" : ""
                                  }`}
                                >
                                  {!sub.entered
                                    ? "—"
                                    : sub.is_absent
                                      ? "AB"
                                      : sub.total_marks}
                                </td>
                              );
                            })}
                            <td className="border border-slate-700 px-1.5 py-1 text-center font-mono font-bold">
                              {st.totalObtained}
                            </td>
                            <td className="border border-slate-700 px-1.5 py-1 text-center font-mono font-bold">
                              {st.percentage.toFixed(1)}%
                            </td>
                            <td className="border border-slate-700 px-1 py-1 text-center font-mono font-bold">
                              {st.overallGrade}
                            </td>
                            <td className="border border-slate-700 px-1 py-1 text-center font-mono font-bold">
                              {st.rank !== null ? st.rank : "—"}
                            </td>
                            <td
                              className={`border border-slate-700 px-1.5 py-1 text-center font-bold ${
                                st.resultStatus === "PASS"
                                  ? "text-emerald-800"
                                  : st.resultStatus === "INCOMPLETE"
                                    ? "text-amber-800"
                                    : st.resultStatus === "FAIL"
                                      ? "text-rose-700"
                                      : "text-slate-500"
                              }`}
                            >
                              {st.resultStatus}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {hasExcluded && (
                  <p className="mt-1.5 text-[8.5px] italic text-slate-600">
                    * Subjects marked with * are excluded from Grand Total,
                    Percentage, or Pass/Fail Result (co-scholastic / optional).
                  </p>
                )}

                {/* Bottom Class Summary Strip */}
                <div className="mt-3 grid grid-cols-4 gap-2 rounded border border-slate-700 bg-slate-50 px-3 py-2 text-center text-[10px] sm:grid-cols-7">
                  <div>
                    <span className="block text-[8.5px] font-bold uppercase text-slate-500">
                      Enrolled
                    </span>
                    <strong className="font-mono text-xs">
                      {sheet.summary.totalStudents}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[8.5px] font-bold uppercase text-slate-500">
                      Appeared
                    </span>
                    <strong className="font-mono text-xs">
                      {sheet.summary.appearedCount}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[8.5px] font-bold uppercase text-emerald-700">
                      Passed
                    </span>
                    <strong className="font-mono text-xs text-emerald-800">
                      {sheet.summary.passedCount}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[8.5px] font-bold uppercase text-rose-700">
                      Failed
                    </span>
                    <strong className="font-mono text-xs text-rose-800">
                      {sheet.summary.failedCount}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[8.5px] font-bold uppercase text-amber-700">
                      Incomplete
                    </span>
                    <strong className="font-mono text-xs text-amber-800">
                      {sheet.summary.incompleteCount}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[8.5px] font-bold uppercase text-indigo-700">
                      Pass %
                    </span>
                    <strong className="font-mono text-xs text-indigo-800">
                      {sheet.summary.passPercentage !== null
                        ? `${sheet.summary.passPercentage}%`
                        : "—"}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[8.5px] font-bold uppercase text-slate-500">
                      Highest
                    </span>
                    <strong className="font-mono text-xs">
                      {sheet.summary.highestTotal !== null
                        ? `${sheet.summary.highestTotal}/${sheet.summary.highestMax}`
                        : "—"}
                    </strong>
                  </div>
                </div>

                {/* Signature Row */}
                <div className="mt-8 grid grid-cols-3 items-end gap-8 text-center text-[10px] font-bold">
                  <div className="border-t border-slate-700 pt-1">
                    Class Teacher
                  </div>
                  <div className="border-t border-slate-700 pt-1">
                    Exam Controller
                  </div>
                  <div className="flex flex-col items-center">
                    <div className="mb-1 flex items-end gap-2">
                      {sheet.school.school_stamp_url && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={sheet.school.school_stamp_url}
                          alt="Stamp"
                          className="h-9 w-9 object-contain"
                        />
                      )}
                      {sheet.school.principal_signature_url && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={sheet.school.principal_signature_url}
                          alt="Signature"
                          className="h-8 max-w-[90px] object-contain"
                        />
                      )}
                    </div>
                    <div className="w-full border-t border-slate-700 pt-1">
                      Principal
                    </div>
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
