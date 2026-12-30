"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Loader2, Printer } from "lucide-react";
import { QrCodeBadge } from "@/components/id-cards/QrCodeBadge";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatGradingScaleRanges } from "@/lib/exams/grading";
import type { ClassResultsResponse } from "@/types/exams";

interface PrintableReportCardViewProps {
  examId: string;
  classId: string;
  studentId?: string | null;
  backHref?: string;
  backLabel?: string;
}

export function PrintableReportCardView({
  examId,
  classId,
  studentId = null,
  backHref = "/dashboard/exams?tab=reports",
  backLabel = "Back to Exams",
}: PrintableReportCardViewProps) {
  const [data, setData] = useState<ClassResultsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/school/exams/results?examId=${encodeURIComponent(
            examId
          )}&classId=${encodeURIComponent(classId)}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => ({}))) as Partial<
          ClassResultsResponse & { error?: string }
        >;
        if (!res.ok || !json.students) {
          if (!cancelled) setError(json.error || "Failed to load report card.");
          return;
        }
        if (!cancelled) setData(json as ClassResultsResponse);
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
  }, [examId, classId]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span>Preparing printable report cards...</span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="text-sm font-semibold">Unable to Load Report Card</p>
            <p className="mt-1 text-xs">{error || "Invalid exam or class."}</p>
            <Link
              href={backHref}
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const targetStudents = studentId
    ? data.students.filter((s) => s.student_id === studentId)
    : data.students;

  if (targetStudents.length === 0) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm font-semibold text-slate-800">
          Student not found in this class exam results.
        </p>
        <Link
          href={backHref}
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {backLabel}
        </Link>
      </div>
    );
  }

  const scaleRanges = formatGradingScaleRanges(data.gradingScale);
  const hasExcluded = data.schedules.some(
    (s) => !s.include_in_total || !s.include_in_percentage || !s.include_in_result
  );

  return (
    <div className="space-y-6">
      <style>{`@media print { @page { size: A4 portrait; margin: 7mm; } body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; background: #ffffff !important; } }`}</style>

      {/* Non-printable Sticky Action Toolbar */}
      <div
        data-app-chrome="true"
        className="sticky top-2 z-30 mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-md backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 print:hidden sm:px-5"
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
            {targetStudents.length} Progress Report Card
            {targetStudents.length === 1 ? "" : "s"} Ready
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {data.exam.name} · {data.classItem.name} - {data.classItem.section}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{backLabel}</span>
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>

      {/* Report Cards */}
      <div className="space-y-8 print:space-y-0">
        {targetStudents.map((student, idx) => {
          const isLast = idx === targetStudents.length - 1;
          const qrValue = `${data.school.school_code} | ${data.exam.name} | ${
            student.scholar_no || student.admission_no
          } | ${student.totalObtained}/${student.totalMax} | ${student.percentage.toFixed(
            2
          )}% | ${student.resultStatus}`;

          return (
            <article
              key={student.student_id}
              className={`print-paper mx-auto w-full max-w-[210mm] overflow-hidden rounded-xl bg-white p-3 text-slate-900 shadow-md ring-1 ring-slate-200 print:max-w-none print:rounded-none print:p-0 print:shadow-none print:ring-0 [print-color-adjust:exact] [-webkit-print-color-adjust:exact] ${
                !isLast ? "break-after-page" : ""
              }`}
              style={{
                pageBreakAfter: !isLast ? "always" : "auto",
                backgroundColor: "#ffffff",
                color: "#0f172a",
              }}
            >
              {/* Formal Double-Border Frame */}
              <div className="border-[3px] border-double border-slate-900 p-5 print:p-6">
                {/* School Header with Logo & Verification QR */}
                <header className="flex items-center gap-4 border-b-2 border-slate-900 pb-4">
                  {data.school.logo_url ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={data.school.logo_url}
                      alt={data.school.name}
                      className="h-16 w-16 shrink-0 rounded-lg object-contain p-0.5 ring-1 ring-slate-300"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-lg font-bold text-white">
                      {data.school.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="flex-1 text-center">
                    <h1 className="text-xl font-extrabold uppercase tracking-wide text-slate-900">
                      {data.school.name}
                    </h1>
                    {data.school.address && (
                      <p className="mt-0.5 text-xs text-slate-600">
                        {data.school.address}
                      </p>
                    )}
                    {data.school.phone && (
                      <p className="text-xs font-medium text-slate-600">
                        Ph: {data.school.phone}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-center">
                    <QrCodeBadge value={qrValue} size={56} />
                    <span className="mt-0.5 font-mono text-[7px] uppercase text-slate-400">
                      Verify
                    </span>
                  </div>
                </header>

                {/* Banner */}
                <div className="mt-3 rounded bg-slate-900 py-1.5 text-center text-white">
                  <p className="text-xs font-bold uppercase tracking-widest">
                    Progress Report Card · Session {data.session.name}
                  </p>
                  <p className="text-[11px] font-medium text-slate-200">
                    {data.exam.name}
                  </p>
                </div>

                {/* Student Info Grid */}
                <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 rounded border border-slate-300 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-slate-500">Student Name:</span>{" "}
                    <strong className="uppercase text-slate-900">
                      {student.full_name}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Scholar No:</span>{" "}
                    <strong className="font-mono text-slate-900">
                      {student.scholar_no || "—"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Admission No:</span>{" "}
                    <strong className="font-mono text-slate-900">
                      {student.admission_no}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Class &amp; Section:</span>{" "}
                    <strong className="text-slate-900">
                      {data.classItem.name} - {data.classItem.section}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Roll No:</span>{" "}
                    <strong className="font-mono text-slate-900">
                      {student.roll_no || "—"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Date of Birth:</span>{" "}
                    <strong className="text-slate-900">
                      {student.dob ? formatShortDate(student.dob) : "—"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Father&apos;s Name:</span>{" "}
                    <strong className="text-slate-900">
                      {student.father_name}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Mother&apos;s Name:</span>{" "}
                    <strong className="text-slate-900">
                      {student.mother_name || "—"}
                    </strong>
                  </div>
                </div>

                {/* Marks Table (Responsive Scroll Wrapper on Mobile, Full Width on Print) */}
                <div className="mt-4 overflow-x-auto print:overflow-visible">
                  <table className="w-full min-w-[650px] border-collapse border border-slate-800 text-xs print:min-w-0">
                    <thead>
                      <tr className="bg-slate-100 text-slate-900">
                        <th className="border border-slate-700 px-2.5 py-2 text-left font-bold">
                          Subject
                        </th>
                        <th className="border border-slate-700 px-1.5 py-2 text-center font-bold">
                          Max Th.
                        </th>
                        <th className="border border-slate-700 px-1.5 py-2 text-center font-bold">
                          Max Pr.
                        </th>
                        <th className="border border-slate-700 px-1.5 py-2 text-center font-bold">
                          Max Tot.
                        </th>
                        <th className="border border-slate-700 px-1.5 py-2 text-center font-bold">
                          Theory
                        </th>
                        <th className="border border-slate-700 px-1.5 py-2 text-center font-bold">
                          Practical
                        </th>
                        <th className="border border-slate-700 px-1.5 py-2 text-center font-bold">
                          Obtained
                        </th>
                        <th className="border border-slate-700 px-1.5 py-2 text-center font-bold">
                          %
                        </th>
                        <th className="border border-slate-700 px-1.5 py-2 text-center font-bold">
                          Grade
                        </th>
                        <th className="border border-slate-700 px-1.5 py-2 text-center font-bold">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {student.subjects.map((sub) => {
                        const excluded =
                          !sub.include_in_total ||
                          !sub.include_in_percentage ||
                          !sub.include_in_result;
                        const subPct =
                          sub.entered &&
                          !sub.is_absent &&
                          sub.max_total > 0 &&
                          sub.total_marks !== null
                            ? `${((sub.total_marks / sub.max_total) * 100).toFixed(1)}%`
                            : !sub.entered
                              ? "—"
                              : sub.is_absent
                                ? "AB"
                                : "—";
                        return (
                          <tr key={sub.schedule_id}>
                            <td className="border border-slate-700 px-2.5 py-2 font-semibold">
                              {sub.subject_name}
                              {excluded ? "*" : ""}
                            </td>
                            <td className="border border-slate-700 px-1.5 py-2 text-center font-mono">
                              {sub.max_theory}
                            </td>
                            <td className="border border-slate-700 px-1.5 py-2 text-center font-mono">
                              {sub.max_practical}
                            </td>
                            <td className="border border-slate-700 px-1.5 py-2 text-center font-mono font-semibold">
                              {sub.max_total}
                            </td>
                            <td className="border border-slate-700 px-1.5 py-2 text-center font-mono">
                              {!sub.entered
                                ? "—"
                                : sub.is_absent
                                  ? "AB"
                                  : sub.theory_marks ?? 0}
                            </td>
                            <td className="border border-slate-700 px-1.5 py-2 text-center font-mono">
                              {!sub.entered
                                ? "—"
                                : sub.max_practical === 0
                                  ? "—"
                                  : sub.is_absent
                                    ? "AB"
                                    : sub.practical_marks ?? 0}
                            </td>
                            <td className="border border-slate-700 px-1.5 py-2 text-center font-mono font-bold">
                              {!sub.entered
                                ? "—"
                                : sub.is_absent
                                  ? "AB"
                                  : sub.total_marks}
                            </td>
                            <td className="border border-slate-700 px-1.5 py-2 text-center font-mono">
                              {subPct}
                            </td>
                            <td className="border border-slate-700 px-1.5 py-2 text-center font-mono font-bold">
                              {sub.grade || "—"}
                            </td>
                            <td className="border border-slate-700 px-1.5 py-2 text-center font-semibold">
                              {!sub.entered
                                ? "Pending"
                                : sub.is_absent
                                  ? "AB"
                                  : sub.passed
                                    ? "Pass"
                                    : "Fail"}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="bg-slate-100 font-bold">
                        <td
                          colSpan={3}
                          className="border border-slate-700 px-2.5 py-2 text-right uppercase"
                        >
                          Grand Total
                        </td>
                        <td className="border border-slate-700 px-1.5 py-2 text-center font-mono">
                          {student.totalMax}
                        </td>
                        <td
                          colSpan={2}
                          className="border border-slate-700 px-1.5 py-2 text-center text-slate-400"
                        >
                          —
                        </td>
                        <td className="border border-slate-700 px-1.5 py-2 text-center font-mono">
                          {student.totalObtained}
                        </td>
                        <td className="border border-slate-700 px-1.5 py-2 text-center font-mono">
                          {student.percentage.toFixed(2)}%
                        </td>
                        <td className="border border-slate-700 px-1.5 py-2 text-center font-mono">
                          {student.overallGrade}
                        </td>
                        <td className="border border-slate-700 px-1.5 py-2 text-center uppercase">
                          {student.resultStatus === "PASS"
                            ? "PASS"
                            : student.resultStatus === "INCOMPLETE"
                              ? "INCOMPLETE"
                              : student.resultStatus === "PENDING"
                                ? "PENDING"
                                : "NEEDS IMP."}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {hasExcluded && (
                  <p className="mt-1.5 text-[9.5px] italic text-slate-600">
                    * Subjects marked with * are excluded from Grand Total,
                    Percentage, or Pass/Fail Result (co-scholastic / optional).
                  </p>
                )}

                {/* Summary & Attendance Boxes */}
                <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div className="rounded border border-slate-700 p-2.5 text-center">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">
                      Percentage
                    </p>
                    <p className="mt-0.5 font-mono text-base font-extrabold text-slate-900">
                      {student.percentage.toFixed(2)}%
                    </p>
                  </div>
                  <div className="rounded border border-slate-700 p-2.5 text-center">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">
                      Overall Grade
                    </p>
                    <p className="mt-0.5 font-mono text-base font-extrabold text-slate-900">
                      {student.overallGrade}
                    </p>
                  </div>
                  <div className="rounded border border-slate-700 p-2.5 text-center">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">
                      Class Rank
                    </p>
                    <p className="mt-0.5 font-mono text-base font-extrabold text-slate-900">
                      {student.rank !== null ? `#${student.rank}` : "—"}
                    </p>
                  </div>
                  <div className="rounded border border-slate-700 p-2.5 text-center">
                    <p className="text-[10px] font-semibold uppercase text-slate-500">
                      Attendance
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-extrabold text-slate-900">
                      {student.attendance.totalDays > 0
                        ? `${student.attendance.daysPresent} / ${student.attendance.totalDays} Days`
                        : "—"}
                    </p>
                  </div>
                </div>

                {/* Configurable Grading Scale Footer */}
                <div className="mt-4 rounded border border-slate-300 p-2.5">
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">
                    School Grading Scale
                  </p>
                  <div className="grid grid-cols-4 gap-1.5 text-[10px] sm:grid-cols-8">
                    {scaleRanges.map((g) => (
                      <div
                        key={g.grade}
                        className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-center"
                      >
                        <p className="font-bold text-slate-900">{g.grade}</p>
                        <p className="text-[9px] text-slate-500">{g.range}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Remarks Line */}
                <div className="mt-4 border-b border-dashed border-slate-500 pb-2 text-xs">
                  <span className="font-bold text-slate-700">
                    Class Teacher&apos;s Remarks:
                  </span>{" "}
                  <span className="text-slate-600">
                    {student.resultStatus === "PASS"
                      ? student.percentage >= 85
                        ? "Outstanding performance! Keep up the great work."
                        : "Good effort. Keep practicing to achieve even higher."
                      : student.resultStatus === "INCOMPLETE"
                        ? "Result incomplete due to absence in a required examination paper."
                        : student.resultStatus === "FAIL"
                          ? "Needs focused revision and extra practice in weak subjects."
                          : ""}
                  </span>
                </div>

                {/* Signature Blocks */}
                <div className="mt-10 grid grid-cols-3 items-end gap-6 text-center text-xs font-bold text-slate-800">
                  <div className="border-t border-slate-700 pt-1.5">
                    Class Teacher
                  </div>
                  <div className="border-t border-slate-700 pt-1.5">
                    Exam In-Charge
                  </div>
                  <div className="flex flex-col items-center">
                    <div className="mb-1 flex items-end gap-2">
                      {data.school.school_stamp_url && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={data.school.school_stamp_url}
                          alt="School Stamp"
                          className="h-11 w-11 object-contain"
                        />
                      )}
                      {data.school.principal_signature_url && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={data.school.principal_signature_url}
                          alt="Principal Signature"
                          className="h-10 max-w-[100px] object-contain"
                        />
                      )}
                    </div>
                    <div className="w-full border-t border-slate-700 pt-1.5">
                      Principal
                    </div>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
