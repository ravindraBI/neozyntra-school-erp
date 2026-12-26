"use client";

import { Printer, X } from "lucide-react";
import { QrCodeBadge } from "@/components/id-cards/QrCodeBadge";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatGradingScaleRanges } from "@/lib/exams/grading";
import { formatINR } from "@/lib/fees/calc";
import { formatPaymentMode } from "@/lib/fees/format";
import { amountToIndianWords } from "@/lib/fees/words";
import { formatTime12h } from "@/types/sprint4c";
import type {
  PortalAcademicsResponse,
  PortalExamResultCard,
  PortalFeeReceipt,
  PortalFeesResponse,
  PortalHallTicketExam,
} from "@/types/portal";

export function PortalFeeReceiptModal({
  receipt,
  data,
  onClose,
}: {
  receipt: PortalFeeReceipt;
  data: PortalFeesResponse;
  onClose: () => void;
}) {
  const { school, session, family } = data;
  const qrPayload = `${school.school_code} | ${receipt.receipt_no} | ${
    receipt.physical_slip_no || "NA"
  } | ${receipt.total_amount} | ${receipt.payment_date}`;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 p-2 sm:p-5 overflow-y-auto backdrop-blur-sm print:static print:bg-white print:p-0 print:overflow-visible"
      role="dialog"
      aria-modal="true"
    >
      <style>{`@media print { @page { size: A4 portrait; margin: 8mm; } }`}</style>

      {/* Top Toolbar */}
      <div className="mx-auto mb-3 flex w-full max-w-[210mm] items-center justify-between gap-2 rounded-2xl bg-white px-4 py-2.5 shadow-lg print:hidden">
        <p className="truncate text-xs font-bold text-slate-900">
          Receipt {receipt.receipt_no}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* White Printable Sheet */}
      <article className="print-paper mx-auto w-full max-w-[210mm] rounded-xl bg-white p-5 text-[11px] text-slate-900 shadow-2xl print:max-w-none print:rounded-none print:p-2 print:shadow-none">
        <div className="border-2 border-slate-900 p-4 sm:p-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b-2 border-slate-900 pb-3">
            <div className="flex items-start gap-3">
              {school.logo_url && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={school.logo_url}
                  alt={school.name}
                  className="h-12 w-12 rounded-md border border-slate-200 object-contain"
                />
              )}
              <div>
                <h2 className="text-base font-black uppercase tracking-tight text-slate-950">
                  {school.name}
                </h2>
                {school.tagline && (
                  <p className="text-[10px] italic text-slate-600">{school.tagline}</p>
                )}
                {school.address && (
                  <p className="text-[10px] text-slate-600">{school.address}</p>
                )}
                {school.phone && (
                  <p className="text-[10px] text-slate-600">Ph: {school.phone}</p>
                )}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <span className="inline-flex rounded bg-slate-900 px-2 py-0.5 text-[9px] font-bold uppercase text-white">
                Digital Fee Receipt
              </span>
              <p className="mt-1 font-mono text-xs font-black text-slate-950">
                {receipt.receipt_no}
              </p>
              {receipt.physical_slip_no && (
                <p className="font-mono text-[10px] font-semibold text-indigo-800">
                  Slip: {receipt.physical_slip_no}
                </p>
              )}
              <p className="text-[10px] text-slate-700">
                Date: <strong>{formatShortDate(receipt.payment_date)}</strong>
              </p>
              {session && (
                <p className="text-[9px] text-slate-500">Session: {session.name}</p>
              )}
            </div>
          </div>

          {/* Family Info */}
          <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-3">
            <div>
              <span className="block text-[9px] font-semibold uppercase text-slate-500">
                Parent / Family
              </span>
              <strong className="text-slate-950">
                {family.father_name} ({family.family_code})
              </strong>
            </div>
            <div>
              <span className="block text-[9px] font-semibold uppercase text-slate-500">
                Phone / Village
              </span>
              <span className="font-mono text-slate-800">
                {family.primary_phone}
                {family.village ? ` · ${family.village}` : ""}
              </span>
            </div>
            <div>
              <span className="block text-[9px] font-semibold uppercase text-slate-500">
                Payment Mode
              </span>
              <strong className="text-slate-900">
                {formatPaymentMode(receipt.payment_mode)}
              </strong>
            </div>
          </div>

          {/* Items Table */}
          <table className="mt-3 w-full border-collapse text-left text-[10.5px]">
            <thead>
              <tr className="border-y border-slate-400 bg-slate-100 text-[9px] font-bold uppercase text-slate-700">
                <th className="w-7 px-2 py-1.5">#</th>
                <th className="px-2 py-1.5">Particulars</th>
                <th className="px-2 py-1.5">Period</th>
                <th className="px-2 py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(() => {
                let rowNo = 0;
                const rows = [];
                if (receipt.old_arrears_paid > 0) {
                  rowNo += 1;
                  rows.push(
                    <tr key="old">
                      <td className="px-2 py-1.5 font-mono text-slate-500">{rowNo}</td>
                      <td className="px-2 py-1.5 font-bold text-amber-900">
                        Old Session Arrears Cleared (FIFO)
                      </td>
                      <td className="px-2 py-1.5 text-slate-600">Prev. Dues</td>
                      <td className="px-2 py-1.5 text-right font-mono font-bold">
                        {formatINR(receipt.old_arrears_paid)}
                      </td>
                    </tr>
                  );
                }
                for (const it of receipt.items) {
                  rowNo += 1;
                  rows.push(
                    <tr key={it.id}>
                      <td className="px-2 py-1.5 font-mono text-slate-500">{rowNo}</td>
                      <td className="px-2 py-1.5">
                        <strong>{it.fee_head_name}</strong>
                        {it.student_name && (
                          <span className="ml-1 text-[9.5px] text-slate-500">
                            — {it.student_name}
                            {it.class_label ? ` (${it.class_label})` : ""}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-slate-600">{it.billing_period}</td>
                      <td className="px-2 py-1.5 text-right font-mono font-semibold">
                        {formatINR(it.allocated_amount)}
                      </td>
                    </tr>
                  );
                }
                if (receipt.late_fee > 0) {
                  rowNo += 1;
                  rows.push(
                    <tr key="late">
                      <td className="px-2 py-1.5 font-mono text-slate-500">{rowNo}</td>
                      <td className="px-2 py-1.5">Late Fee</td>
                      <td className="px-2 py-1.5">—</td>
                      <td className="px-2 py-1.5 text-right font-mono">
                        {formatINR(receipt.late_fee)}
                      </td>
                    </tr>
                  );
                }
                if (receipt.gst_amount > 0) {
                  rowNo += 1;
                  rows.push(
                    <tr key="gst">
                      <td className="px-2 py-1.5 font-mono text-slate-500">{rowNo}</td>
                      <td className="px-2 py-1.5">GST</td>
                      <td className="px-2 py-1.5">—</td>
                      <td className="px-2 py-1.5 text-right font-mono">
                        {formatINR(receipt.gst_amount)}
                      </td>
                    </tr>
                  );
                }
                if (rows.length === 0) {
                  rows.push(
                    <tr key="fallback">
                      <td className="px-2 py-1.5 font-mono text-slate-500">1</td>
                      <td className="px-2 py-1.5">Fee Deposit ({receipt.student_name})</td>
                      <td className="px-2 py-1.5">—</td>
                      <td className="px-2 py-1.5 text-right font-mono">
                        {formatINR(receipt.total_amount)}
                      </td>
                    </tr>
                  );
                }
                return rows;
              })()}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-900 bg-slate-100">
                <td colSpan={3} className="px-2 py-1.5 text-right font-bold uppercase">
                  Total Paid
                </td>
                <td className="px-2 py-1.5 text-right font-mono text-xs font-black">
                  {formatINR(receipt.total_amount)}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* Split + Words + QR */}
          <div className="mt-3 flex flex-col items-start justify-between gap-3 sm:flex-row">
            <div className="w-full flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[10px]">
                <span>
                  Cash: <strong className="font-mono">{formatINR(receipt.cash_amount)}</strong>
                </span>
                <span className="text-slate-300">|</span>
                <span>
                  Online/UPI:{" "}
                  <strong className="font-mono">{formatINR(receipt.online_amount)}</strong>
                </span>
                {receipt.reference_no && (
                  <>
                    <span className="text-slate-300">|</span>
                    <span className="font-mono">Ref: {receipt.reference_no}</span>
                  </>
                )}
              </div>
              <p className="text-[10px] text-slate-800">
                <strong>In Words:</strong>{" "}
                <span className="italic">{amountToIndianWords(receipt.total_amount)}</span>
              </p>
              <p className="text-[10px] text-slate-600">
                Current Family Balance Pending:{" "}
                <strong className="font-mono text-slate-950">
                  {formatINR(family.total_pending)}
                </strong>
              </p>
              {receipt.remarks && (
                <p className="text-[10px] text-slate-600">
                  <strong>Remarks:</strong> {receipt.remarks}
                </p>
              )}
            </div>
            <div className="flex shrink-0 flex-col items-center rounded border border-slate-200 bg-white p-1.5">
              <QrCodeBadge value={qrPayload} size={62} />
              <span className="mt-0.5 text-[7.5px] font-bold uppercase text-slate-500">
                Scan to Verify
              </span>
            </div>
          </div>

          {/* Signatures */}
          <div className="mt-6 flex items-end justify-between border-t border-dotted border-slate-300 pt-2 text-[9.5px] text-slate-600">
            <div>
              <p className="font-semibold text-slate-800">
                Received By: {receipt.collector_name}
              </p>
              <p className="text-[8.5px] text-slate-400">Digitally generated receipt</p>
            </div>
            <div className="flex items-end gap-3">
              {school.school_stamp_url && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={school.school_stamp_url}
                  alt="School stamp"
                  className="h-10 w-10 object-contain opacity-85"
                />
              )}
              <div className="text-right">
                {school.principal_signature_url && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={school.principal_signature_url}
                    alt="Principal signature"
                    className="ml-auto mb-0.5 h-7 max-w-[96px] object-contain"
                  />
                )}
                <span className="font-bold text-slate-900">Authorized Signatory</span>
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}

