"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Loader2, Printer, Scissors } from "lucide-react";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatTime12h } from "@/lib/timetable/helpers";
import type { HallTicketsResponse } from "@/types/exams";

interface PrintableHallTicketsViewProps {
  examId: string;
  classId: string;
  studentIdsParam?: string | null;
}

export function PrintableHallTicketsView({
  examId,
  classId,
  studentIdsParam = null,
}: PrintableHallTicketsViewProps) {
  const [data, setData] = useState<HallTicketsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/school/exams/hall-tickets?examId=${encodeURIComponent(
            examId
          )}&classId=${encodeURIComponent(classId)}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => ({}))) as Partial<
          HallTicketsResponse & { error?: string }
        >;
        if (!res.ok || !json.students) {
          if (!cancelled) setError(json.error || "Failed to load hall tickets.");
          return;
        }
        if (!cancelled) setData(json as HallTicketsResponse);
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
        <span>Generating printable hall tickets...</span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="text-sm font-semibold">Unable to Load Hall Tickets</p>
            <p className="mt-1 text-xs">{error || "Invalid exam or class."}</p>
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

  const filterIds = studentIdsParam
    ? new Set(studentIdsParam.split(",").map((s) => s.trim()).filter(Boolean))
    : null;
  const students = filterIds
    ? data.students.filter((s) => filterIds.has(s.student_id))
    : data.students;

  // Group into pairs: 2 Admit Cards per A4 portrait sheet
  const pairs: (typeof students)[] = [];
  for (let i = 0; i < students.length; i += 2) {
    pairs.push(students.slice(i, i + 2));
  }

  return (
    <div className="space-y-6">
      {/* Non-printable Action Bar */}
      <div className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-xs print:hidden">
        <div>
          <p className="text-sm font-bold text-slate-900">
            {students.length} Hall Ticket{students.length === 1 ? "" : "s"} (
            {pairs.length} A4 Page{pairs.length === 1 ? "" : "s"}, 2 per sheet)
          </p>
          <p className="text-xs text-slate-500">
            {data.exam.name} · {data.classItem.name} - {data.classItem.section}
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
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>

      {/* Pages (2 cards per A4 portrait sheet) */}
      <div className="space-y-8 print:space-y-0">
        {pairs.map((pair, pageIdx) => {
          const isLastPage = pageIdx === pairs.length - 1;
          return (
            <section
              key={pageIdx}
              className={`mx-auto flex w-full max-w-[210mm] flex-col justify-between bg-white p-4 shadow-sm print:min-h-[282mm] print:max-w-none print:p-3 print:shadow-none ${
                !isLastPage ? "break-after-page" : ""
              }`}
              style={{ pageBreakAfter: !isLastPage ? "always" : "auto" }}
            >
              {pair.map((st, idxInPair) => (
                <div key={st.student_id}>
                  <article className="border-2 border-slate-900 p-4 text-slate-900">
                    {/* School Header */}
                    <header className="flex items-center gap-3 border-b border-slate-800 pb-2.5">
                      {data.school.logo_url ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={data.school.logo_url}
                          alt={data.school.name}
                          className="h-12 w-12 shrink-0 rounded object-cover ring-1 ring-slate-300"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-slate-900 text-sm font-bold text-white">
                          {data.school.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="flex-1 text-center">
                        <h1 className="text-base font-extrabold uppercase tracking-wide">
                          {data.school.name}
                        </h1>
                        {data.school.address && (
                          <p className="text-[10px] text-slate-600">
                            {data.school.address}
                          </p>
                        )}
                      </div>
                      <span className="rounded bg-slate-900 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-white">
                        Admit Card
                      </span>
                    </header>

                    {/* Exam Title */}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded bg-slate-100 px-2.5 py-1 text-[11px] font-bold">
                      <span>{data.exam.name}</span>
                      <span>Session: {data.session.name}</span>
                    </div>

                    {/* Student Details + Passport Photo Box */}
                    <div className="mt-3 flex items-start gap-4">
                      <div className="grid flex-1 grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                        <div>
                          <span className="text-slate-500">Name:</span>{" "}
                          <strong className="uppercase">{st.full_name}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Admission No:</span>{" "}
                          <strong className="font-mono">{st.admission_no}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Class:</span>{" "}
                          <strong>
                            {data.classItem.name} - {data.classItem.section}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Roll No:</span>{" "}
                          <strong className="font-mono">{st.roll_no || "—"}</strong>
                        </div>
                        <div className="col-span-2">
                          <span className="text-slate-500">
                            Father&apos;s Name:
                          </span>{" "}
                          <strong>{st.father_name}</strong>
                        </div>
                      </div>

                      <div className="flex h-24 w-20 shrink-0 flex-col items-center justify-center rounded border border-dashed border-slate-500 text-center text-[9px] font-medium text-slate-400">
                        <span>Affix</span>
                        <span>Passport</span>
                        <span>Photo</span>
                      </div>
                    </div>

                    {/* Date Sheet Table */}
                    <table className="mt-3 w-full border-collapse border border-slate-700 text-[10px]">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="border border-slate-600 px-2 py-1 text-left">
                            Date
                          </th>
                          <th className="border border-slate-600 px-2 py-1 text-left">
                            Time
                          </th>
                          <th className="border border-slate-600 px-2 py-1 text-left">
                            Subject
                          </th>
                          <th className="border border-slate-600 px-2 py-1 text-center">
                            Room
                          </th>
                          <th className="border border-slate-600 px-2 py-1 text-center">
                            Invigilator Sign
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.dateSheet.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="border border-slate-600 px-2 py-2 text-center text-slate-400"
                            >
                              Date sheet not scheduled yet
                            </td>
                          </tr>
                        ) : (
                          data.dateSheet.map((row) => (
                            <tr key={row.id}>
                              <td className="border border-slate-600 px-2 py-1 font-medium">
                                {row.exam_date
                                  ? formatShortDate(row.exam_date)
                                  : "TBD"}
                              </td>
                              <td className="border border-slate-600 px-2 py-1 font-mono">
                                {row.start_time
                                  ? `${formatTime12h(row.start_time)}${
                                      row.end_time
                                        ? ` – ${formatTime12h(row.end_time)}`
                                        : ""
                                    }`
                                  : "TBD"}
                              </td>
                              <td className="border border-slate-600 px-2 py-1 font-semibold">
                                {row.subject_name}
                              </td>
                              <td className="border border-slate-600 px-2 py-1 text-center font-mono">
                                {row.room_no || "—"}
                              </td>
                              <td className="border border-slate-600 px-2 py-1" />
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>

                    {/* Footer Instructions & Signature */}
                    <div className="mt-3 flex items-end justify-between gap-4">
                      <ol className="list-inside list-decimal space-y-0.5 text-[9px] text-slate-600">
                        <li>Bring this Admit Card daily to the exam hall.</li>
                        <li>Report 15 minutes before the scheduled start time.</li>
                        <li>Electronic gadgets and unfair means are prohibited.</li>
                      </ol>

                      <div className="shrink-0 border-t border-slate-800 px-3 pt-1 text-center text-[10px] font-bold">
                        Exam Controller / Principal
                      </div>
                    </div>
                  </article>

                  {/* Dashed cut-line between 2 cards on same A4 page */}
                  {idxInPair === 0 && pair.length === 2 && (
                    <div className="my-5 flex items-center gap-2 text-[10px] text-slate-400">
                      <Scissors className="h-3.5 w-3.5 shrink-0" />
                      <div className="flex-1 border-t border-dashed border-slate-400" />
                      <span>Cut Here</span>
                      <div className="flex-1 border-t border-dashed border-slate-400" />
                    </div>
                  )}
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
