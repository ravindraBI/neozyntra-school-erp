"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Award, Loader2, Printer } from "lucide-react";
import { QrCodeBadge } from "@/components/id-cards/QrCodeBadge";
import { formatShortDate } from "@/components/super-admin/helpers";
import { getTodayIstString } from "@/lib/attendance/format";
import type { ClassResultsResponse } from "@/types/exams";

interface PrintableCertificatesViewProps {
  examId: string;
  classId: string;
}

function rankLabel(rank: number): {
  title: string;
  badge: string;
  accent: string;
  ring: string;
} {
  if (rank === 1) {
    return {
      title: "1st Position",
      badge: "GOLD MERIT AWARD",
      accent: "#B45309",
      ring: "#F59E0B",
    };
  }
  if (rank === 2) {
    return {
      title: "2nd Position",
      badge: "SILVER MERIT AWARD",
      accent: "#334155",
      ring: "#94A3B8",
    };
  }
  return {
    title: "3rd Position",
    badge: "BRONZE MERIT AWARD",
    accent: "#9A3412",
    ring: "#FB923C",
  };
}

export function PrintableCertificatesView({
  examId,
  classId,
}: PrintableCertificatesViewProps) {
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
          if (!cancelled) {
            setError(json.error || "Failed to load merit certificate data.");
          }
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
        <span>Generating Top-3 merit certificates...</span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="text-sm font-semibold">Unable to Load Certificates</p>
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

  const toppers = data.students
    .filter((s) => s.resultStatus === "PASS" && s.rank !== null && s.rank <= 3)
    .sort((a, b) => {
      if ((a.rank ?? 99) !== (b.rank ?? 99)) {
        return (a.rank ?? 99) - (b.rank ?? 99);
      }
      return b.percentage - a.percentage;
    });

  if (toppers.length === 0) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-amber-900">
        <Award className="mx-auto h-9 w-9 text-amber-500" />
        <p className="mt-2 text-sm font-bold">No Eligible Top-3 Rank Holders</p>
        <p className="mt-1 text-xs">
          Ensure marks are entered and at least one student has PASS status in{" "}
          <strong>
            {data.classItem.name} - {data.classItem.section}
          </strong>
          .
        </p>
        <Link
          href="/dashboard/exams?tab=reports"
          className="mt-4 inline-flex items-center gap-1 text-xs font-semibold underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Exams
        </Link>
      </div>
    );
  }

  const issueDate = formatShortDate(getTodayIstString());

  return (
    <div className="space-y-6">
      <style>{`@media print { @page { size: A4 landscape; margin: 7mm; } }`}</style>

      {/* Non-printable Action Bar */}
      <div
        data-app-chrome="true"
        className="mx-auto flex max-w-[297mm] flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-xs print:hidden"
      >
        <div>
          <p className="text-sm font-bold text-slate-900">
            {toppers.length} Merit Certificate
            {toppers.length === 1 ? "" : "s"} Ready (A4 Landscape)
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
            <span>Print / Save Certificates PDF</span>
          </button>
        </div>
      </div>

      {/* Certificate Pages (1 per winner, A4 landscape) */}
      <div className="space-y-8 print:space-y-0">
        {toppers.map((st, idx) => {
          const isLast = idx === toppers.length - 1;
          const rank = st.rank ?? 1;
          const meta = rankLabel(rank);
          const qrValue = `${data.school.school_code} | MERIT | ${data.exam.name} | ${
            st.scholar_no || st.admission_no
          } | Rank #${rank} | ${st.percentage.toFixed(2)}%`;

          return (
            <article
              key={st.student_id}
              className={`print-paper mx-auto w-full max-w-[297mm] border border-slate-300 bg-white p-3 text-slate-900 shadow-lg print:h-[195mm] print:max-w-none print:border-0 print:p-0 print:shadow-none ${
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
              {/* Outer Indigo Frame */}
              <div className="relative flex h-full min-h-[188mm] flex-col justify-between rounded-sm border-[6px] border-indigo-950 bg-gradient-to-br from-amber-50/40 via-white to-indigo-50/40 p-3 print:min-h-[195mm]">
                {/* Inner Gold Frame */}
                <div className="relative flex flex-1 flex-col items-center justify-between border-[3px] border-double border-amber-500 px-10 py-8 text-center">
                  {/* Decorative Corners */}
                  <span className="pointer-events-none absolute left-2 top-2 h-8 w-8 border-l-4 border-t-4 border-indigo-900" />
                  <span className="pointer-events-none absolute right-2 top-2 h-8 w-8 border-r-4 border-t-4 border-indigo-900" />
                  <span className="pointer-events-none absolute bottom-2 left-2 h-8 w-8 border-b-4 border-l-4 border-indigo-900" />
                  <span className="pointer-events-none absolute bottom-2 right-2 h-8 w-8 border-b-4 border-r-4 border-indigo-900" />

                  {/* School Branding */}
                  <header className="flex w-full flex-col items-center">
                    {data.school.logo_url ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={data.school.logo_url}
                        alt={data.school.name}
                        className="mb-2 h-16 w-16 rounded-full object-contain p-1 ring-2 ring-amber-400"
                      />
                    ) : (
                      <div className="mb-2 flex h-16 w-16 items-center justify-center rounded-full bg-indigo-950 text-xl font-extrabold text-amber-300 ring-2 ring-amber-400">
                        {data.school.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <h1 className="text-2xl font-black uppercase tracking-[0.14em] text-indigo-950">
                      {data.school.name}
                    </h1>
                    {data.school.address && (
                      <p className="mt-0.5 text-xs font-medium text-slate-600">
                        {data.school.address}
                      </p>
                    )}
                  </header>

                  {/* Certificate Title & Award Badge */}
                  <div className="my-4 space-y-2">
                    <p className="text-xs font-extrabold uppercase tracking-[0.3em] text-amber-700">
                      {meta.badge}
                    </p>
                    <h2 className="font-serif text-4xl font-bold tracking-wide text-indigo-950 sm:text-5xl">
                      Certificate of Merit
                    </h2>
                    <div className="mx-auto h-0.5 w-48 bg-gradient-to-r from-transparent via-amber-500 to-transparent" />
                    <p className="pt-2 text-sm italic text-slate-600">
                      This certificate is proudly presented to
                    </p>
                    <p className="font-serif text-3xl font-extrabold uppercase tracking-wide text-indigo-950 underline decoration-amber-500 decoration-2 underline-offset-8 sm:text-4xl">
                      {st.full_name}
                    </p>
                    <p className="pt-3 text-sm leading-relaxed text-slate-700">
                      Son / Daughter of{" "}
                      <strong className="text-slate-900">
                        {st.father_name}
                      </strong>
                      {st.scholar_no ? (
                        <>
                          {" "}
                          · Scholar No:{" "}
                          <strong className="font-mono text-slate-900">
                            {st.scholar_no}
                          </strong>
                        </>
                      ) : null}
                      <br />
                      student of{" "}
                      <strong className="text-slate-900">
                        Class {data.classItem.name} - {data.classItem.section}
                      </strong>
                      , for securing{" "}
                      <span
                        className="mx-1 inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-sm font-extrabold text-white"
                        style={{ backgroundColor: meta.accent }}
                      >
                        <Award className="h-3.5 w-3.5" />
                        {meta.title}
                      </span>{" "}
                      in the <strong>{data.exam.name}</strong> (Session{" "}
                      <strong>{data.session.name}</strong>).
                    </p>

                    {/* Score Chips */}
                    <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
                      <div className="rounded-xl border border-amber-300 bg-white/90 px-5 py-2 shadow-xs">
                        <span className="block text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                          Percentage
                        </span>
                        <span className="font-mono text-lg font-black text-indigo-950">
                          {st.percentage.toFixed(2)}%
                        </span>
                      </div>
                      <div className="rounded-xl border border-amber-300 bg-white/90 px-5 py-2 shadow-xs">
                        <span className="block text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                          Grade
                        </span>
                        <span className="font-mono text-lg font-black text-emerald-700">
                          {st.overallGrade}
                        </span>
                      </div>
                      <div className="rounded-xl border border-amber-300 bg-white/90 px-5 py-2 shadow-xs">
                        <span className="block text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                          Total Marks
                        </span>
                        <span className="font-mono text-lg font-black text-indigo-950">
                          {st.totalObtained} / {st.totalMax}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Footer: Date, QR, Signature & Stamp */}
                  <footer className="grid w-full grid-cols-3 items-end gap-6 pt-4">
                    <div className="text-left">
                      <p className="text-[11px] font-semibold text-slate-500">
                        Date of Issue
                      </p>
                      <p className="font-mono text-sm font-bold text-slate-900">
                        {issueDate}
                      </p>
                    </div>

                    <div className="flex flex-col items-center">
                      <QrCodeBadge value={qrValue} size={58} />
                      <span className="mt-1 font-mono text-[8px] text-slate-400">
                        Verify Merit Record
                      </span>
                    </div>

                    <div className="flex flex-col items-center">
                      <div className="mb-1 flex items-end gap-2">
                        {data.school.school_stamp_url && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={data.school.school_stamp_url}
                            alt="School Stamp"
                            className="h-12 w-12 object-contain opacity-90"
                          />
                        )}
                        {data.school.principal_signature_url && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={data.school.principal_signature_url}
                            alt="Principal Signature"
                            className="h-10 max-w-[110px] object-contain"
                          />
                        )}
                      </div>
                      <div className="w-44 border-t-2 border-indigo-950 pt-1 text-center text-xs font-extrabold uppercase tracking-wider text-indigo-950">
                        Principal
                      </div>
                    </div>
                  </footer>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