export function PortalReportCardModal({
  card,
  school,
  onClose,
}: {
  card: PortalExamResultCard;
  school: PortalAcademicsResponse["school"];
  onClose: () => void;
}) {
  const { student, exam } = card;
  const scaleRanges = formatGradingScaleRanges(card.gradingScale);
  const qrValue = `${school.school_code} | ${exam.name} | ${
    student.scholar_no || student.admission_no
  } | ${student.totalObtained}/${student.totalMax} | ${student.percentage.toFixed(
    2
  )}% | ${student.resultStatus}`;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 p-2 sm:p-5 overflow-y-auto backdrop-blur-sm print:static print:bg-white print:p-0 print:overflow-visible"
      role="dialog"
      aria-modal="true"
    >
      <style>{`@media print { @page { size: A4 portrait; margin: 7mm; } }`}</style>

      <div className="mx-auto mb-3 flex w-full max-w-[210mm] items-center justify-between gap-2 rounded-2xl bg-white px-4 py-2.5 shadow-lg print:hidden">
        <p className="truncate text-xs font-bold text-slate-900">
          Report Card — {exam.name}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <article className="print-paper mx-auto w-full max-w-[210mm] rounded-xl bg-white p-3 text-slate-900 shadow-2xl print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        <div className="border-[3px] border-double border-slate-900 p-4 sm:p-6">
          <header className="flex items-center gap-3 border-b-2 border-slate-900 pb-3.5">
            {school.logo_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={school.logo_url}
                alt={school.name}
                className="h-14 w-14 shrink-0 rounded-lg object-contain ring-1 ring-slate-300"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-base font-bold text-white">
                {school.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="flex-1 text-center">
              <h2 className="text-lg font-extrabold uppercase tracking-wide text-slate-900">
                {school.name}
              </h2>
              {school.address && (
                <p className="text-[11px] text-slate-600">{school.address}</p>
              )}
              {school.phone && (
                <p className="text-[11px] font-medium text-slate-600">
                  Ph: {school.phone}
                </p>
              )}
            </div>
            <div className="flex shrink-0 flex-col items-center">
              <QrCodeBadge value={qrValue} size={52} />
              <span className="mt-0.5 font-mono text-[7px] uppercase text-slate-400">
                Verify
              </span>
            </div>
          </header>

          <div className="mt-3 rounded bg-slate-900 py-1.5 text-center text-white">
            <p className="text-xs font-bold uppercase tracking-widest">
              Progress Report Card · Session {card.sessionName}
            </p>
            <p className="text-[11px] text-slate-200">{exam.name}</p>
          </div>

          <div className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-2 rounded border border-slate-300 bg-slate-50 p-3 text-xs sm:grid-cols-3">
            <div>
              <span className="text-slate-500">Student:</span>{" "}
              <strong className="uppercase">{student.full_name}</strong>
            </div>
            <div>
              <span className="text-slate-500">Class:</span>{" "}
              <strong>{card.classLabel}</strong>
            </div>
            <div>
              <span className="text-slate-500">Roll No:</span>{" "}
              <strong className="font-mono">{student.roll_no || "—"}</strong>
            </div>
            <div>
              <span className="text-slate-500">Scholar No:</span>{" "}
              <strong className="font-mono">{student.scholar_no || "—"}</strong>
            </div>
            <div>
              <span className="text-slate-500">Adm No:</span>{" "}
              <strong className="font-mono">{student.admission_no}</strong>
            </div>
            <div>
              <span className="text-slate-500">DOB:</span>{" "}
              <strong>{student.dob ? formatShortDate(student.dob) : "—"}</strong>
            </div>
            <div>
              <span className="text-slate-500">Father:</span>{" "}
              <strong>{student.father_name}</strong>
            </div>
            <div>
              <span className="text-slate-500">Mother:</span>{" "}
              <strong>{student.mother_name || "—"}</strong>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[540px] border-collapse border border-slate-800 text-xs print:min-w-0">
              <thead>
                <tr className="bg-slate-100 text-slate-900">
                  <th className="border border-slate-700 px-2 py-1.5 text-left">Subject</th>
                  <th className="border border-slate-700 px-1.5 py-1.5 text-center">Max</th>
                  <th className="border border-slate-700 px-1.5 py-1.5 text-center">Th.</th>
                  <th className="border border-slate-700 px-1.5 py-1.5 text-center">Pr.</th>
                  <th className="border border-slate-700 px-1.5 py-1.5 text-center">Obt.</th>
                  <th className="border border-slate-700 px-1.5 py-1.5 text-center">Grade</th>
                  <th className="border border-slate-700 px-1.5 py-1.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {student.subjects.map((sub) => (
                  <tr key={sub.schedule_id}>
                    <td className="border border-slate-700 px-2 py-1.5 font-semibold">
                      {sub.subject_name}
                      {!sub.include_in_total || !sub.include_in_result ? "*" : ""}
                    </td>
                    <td className="border border-slate-700 px-1.5 py-1.5 text-center font-mono">
                      {sub.max_total}
                    </td>
                    <td className="border border-slate-700 px-1.5 py-1.5 text-center font-mono">
                      {!sub.entered ? "—" : sub.is_absent ? "AB" : sub.theory_marks ?? 0}
                    </td>
                    <td className="border border-slate-700 px-1.5 py-1.5 text-center font-mono">
                      {!sub.entered || sub.max_practical === 0
                        ? "—"
                        : sub.is_absent
                          ? "AB"
                          : sub.practical_marks ?? 0}
                    </td>
                    <td className="border border-slate-700 px-1.5 py-1.5 text-center font-mono font-bold">
                      {!sub.entered ? "—" : sub.is_absent ? "AB" : sub.total_marks}
                    </td>
                    <td className="border border-slate-700 px-1.5 py-1.5 text-center font-mono font-bold">
                      {sub.grade || "—"}
                    </td>
                    <td className="border border-slate-700 px-1.5 py-1.5 text-center font-semibold">
                      {!sub.entered ? "Pending" : sub.is_absent ? "AB" : sub.passed ? "Pass" : "Fail"}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-100 font-bold">
                  <td className="border border-slate-700 px-2 py-1.5 text-right uppercase">
                    Grand Total
                  </td>
                  <td className="border border-slate-700 px-1.5 py-1.5 text-center font-mono">
                    {student.totalMax}
                  </td>
                  <td colSpan={2} className="border border-slate-700 px-1.5 py-1.5 text-center">—</td>
                  <td className="border border-slate-700 px-1.5 py-1.5 text-center font-mono">
                    {student.totalObtained}
                  </td>
                  <td className="border border-slate-700 px-1.5 py-1.5 text-center font-mono">
                    {student.overallGrade}
                  </td>
                  <td className="border border-slate-700 px-1.5 py-1.5 text-center">
                    {student.resultStatus}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 text-center text-xs sm:grid-cols-4">
            <div className="rounded border border-slate-700 p-2">
              <p className="text-[9.5px] font-semibold uppercase text-slate-500">Percentage</p>
              <p className="font-mono text-base font-extrabold">{student.percentage.toFixed(2)}%</p>
            </div>
            <div className="rounded border border-slate-700 p-2">
              <p className="text-[9.5px] font-semibold uppercase text-slate-500">Grade</p>
              <p className="font-mono text-base font-extrabold">{student.overallGrade}</p>
            </div>
            <div className="rounded border border-slate-700 p-2">
              <p className="text-[9.5px] font-semibold uppercase text-slate-500">Class Rank</p>
              <p className="font-mono text-base font-extrabold">
                {student.rank !== null ? `#${student.rank}` : "—"}
              </p>
            </div>
            <div className="rounded border border-slate-700 p-2">
              <p className="text-[9.5px] font-semibold uppercase text-slate-500">Attendance</p>
              <p className="font-mono text-sm font-extrabold">
                {student.attendance.totalDays > 0
                  ? `${student.attendance.daysPresent}/${student.attendance.totalDays}`
                  : "—"}
              </p>
            </div>
          </div>

          <div className="mt-3 rounded border border-slate-300 p-2">
            <p className="mb-1 text-[9px] font-bold uppercase text-slate-600">
              Grading Scale
            </p>
            <div className="grid grid-cols-4 gap-1 text-[9.5px] sm:grid-cols-8">
              {scaleRanges.map((g) => (
                <div
                  key={g.grade}
                  className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-center"
                >
                  <p className="font-bold">{g.grade}</p>
                  <p className="text-[8px] text-slate-500">{g.range}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-10 grid grid-cols-3 items-end gap-4 text-center text-xs font-bold">
            <div className="border-t border-slate-700 pt-1">Class Teacher</div>
            <div className="border-t border-slate-700 pt-1">Parent Sign.</div>
            <div className="flex flex-col items-center">
              <div className="mb-1 flex items-end gap-1.5">
                {school.school_stamp_url && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={school.school_stamp_url}
                    alt="Stamp"
                    className="h-9 w-9 object-contain"
                  />
                )}
                {school.principal_signature_url && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={school.principal_signature_url}
                    alt="Principal"
                    className="h-8 max-w-[90px] object-contain"
                  />
                )}
              </div>
              <div className="w-full border-t border-slate-700 pt-1">Principal</div>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}

export function PortalHallTicketModal({
  htExam,
  data,
  onClose,
}: {
  htExam: PortalHallTicketExam;
  data: PortalAcademicsResponse;
  onClose: () => void;
}) {
  const { school, session, student } = data;
  const { exam, dateSheet, hallTicketConfig: cfg } = htExam;
  const accent = cfg.accentColor || "#0F172A";
  const qrPayload = `${school.school_code} | ADMIT | ${exam.name} | ${
    student.scholar_no || student.admission_no
  } | ${student.class_label}`;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 p-2 sm:p-5 overflow-y-auto backdrop-blur-sm print:static print:bg-white print:p-0 print:overflow-visible"
      role="dialog"
      aria-modal="true"
    >
      <style>{`@media print { @page { size: A4 portrait; margin: 10mm; } }`}</style>

      <div className="mx-auto mb-3 flex w-full max-w-[210mm] items-center justify-between gap-2 rounded-2xl bg-white px-4 py-2.5 shadow-lg print:hidden">
        <p className="truncate text-xs font-bold text-slate-900">
          Hall Ticket — {exam.name}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <article className="print-paper mx-auto w-full max-w-[190mm] rounded-xl bg-white p-4 text-slate-900 shadow-2xl print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        <div
          className="overflow-hidden rounded-lg border-2 p-5"
          style={{ borderColor: accent }}
        >
          {/* Header */}
          <header className="flex items-center gap-3 border-b-2 pb-3" style={{ borderColor: accent }}>
            {school.logo_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={school.logo_url}
                alt={school.name}
                className="h-14 w-14 shrink-0 rounded-lg object-contain ring-1 ring-slate-200"
              />
            ) : (
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg text-base font-bold text-white"
                style={{ backgroundColor: accent }}
              >
                {school.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="flex-1 text-center">
              <h2 className="text-lg font-extrabold uppercase tracking-wide text-slate-900">
                {school.name}
              </h2>
              {school.address && (
                <p className="text-[11px] text-slate-600">{school.address}</p>
              )}
              {school.phone && (
                <p className="text-[11px] font-medium text-slate-600">
                  Ph: {school.phone}
                </p>
              )}
            </div>
            {cfg.showQR && (
              <div className="flex shrink-0 flex-col items-center">
                <QrCodeBadge value={qrPayload} size={56} />
                <span className="mt-0.5 font-mono text-[7px] uppercase text-slate-400">
                  Verify
                </span>
              </div>
            )}
          </header>

          <div
            className="mt-3 rounded py-1.5 text-center text-white"
            style={{ backgroundColor: accent }}
          >
            <p className="text-xs font-extrabold uppercase tracking-widest">
              Examination Admit Card / Hall Ticket
            </p>
            <p className="text-[11px] opacity-90">
              {exam.name} {session ? `· ${session.name}` : ""}
            </p>
          </div>

          {/* Student Info + Photo */}
          <div className="mt-4 flex items-start justify-between gap-4 rounded-lg border border-slate-300 bg-slate-50 p-3.5 text-xs">
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <span className="text-slate-500">Student Name:</span>{" "}
                <strong className="uppercase">{student.full_name}</strong>
              </div>
              <div>
                <span className="text-slate-500">Class &amp; Section:</span>{" "}
                <strong>{student.class_label}</strong>
              </div>
              <div>
                <span className="text-slate-500">Father&apos;s Name:</span>{" "}
                <strong>{student.father_name}</strong>
              </div>
              <div>
                <span className="text-slate-500">Roll No:</span>{" "}
                <strong className="font-mono">{student.roll_no || "—"}</strong>
              </div>
              {cfg.showScholarNo && (
                <div>
                  <span className="text-slate-500">Scholar No:</span>{" "}
                  <strong className="font-mono">{student.scholar_no || "—"}</strong>
                </div>
              )}
              <div>
                <span className="text-slate-500">Admission No:</span>{" "}
                <strong className="font-mono">{student.admission_no}</strong>
              </div>
              <div>
                <span className="text-slate-500">Date of Birth:</span>{" "}
                <strong>{student.dob ? formatShortDate(student.dob) : "—"}</strong>
              </div>
            </div>

            {cfg.showPhoto && (
              <div className="flex h-24 w-20 shrink-0 items-center justify-center overflow-hidden rounded border-2 border-slate-300 bg-white">
                {student.photo_url ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={student.photo_url}
                    alt={student.full_name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="px-1 text-center text-[9px] font-semibold uppercase text-slate-400">
                    Affix Photo
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Date Sheet */}
          <div className="mt-4">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700">
              Examination Schedule
            </p>
            <table className="w-full border-collapse border border-slate-400 text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-900">
                  <th className="border border-slate-400 px-2.5 py-1.5 text-left">Date</th>
                  <th className="border border-slate-400 px-2.5 py-1.5 text-left">Subject</th>
                  <th className="border border-slate-400 px-2.5 py-1.5 text-left">Timing</th>
                  <th className="border border-slate-400 px-2.5 py-1.5 text-center">Room</th>
                </tr>
              </thead>
              <tbody>
                {dateSheet.map((row) => (
                  <tr key={row.id}>
                    <td className="border border-slate-400 px-2.5 py-1.5 font-mono">
                      {row.exam_date ? formatShortDate(row.exam_date) : "TBA"}
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1.5 font-semibold">
                      {row.subject_name}
                      {row.subject_code ? ` (${row.subject_code})` : ""}
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1.5 font-mono text-[11px]">
                      {row.start_time && row.end_time
                        ? `${formatTime12h(row.start_time)} – ${formatTime12h(row.end_time)}`
                        : "TBA"}
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1.5 text-center">
                      {row.room_no || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Instructions */}
          {cfg.instructions.length > 0 && (
            <div className="mt-4 rounded border border-slate-200 bg-slate-50 p-3 text-[10.5px]">
              <p className="mb-1 font-bold uppercase text-slate-700">
                Important Instructions
              </p>
              <ul className="list-inside list-disc space-y-0.5 text-slate-600">
                {cfg.instructions.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Signatures */}
          <div className="mt-10 grid grid-cols-3 items-end gap-4 text-center text-xs font-bold">
            <div className="border-t border-slate-600 pt-1">Student Sign.</div>
            <div className="border-t border-slate-600 pt-1">Exam Controller</div>
            <div className="flex flex-col items-center">
              <div className="mb-1 flex items-end gap-1.5">
                {school.school_stamp_url && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={school.school_stamp_url}
                    alt="Stamp"
                    className="h-9 w-9 object-contain"
                  />
                )}
                {school.principal_signature_url && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={school.principal_signature_url}
                    alt="Principal"
                    className="h-8 max-w-[90px] object-contain"
                  />
                )}
              </div>
              <div className="w-full border-t border-slate-600 pt-1">Principal</div>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
