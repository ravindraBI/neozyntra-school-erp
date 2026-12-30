"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Loader2, Printer } from "lucide-react";
import { QrCodeBadge } from "@/components/id-cards/QrCodeBadge";
import { formatShortDate } from "@/components/super-admin/helpers";
import { dateToIndianWords } from "@/lib/utils/date-to-words";
import { formatAadhaarGrouped } from "@/types/students";

interface TcPrintData {
  record: {
    id: string;
    tc_number: string;
    doc_type: string;
    issue_date: string;
    last_class_studied: string | null;
    date_of_leaving: string | null;
    last_attendance_date: string | null;
    discontinuation_category: string | null;
    reason_for_leaving: string | null;
    dob_in_words: string | null;
    book_no: string | null;
    sr_no: string | null;
    scholar_no: string | null;
    conduct: string;
    promoted_to: string | null;
    fee_dues_cleared: boolean;
    remarks: string | null;
    status: string;
    reinstated_at: string | null;
    reinstate_reason: string | null;
  };
  school: {
    name: string;
    school_code: string;
    logo_url: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
  };
  settings: {
    principal_signature_url: string | null;
    school_stamp_url: string | null;
    tagline: string | null;
    udise_code?: string | null;
  };
  student: {
    full_name: string;
    admission_no: string;
    scholar_no: string | null;
    father_name: string;
    mother_name: string | null;
    gender: string | null;
    dob: string | null;
    admission_date: string;
    category: string | null;
    caste: string | null;
    religion: string | null;
    nationality: string | null;
    pen_no: string | null;
    apaar_id: string | null;
    samagra_id: string | null;
    aadhaar_no: string | null;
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
        <Loader2 className="h-5 w-5 animate-spin" /> Loading official certificate...
      </div>
    );
  }

  const { record, school, settings, student, sessionName } = data;
  const scholarDisplay = record.scholar_no || student.scholar_no || "—";
  const dobWords = record.dob_in_words || dateToIndianWords(student.dob) || "—";
  const title =
    record.doc_type === "bonafide"
      ? "BONAFIDE CERTIFICATE"
      : record.doc_type === "character"
        ? "CHARACTER CERTIFICATE"
        : "TRANSFER / SCHOOL LEAVING CERTIFICATE";

  // Exact QR verification format requested: SchoolCode | TCNo | ScholarNo | StudentName | IssueDate
  const qrPayload = [
    school.school_code,
    record.tc_number,
    scholarDisplay === "—" ? student.admission_no : scholarDisplay,
    student.full_name,
    record.issue_date,
  ].join(" | ");

  const isReinstated = Boolean(record.reinstated_at);
  const isCancelled = record.status === "cancelled";

  return (
    <div className="space-y-5">
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 6mm;
          }
        }
      `}</style>
      {/* Screen-only toolbar */}
      <div
        data-app-chrome="true"
        className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3 shadow-[var(--shadow-card)] print:hidden"
      >
        <div>
          <p className="text-sm font-bold text-[#0F172A] dark:text-[#F5F5F5]">
            {record.tc_number} · {title}
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
            Official A4 portrait stationery — always prints black-on-white paper
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/dashboard/tc"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[var(--surface-muted)] dark:text-[#E5E5E5]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="nz-accent-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold shadow-xs"
          >
            <Printer className="h-3.5 w-3.5" /> Print / Save PDF
          </button>
        </div>
      </div>

      {/* Printable A4 Sheet — STRICT forced pure-white official stationery (immune to Dark Mode) */}
      <article
        className="print-paper relative mx-auto w-full max-w-[210mm] rounded-sm border border-slate-300 bg-white p-3 text-slate-900 shadow-lg print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none"
        style={{
          backgroundColor: "#ffffff",
          color: "#0f172a",
          colorScheme: "light",
          WebkitPrintColorAdjust: "exact",
          printColorAdjust: "exact",
        }}
      >
        <div className="relative flex min-h-[275mm] flex-col justify-between border-[4px] border-double border-[#0F172A] bg-white p-6 font-serif text-[#0F172A] outline outline-1 outline-[#0F172A] -outline-offset-[8px] print:min-h-[277mm] print:p-7">
          {/* Subtle Center Watermark Logo */}
          {school.logo_url && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={school.logo_url}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 object-contain opacity-[0.055]"
            />
          )}

          {/* Cancelled / Reinstated Watermark */}
          {(isCancelled || isReinstated) && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <span className="-rotate-12 rounded-xl border-4 border-rose-600 px-8 py-2 font-sans text-4xl font-black uppercase tracking-widest text-rose-600/30">
                {isReinstated ? "CANCELLED / REINSTATED" : "CANCELLED"}
              </span>
            </div>
          )}

          <div className="relative z-[1]">
            {/* Top School Code & Session Strip */}
            <div className="mb-2 flex items-center justify-between border-b border-slate-300 pb-1.5 font-sans text-[10.5px] font-bold text-[#0F172A]">
              <span>
                School Code: {school.school_code}
                {settings.udise_code ? `  |  UDISE: ${settings.udise_code}` : ""}
              </span>
              <span>Academic Session: {sessionName || "—"}</span>
            </div>

            {/* Header with Logo, School Name/Address & Scannable QR */}
            <header className="flex items-center justify-between gap-3 border-b-2 border-[#0F172A] pb-3">
              {school.logo_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={school.logo_url}
                  alt={school.name}
                  className="h-[74px] w-[74px] shrink-0 object-contain"
                />
              ) : (
                <div className="flex h-[74px] w-[74px] shrink-0 items-center justify-center rounded-lg bg-[#0F172A] font-sans text-xl font-black text-white">
                  {school.name.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="flex-1 text-center">
                <h1 className="text-2xl font-black uppercase tracking-wide text-[#0F172A]">
                  {school.name}
                </h1>
                {settings.tagline && (
                  <p className="mt-0.5 text-[11px] font-semibold italic text-slate-600">
                    {settings.tagline}
                  </p>
                )}
                {school.address && (
                  <p className="mt-0.5 font-sans text-[11px] font-semibold text-slate-700">
                    {school.address}
                  </p>
                )}
                <p className="font-sans text-[10.5px] font-medium text-slate-600">
                  {school.phone ? `Phone: ${school.phone}` : ""}
                  {school.phone && school.email ? "  |  " : ""}
                  {school.email ? `Email: ${school.email}` : ""}
                </p>
              </div>

              <div className="shrink-0 text-center">
                <QrCodeBadge value={qrPayload} size={68} />
                <p className="mt-0.5 font-sans text-[8px] font-bold uppercase tracking-wider text-slate-500">
                  Verify TC
                </p>
              </div>
            </header>

            {/* Title Banner */}
            <div className="my-3 text-center">
              <span
                style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
                className="inline-block rounded bg-[#0F172A] px-7 py-1.5 font-sans text-sm font-black uppercase tracking-[0.14em] text-white"
              >
                {title}
              </span>
            </div>

            {/* Book No / Sr No / TC No / Scholar No Strip */}
            <div
              style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
              className="mb-3 grid grid-cols-4 gap-2 rounded border border-slate-300 bg-slate-50 px-3 py-2 font-sans text-[11px]"
            >
              <div>
                <span className="font-bold text-slate-600">Book No: </span>
                <span className="font-mono font-bold text-[#0F172A]">
                  {record.book_no || "01"}
                </span>
              </div>
              <div>
                <span className="font-bold text-slate-600">Sr. No: </span>
                <span className="font-mono font-bold text-[#0F172A]">
                  {record.sr_no || "—"}
                </span>
              </div>
              <div>
                <span className="font-bold text-slate-600">T.C. No: </span>
                <span className="font-mono font-extrabold text-rose-700">
                  {record.tc_number}
                </span>
              </div>
              <div>
                <span className="font-bold text-slate-600">Scholar No: </span>
                <span className="font-mono font-extrabold text-indigo-900">
                  {scholarDisplay}
                </span>
              </div>
            </div>

            {record.doc_type === "tc" ? (
              <>
                <table className="w-full border-collapse text-[12.5px] leading-snug">
                  <tbody>
                    {[
                      [
                        "1.",
                        "Name of the Pupil (Full Name)",
                        student.full_name.toUpperCase(),
                      ],
                      ["2.", "Father's Name", student.father_name.toUpperCase()],
                      [
                        "3.",
                        "Mother's Name",
                        student.mother_name ? student.mother_name.toUpperCase() : "—",
                      ],
                      [
                        "4.",
                        "Admission Number",
                        student.admission_no,
                      ],
                      [
                        "5.",
                        "Gender & Nationality",
                        `${(student.gender || "—").toUpperCase()}  /  ${
                          student.nationality || "Indian"
                        }`,
                      ],
                      [
                        "6.",
                        "Religion, Category & Caste",
                        `${student.religion || "—"}  |  Category: ${
                          student.category || "General"
                        }${student.caste ? ` (${student.caste})` : ""}`,
                      ],
                      [
                        "7.",
                        "Date of Birth (in Figures)",
                        student.dob ? formatShortDate(student.dob) : "—",
                      ],
                      ["8.", "Date of Birth (in Words)", dobWords],
                      [
                        "9.",
                        "Government / Academic IDs",
                        `PEN: ${student.pen_no || "—"}  |  APAAR: ${
                          student.apaar_id || "—"
                        }  |  Samagra: ${student.samagra_id || "—"}${
                          student.aadhaar_no
                            ? `  |  Aadhaar: ${formatAadhaarGrouped(student.aadhaar_no)}`
                            : ""
                        }`,
                      ],
                      [
                        "10.",
                        "Date of First Admission in School",
                        formatShortDate(student.admission_date),
                      ],
                      [
                        "11.",
                        "Class in which the pupil last studied",
                        record.last_class_studied || "—",
                      ],
                      [
                        "12.",
                        "Date of Leaving / Last Attendance",
                        `${
                          record.date_of_leaving
                            ? formatShortDate(record.date_of_leaving)
                            : "—"
                        }  (Last Attended: ${
                          record.last_attendance_date
                            ? formatShortDate(record.last_attendance_date)
                            : "—"
                        })`,
                      ],
                      [
                        "13.",
                        "Whether qualified for promotion to higher class",
                        record.promoted_to || "—",
                      ],
                      [
                        "14.",
                        "Whether the pupil has paid all school fee dues",
                        record.fee_dues_cleared
                          ? "Yes — All Dues Cleared"
                          : "No (see remarks below)",
                      ],
                      ["15.", "General Conduct & Character", record.conduct],
                    ].map(([num, label, val]) => (
                      <tr key={num} className="border-b border-dashed border-slate-300">
                        <td className="w-8 py-[5.5px] text-center font-bold text-[#0F172A]">
                          {num}
                        </td>
                        <td className="w-[41%] py-[5.5px] pr-2 font-semibold text-slate-800">
                          {label}
                        </td>
                        <td className="py-[5.5px] font-bold text-[#0F172A]">
                          : &nbsp;{val}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Structured Discontinuation Category & Remarks Box */}
                <div
                  style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
                  className="mt-3 rounded border border-rose-300 border-l-4 border-l-rose-600 bg-rose-50/70 px-3.5 py-2.5 font-sans"
                >
                  <p className="text-[10px] font-extrabold uppercase tracking-wide text-rose-800">
                    16. Reason for Leaving / Discontinuation Category
                  </p>
                  <p className="mt-0.5 text-[12.5px] font-extrabold text-[#0F172A]">
                    {record.discontinuation_category || "2. Left School With T.C"}
                    {record.reason_for_leaving
                      ? ` — ${record.reason_for_leaving}`
                      : ""}
                  </p>
                  {record.remarks && (
                    <p className="mt-1 text-[11px] text-slate-700">
                      <b>Remarks:</b> {record.remarks}
                    </p>
                  )}
                </div>
              </>
            ) : record.doc_type === "bonafide" ? (
              <div className="space-y-4 py-8 text-[15px] leading-loose text-slate-900">
                <p>
                  This is to certify that{" "}
                  <strong className="uppercase">{student.full_name}</strong>,
                  son/daughter of <strong>{student.father_name}</strong>
                  {student.mother_name ? ` and ${student.mother_name}` : ""},
                  bearing Admission No.{" "}
                  <strong className="font-mono">{student.admission_no}</strong>
                  {scholarDisplay !== "—" ? (
                    <>
                      {" "}
                      and Scholar No.{" "}
                      <strong className="font-mono">{scholarDisplay}</strong>
                    </>
                  ) : null}
                  , is a bonafide student of this institution studying in Class{" "}
                  <strong>{record.last_class_studied || "—"}</strong> during the
                  academic session <strong>{sessionName}</strong>.
                </p>
                {student.dob && (
                  <p>
                    As per the school admission register, his/her Date of Birth
                    is <strong>{formatShortDate(student.dob)}</strong> (
                    <em>{dobWords}</em>).
                  </p>
                )}
                {(student.pen_no || student.apaar_id || student.samagra_id) && (
                  <p className="font-sans text-xs text-slate-700">
                    <strong>IDs:</strong> PEN: {student.pen_no || "—"} &nbsp;|&nbsp;
                    APAAR: {student.apaar_id || "—"} &nbsp;|&nbsp; Samagra:{" "}
                    {student.samagra_id || "—"}
                  </p>
                )}
                <p>
                  This certificate is issued on request for official purposes.
                </p>
              </div>
            ) : (
              <div className="space-y-4 py-8 text-[15px] leading-loose text-slate-900">
                <p>
                  This is to certify that{" "}
                  <strong className="uppercase">{student.full_name}</strong>,
                  son/daughter of <strong>{student.father_name}</strong>,
                  Admission No.{" "}
                  <strong className="font-mono">{student.admission_no}</strong>
                  {scholarDisplay !== "—" ? (
                    <>
                      {" "}
                      (Scholar No.{" "}
                      <strong className="font-mono">{scholarDisplay}</strong>)
                    </>
                  ) : null}
                  , studied in Class{" "}
                  <strong>{record.last_class_studied || "—"}</strong> during
                  session <strong>{sessionName}</strong>.
                </p>
                <p>
                  During his/her stay at this institution, he/she bore a{" "}
                  <strong className="uppercase">{record.conduct}</strong> moral
                  character and conduct. We wish him/her every success in future
                  endeavors.
                </p>
              </div>
            )}
          </div>

          {/* Official Footer & Uploaded Principal Signature + School Stamp */}
          <div className="relative z-[1] mt-6">
            <p className="mb-3 text-[11px] italic text-slate-700">
              Certified that the above information is in accordance with the
              School Scholar &amp; General Register.
            </p>
            <div className="flex items-end justify-between border-t-[1.5px] border-[#0F172A] pt-3 font-sans">
              <div>
                <p className="text-[11px] font-bold text-[#0F172A]">
                  Date of Issue: {formatShortDate(record.issue_date)}
                </p>
                <p className="mt-0.5 text-[9.5px] text-slate-500">
                  Doc Ref: {record.tc_number}
                </p>
              </div>

              <div className="text-center">
                <div className="h-10" />
                <div className="border-t border-slate-700 px-5 pt-1 text-[10.5px] font-bold text-[#0F172A]">
                  Class Teacher
                </div>
              </div>

              <div className="text-center">
                <div className="h-10" />
                <div className="border-t border-slate-700 px-5 pt-1 text-[10.5px] font-bold text-[#0F172A]">
                  Checked By (Clerk)
                </div>
              </div>

              <div className="relative flex flex-col items-center">
                <div className="relative flex h-16 w-40 items-end justify-center gap-2">
                  {settings.school_stamp_url && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={settings.school_stamp_url}
                      alt="School Stamp"
                      className="h-16 w-16 object-contain opacity-90"
                    />
                  )}
                  {settings.principal_signature_url && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={settings.principal_signature_url}
                      alt="Principal Signature"
                      className="max-h-14 max-w-[110px] object-contain"
                    />
                  )}
                </div>
                <div className="border-t border-slate-700 px-6 pt-1 text-center text-[10.5px] font-bold text-[#0F172A]">
                  Principal / Headmaster
                  <span className="block text-[9px] font-medium text-slate-500">
                    (Seal &amp; Signature)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
