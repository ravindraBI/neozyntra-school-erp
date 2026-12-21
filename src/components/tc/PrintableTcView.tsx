"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Loader2, Printer } from "lucide-react";
import { formatShortDate } from "@/components/super-admin/helpers";

interface TcPrintData {
  record: {
    id: string;
    tc_number: string;
    doc_type: string;
    issue_date: string;
    last_class_studied: string | null;
    date_of_leaving: string | null;
    reason_for_leaving: string | null;
    conduct: string;
    promoted_to: string | null;
    fee_dues_cleared: boolean;
    remarks: string | null;
    status: string;
  };
  school: {
    name: string;
    logo_url: string | null;
    address: string | null;
    phone: string | null;
  };
  student: {
    full_name: string;
    admission_no: string;
    father_name: string;
    mother_name: string | null;
    dob: string | null;
    admission_date: string;
    category: string | null;
    address: string | null;
  };
  sessionName: string;
}

export function PrintableTcView({ id }: { id: string }) {
  const [data, setData] = useState<TcPrintData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/school/tc/${id}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Not found.");
        if (active) setData(json as TcPrintData);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Error");
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (error) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <AlertCircle className="mb-2 h-5 w-5" />
        <p className="text-sm font-semibold">{error}</p>
        <Link href="/dashboard/tc" className="mt-2 inline-block text-xs underline">
          Back to Certificates
        </Link>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading certificate...
      </div>
    );
  }

  const { record, school, student, sessionName } = data;
  const title =
    record.doc_type === "bonafide"
      ? "BONAFIDE CERTIFICATE"
      : record.doc_type === "character"
        ? "CHARACTER CERTIFICATE"
        : "SCHOOL TRANSFER CERTIFICATE";

  return (
    <div className="space-y-6">
      <div className="mx-auto flex max-w-[210mm] items-center justify-between rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-xs print:hidden">
        <p className="text-sm font-bold text-slate-900">
          {record.tc_number} · {title}
        </p>
        <div className="flex gap-2">
          <Link
            href="/dashboard/tc"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1120] px-4 py-1.5 text-xs font-semibold text-white"
          >
            <Printer className="h-3.5 w-3.5" /> Print / Save PDF
          </button>
        </div>
      </div>

      <article className="relative mx-auto w-full max-w-[210mm] bg-white p-4 shadow-sm print:max-w-none print:p-0 print:shadow-none">
        <div className="relative border-[4px] border-double border-slate-900 p-8 print:p-10">
          {record.status === "cancelled" && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="-rotate-12 rounded-xl border-4 border-rose-600 px-8 py-2 text-5xl font-black uppercase tracking-widest text-rose-600/30">
                CANCELLED
              </span>
            </div>
          )}

          {/* School Header */}
          <header className="flex items-center gap-4 border-b-2 border-slate-900 pb-5">
            {school.logo_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={school.logo_url}
                alt={school.name}
                className="h-20 w-20 shrink-0 rounded-lg object-cover ring-1 ring-slate-300"
              />
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xl font-bold text-white">
                {school.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="flex-1 text-center">
              <h1 className="text-2xl font-extrabold uppercase tracking-wide text-slate-900">
                {school.name}
              </h1>
              {school.address && (
                <p className="mt-1 text-xs text-slate-600">{school.address}</p>
              )}
              {school.phone && (
                <p className="text-xs font-medium text-slate-600">
                  Contact: {school.phone}
                </p>
              )}
            </div>
            <div className="hidden w-20 sm:block" />
          </header>

          <div className="mt-5 flex items-center justify-between text-xs font-bold">
            <span>
              Ref / Cert No.:{" "}
              <span className="font-mono text-slate-900">{record.tc_number}</span>
            </span>
            <span>Date: {formatShortDate(record.issue_date)}</span>
          </div>

          <div className="my-5 rounded bg-slate-900 py-2 text-center text-base font-extrabold tracking-widest text-white">
            {title}
          </div>

          {record.doc_type === "tc" ? (
            <table className="w-full border-collapse text-sm leading-relaxed">
              <tbody>
                {[
                  ["1. Name of Student", student.full_name.toUpperCase()],
                  ["2. Father's Name", student.father_name],
                  ["3. Mother's Name", student.mother_name || "—"],
                  ["4. Admission / Scholar No.", student.admission_no],
                  [
                    "5. Date of Birth",
                    student.dob ? formatShortDate(student.dob) : "—",
                  ],
                  ["6. Category", student.category || "General"],
                  [
                    "7. Date of Admission",
                    formatShortDate(student.admission_date),
                  ],
                  [
                    "8. Class Last Studied",
                    record.last_class_studied || "—",
                  ],
                  [
                    "9. Date of Leaving School",
                    record.date_of_leaving
                      ? formatShortDate(record.date_of_leaving)
                      : "—",
                  ],
                  [
                    "10. Reason for Leaving",
                    record.reason_for_leaving || "—",
                  ],
                  ["11. Promoted To", record.promoted_to || "—"],
                  [
                    "12. Fee Dues Cleared?",
                    record.fee_dues_cleared ? "Yes" : "No (see remarks)",
                  ],
                  ["13. Conduct & Character", record.conduct],
                  ["14. Remarks", record.remarks || "—"],
                ].map(([label, val]) => (
                  <tr key={label} className="border-b border-slate-200">
                    <td className="w-64 py-2.5 pr-4 font-semibold text-slate-700">
                      {label}
                    </td>
                    <td className="py-2.5 font-bold text-slate-900">{val}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : record.doc_type === "bonafide" ? (
            <p className="py-8 text-base leading-loose text-slate-800">
              This is to certify that{" "}
              <strong className="uppercase">{student.full_name}</strong>,
              son/daughter of <strong>{student.father_name}</strong>
              {student.mother_name ? ` and ${student.mother_name}` : ""},
              bearing Admission No.{" "}
              <strong className="font-mono">{student.admission_no}</strong>, is
              a bonafide student of this institution studying in Class{" "}
              <strong>{record.last_class_studied || "—"}</strong> during the
              academic session <strong>{sessionName}</strong>.
              {student.dob ? (
                <>
                  {" "}
                  As per school records, his/her Date of Birth is{" "}
                  <strong>{formatShortDate(student.dob)}</strong>.
                </>
              ) : null}{" "}
              This certificate is issued on request for official purposes.
            </p>
          ) : (
            <p className="py-8 text-base leading-loose text-slate-800">
              This is to certify that{" "}
              <strong className="uppercase">{student.full_name}</strong>,
              son/daughter of <strong>{student.father_name}</strong>, Admission
              No. <strong className="font-mono">{student.admission_no}</strong>,
              studied in Class{" "}
              <strong>{record.last_class_studied || "—"}</strong> during
              session <strong>{sessionName}</strong>. During his/her stay at
              this school, he/she bore a{" "}
              <strong className="uppercase">{record.conduct}</strong> moral
              character and conduct. We wish him/her every success in future
              endeavors.
            </p>
          )}

          <div className="mt-20 flex items-end justify-between text-xs font-bold text-slate-800">
            <div className="border-t border-slate-800 px-8 pt-1.5">Clerk</div>
            <div className="text-center text-[10px] font-medium text-slate-500">
              School Seal
            </div>
            <div className="border-t border-slate-800 px-8 pt-1.5">
              Principal
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
