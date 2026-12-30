"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Loader2, Printer } from "lucide-react";
import { formatShortDate } from "@/components/super-admin/helpers";
import { toTitleCase } from "@/lib/format/text";
import type { DashboardOpsResponse } from "@/app/api/school/dashboard-ops/route";

export function PrintableAbsentListView({
  date,
  sessionId,
}: {
  date?: string;
  sessionId?: string;
}) {
  const [data, setData] = useState<DashboardOpsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (date) params.set("date", date);
        if (sessionId) params.set("sessionId", sessionId);
        const res = await fetch(`/api/school/dashboard-ops?${params.toString()}`, {
          cache: "no-store",
        });
        const json = (await res.json().catch(() => ({}))) as Partial<
          DashboardOpsResponse & { error?: string }
        >;
        if (!res.ok || !json.absentGroups) {
          if (!cancelled) setError(json.error || "Failed to load absent list.");
          return;
        }
        if (!cancelled) setData(json as DashboardOpsResponse);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Network error.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [date, sessionId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        Preparing A4 Absent List...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
        <div className="flex items-start gap-2">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="text-sm font-bold">Unable to load absent list</p>
            <p className="mt-1 text-xs">{error}</p>
            <Link href="/dashboard" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold underline">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const displaySchool = toTitleCase(data.school.name) || data.school.name;

  return (
    <div className="space-y-4">
      <style>{`@media print { @page { size: A4 portrait; margin: 10mm; } body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; background: #fff !important; } }`}</style>

      {/* Sticky Toolbar */}
      <div
        data-app-chrome="true"
        className="sticky top-2 z-30 mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-md backdrop-blur print:hidden"
      >
        <div>
          <p className="text-sm font-bold text-slate-900">
            Absent Today List ({data.totalAbsent} students)
          </p>
          <p className="text-xs text-slate-500">
            {formatShortDate(data.date)} · {data.sessionName ?? ""}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white"
          >
            <Printer className="h-3.5 w-3.5" /> Print / Save PDF
          </button>
        </div>
      </div>

      {/* Crisp White A4 Sheet */}
      <article
        className="print-paper mx-auto w-full max-w-[210mm] rounded-xl bg-white p-6 text-slate-900 shadow-md ring-1 ring-slate-200 print:max-w-none print:rounded-none print:p-0 print:shadow-none print:ring-0"
        style={{ backgroundColor: "#ffffff", color: "#0f172a" }}
      >
        <header className="flex items-center gap-4 border-b-2 border-slate-900 pb-3">
          {data.school.logo_url && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={data.school.logo_url}
              alt={displaySchool}
              className="h-14 w-14 shrink-0 rounded-lg object-contain ring-1 ring-slate-200"
            />
          )}
          <div className="flex-1 text-center">
            <h1 className="text-lg font-extrabold uppercase tracking-wide text-slate-900">
              {displaySchool}
            </h1>
            {data.school.address && (
              <p className="text-[11px] text-slate-600">{data.school.address}</p>
            )}
            <p className="mt-1 inline-block rounded bg-slate-900 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
              Daily Absent Students List — {formatShortDate(data.date)}
            </p>
          </div>
        </header>

        <div className="mt-3 flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>Session: {data.sessionName ?? "—"}</span>
          <span>Total Absent: {data.totalAbsent}</span>
        </div>

        {data.absentGroups.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-500">
            Zero students marked absent on {formatShortDate(data.date)}.
          </p>
        ) : (
          <div className="mt-4 space-y-5">
            {data.absentGroups.map((group) => (
              <section key={group.class_id} className="break-inside-avoid">
                <h2 className="mb-1.5 flex items-center justify-between rounded bg-slate-100 px-3 py-1.5 text-xs font-extrabold text-slate-900">
                  <span>Class: {group.class_label}</span>
                  <span>Absent: {group.students.length}</span>
                </h2>
                <table className="w-full border-collapse border border-slate-700 text-[11px]">
                  <thead>
                    <tr className="bg-slate-50 text-slate-900">
                      <th className="w-12 border border-slate-700 px-2 py-1.5 text-center">Roll</th>
                      <th className="w-24 border border-slate-700 px-2 py-1.5 text-left">Adm No</th>
                      <th className="border border-slate-700 px-2 py-1.5 text-left">Student Name</th>
                      <th className="border border-slate-700 px-2 py-1.5 text-left">Father&apos;s Name</th>
                      <th className="w-28 border border-slate-700 px-2 py-1.5 text-left">Mobile</th>
                      <th className="w-28 border border-slate-700 px-2 py-1.5 text-left">Call Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.students.map((s) => (
                      <tr key={s.student_id}>
                        <td className="border border-slate-700 px-2 py-1.5 text-center font-mono">
                          {s.roll_no || "—"}
                        </td>
                        <td className="border border-slate-700 px-2 py-1.5 font-mono">
                          {s.admission_no}
                        </td>
                        <td className="border border-slate-700 px-2 py-1.5 font-semibold">
                          {toTitleCase(s.full_name)}
                        </td>
                        <td className="border border-slate-700 px-2 py-1.5">
                          {toTitleCase(s.father_name)}
                        </td>
                        <td className="border border-slate-700 px-2 py-1.5 font-mono">
                          {s.phone}
                        </td>
                        <td className="border border-slate-700 px-2 py-1.5" />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}
          </div>
        )}

        <footer className="mt-10 flex justify-between pt-4 text-xs font-semibold text-slate-700">
          <span>Prepared By: __________________</span>
          <span>Principal Signature: __________________</span>
        </footer>
      </article>
    </div>
  );
}
