"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  Printer,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { QrCodeBadge } from "@/components/id-cards/QrCodeBadge";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatINR, roundCurrency } from "@/lib/fees/calc";
import {
  buildReceiptWhatsAppUrl,
  formatPaymentMode,
} from "@/lib/fees/format";
import { amountToIndianWords } from "@/lib/fees/words";
import type { ReceiptPrintResponse } from "@/types/fees";

type PrintLayout = "dual" | "single" | "thermal";

function ReceiptCopyCard({
  data,
  copyLabel,
  compact = false,
}: {
  data: ReceiptPrintResponse;
  copyLabel: string;
  compact?: boolean;
}) {
  const {
    school,
    session,
    student,
    family,
    transaction,
    items,
    refunds,
    remainingBalance,
    oldArrearsRemaining,
    currentDuesRemaining,
  } = data;

  const isCancelled = transaction.status === "cancelled";
  const isRefunded = transaction.status === "refunded";
  const isPartialRefund = transaction.status === "partially_refunded";

  const oldArrearsPaid = Number(transaction.old_arrears_paid ?? 0);
  const lateFee = Number(transaction.late_fee ?? 0);
  const gstAmount = Number(transaction.gst_amount ?? 0);
  const cashAmt = Number(transaction.cash_amount ?? 0);
  const onlineAmt = Number(transaction.online_amount ?? 0);
  const refundedAmt = Number(transaction.refunded_amount ?? 0);
  const netRetained = Math.max(
    0,
    roundCurrency(transaction.total_amount - refundedAmt)
  );

  // Format: SchoolCode | ReceiptNo | SlipNo | TotalPaid | Date
  const qrPayload = `${school.school_code} | ${transaction.receipt_no} | ${
    transaction.physical_slip_no || "NA"
  } | ${transaction.total_amount} | ${transaction.payment_date}`;

  const hasMultipleSiblings = (family?.siblings?.length ?? 0) > 1;

  return (
    <div
      className={`print-paper relative overflow-hidden border border-slate-300 bg-white text-slate-900 break-inside-avoid ${
        compact ? "mx-auto w-[80mm] p-3 text-[10px]" : "p-5 text-[11px]"
      }`}
      style={{
        backgroundColor: "#ffffff",
        color: "#0f172a",
        colorScheme: "light",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact",
      }}
    >
      {/* Status Watermarks */}
      {(isCancelled || isRefunded) && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
        >
          <span className="-rotate-20 rounded-lg border-4 border-red-600/70 px-6 py-2 text-3xl font-black tracking-[0.2em] text-red-600/30">
            {isCancelled ? "CANCELLED" : "REFUNDED"}
          </span>
        </div>
      )}

      {/* School Header + Copy Label + Receipt Meta */}
      <div
        className={`relative z-0 border-b-2 border-slate-900 pb-2.5 ${
          compact ? "text-center" : "flex items-start justify-between gap-3"
        }`}
      >
        <div
          className={
            compact ? "flex flex-col items-center gap-1" : "flex items-start gap-2.5"
          }
        >
          {school.logo_url && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={school.logo_url}
              alt={`${school.name} logo`}
              className={`rounded-md border border-slate-200 object-contain bg-white ${
                compact ? "h-11 w-11" : "h-12 w-12"
              }`}
            />
          )}
          <div>
            <h2
              className={`font-black tracking-tight text-slate-950 uppercase ${
                compact ? "text-xs" : "text-base leading-tight"
              }`}
            >
              {school.name}
            </h2>
            {school.tagline && !compact && (
              <p className="text-[10px] font-medium italic text-slate-600">
                {school.tagline}
              </p>
            )}
            {school.address && (
              <p className="text-[10px] text-slate-600">{school.address}</p>
            )}
            {school.phone && (
              <p className="text-[10px] text-slate-600">Ph: {school.phone}</p>
            )}
          </div>
        </div>

        <div className={compact ? "mt-1.5" : "shrink-0 text-right"}>
          <span className="inline-flex rounded bg-slate-900 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
            {copyLabel}
          </span>
          <p className="mt-1 font-mono text-[11px] font-black text-slate-950">
            Receipt: {transaction.receipt_no}
          </p>
          {transaction.physical_slip_no && (
            <p className="font-mono text-[10px] font-bold text-indigo-800">
              Slip No: {transaction.physical_slip_no}
            </p>
          )}
          <p className="text-[10px] text-slate-700">
            Date: <strong>{formatShortDate(transaction.payment_date)}</strong>
          </p>
          {session && (
            <p className="text-[9px] text-slate-500">Session: {session.name}</p>
          )}
        </div>
      </div>

      {/* Family & Siblings (or Single Student) Box */}
      <div className="relative z-0 mt-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
        <div
          className={`grid gap-x-3 gap-y-1.5 ${
            compact ? "grid-cols-1" : "grid-cols-3"
          }`}
        >
          <div>
            <span className="block text-[9px] font-semibold uppercase text-slate-500">
              {family ? "Family / Father Name" : "Student & Father"}
            </span>
            <p className="font-bold text-slate-950">
              {family ? family.father_name : student.full_name}
              {family ? ` (${family.family_code})` : ""}
            </p>
          </div>
          <div>
            <span className="block text-[9px] font-semibold uppercase text-slate-500">
              Contact / Village
            </span>
            <p className="font-mono text-slate-800">
              {family?.whatsapp_number || family?.primary_phone || student.phone}
              {family?.village ? ` · ${family.village}` : ""}
            </p>
          </div>
          <div>
            <span className="block text-[9px] font-semibold uppercase text-slate-500">
              Installment / Ref
            </span>
            <p className="font-semibold text-slate-900">
              {transaction.installment_label || "Fee Payment"}
              {transaction.reference_no ? ` · ${transaction.reference_no}` : ""}
            </p>
          </div>
        </div>

        {/* Linked Siblings List */}
        {family && family.siblings.length > 0 ? (
          <div className="mt-2 border-t border-slate-200 pt-1.5">
            <span className="mr-1.5 text-[9px] font-bold uppercase text-slate-500">
              Student(s):
            </span>
            <span className="inline-flex flex-wrap gap-1.5">
              {family.siblings.map((s) => (
                <span
                  key={s.student_id}
                  className="inline-flex rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-800"
                >
                  {s.full_name} ({s.class_label}
                  {s.scholar_no
                    ? ` · Sch: ${s.scholar_no}`
                    : ` · ${s.admission_no}`}
                  )
                </span>
              ))}
            </span>
          </div>
        ) : (
          <div className="mt-1.5 flex flex-wrap gap-x-4 border-t border-slate-200 pt-1 text-[10px] text-slate-700">
            <span>
              <strong>Class:</strong>{" "}
              {student.class_name
                ? `${student.class_name} - ${student.class_section}`
                : "—"}
            </span>
            <span>
              <strong>Adm No:</strong> {student.admission_no}
            </span>
            {student.scholar_no && (
              <span>
                <strong>Scholar No:</strong> {student.scholar_no}
              </span>
            )}
          </div>
        )}
      </div>

      {/* FIFO Breakdown Table */}
      <table className="relative z-0 mt-2.5 w-full border-collapse text-left text-[10.5px]">
        <thead>
          <tr className="border-y border-slate-400 bg-slate-100 text-[9px] font-bold uppercase text-slate-700">
            <th className="px-2 py-1 w-7">#</th>
            <th className="px-2 py-1">Particulars / FIFO Allocation</th>
            <th className="px-2 py-1">Period</th>
            <th className="px-2 py-1 text-right">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {(() => {
            let rowNo = 0;
            const rows = [];

            if (oldArrearsPaid > 0) {
              rowNo += 1;
              rows.push(
                <tr key="old-arrears" className="bg-amber-50/50">
                  <td className="px-2 py-1 font-mono text-slate-500">{rowNo}</td>
                  <td className="px-2 py-1 font-bold text-amber-950">
                    Old Session Arrears Cleared (FIFO Priority)
                  </td>
                  <td className="px-2 py-1 text-amber-800">Prev. Dues</td>
                  <td className="px-2 py-1 text-right font-mono font-bold text-amber-950">
                    {formatINR(oldArrearsPaid)}
                  </td>
                </tr>
              );
            }

            for (const it of items) {
              rowNo += 1;
              rows.push(
                <tr key={it.id}>
                  <td className="px-2 py-1 font-mono text-slate-500">{rowNo}</td>
                  <td className="px-2 py-1">
                    <span className="font-semibold text-slate-900">
                      {it.fee_head_name}
                    </span>
                    {(hasMultipleSiblings || it.student_name) && (
                      <span className="ml-1 text-[9.5px] text-slate-500">
                        — {it.student_name}
                        {it.class_label ? ` (${it.class_label})` : ""}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-1 text-slate-600">{it.billing_period}</td>
                  <td className="px-2 py-1 text-right font-mono font-semibold text-slate-900">
                    {formatINR(it.allocated_amount)}
                  </td>
                </tr>
              );
            }

            if (lateFee > 0) {
              rowNo += 1;
              rows.push(
                <tr key="late-fee">
                  <td className="px-2 py-1 font-mono text-slate-500">{rowNo}</td>
                  <td className="px-2 py-1 font-medium text-slate-800">
                    Late Fee Fine
                  </td>
                  <td className="px-2 py-1 text-slate-500">—</td>
                  <td className="px-2 py-1 text-right font-mono text-slate-900">
                    {formatINR(lateFee)}
                  </td>
                </tr>
              );
            }

            if (gstAmount > 0) {
              rowNo += 1;
              rows.push(
                <tr key="gst">
                  <td className="px-2 py-1 font-mono text-slate-500">{rowNo}</td>
                  <td className="px-2 py-1 font-medium text-slate-800">GST</td>
                  <td className="px-2 py-1 text-slate-500">—</td>
                  <td className="px-2 py-1 text-right font-mono text-slate-900">
                    {formatINR(gstAmount)}
                  </td>
                </tr>
              );
            }

            if (rows.length === 0) {
              rows.push(
                <tr key="empty">
                  <td className="px-2 py-1 font-mono text-slate-500">1</td>
                  <td className="px-2 py-1 font-medium text-slate-800">
                    Fee Deposit (Advance / Unallocated)
                  </td>
                  <td className="px-2 py-1 text-slate-500">—</td>
                  <td className="px-2 py-1 text-right font-mono text-slate-900">
                    {formatINR(transaction.total_amount)}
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
            <td className="px-2 py-1.5 text-right font-mono text-xs font-black text-slate-950">
              {formatINR(transaction.total_amount)}
            </td>
          </tr>
          {refundedAmt > 0 && (
            <tr className="bg-rose-50 text-rose-800">
              <td colSpan={3} className="px-2 py-1 text-right font-bold uppercase text-[9.5px]">
                Less: Refunded (Net Retained: {formatINR(netRetained)})
              </td>
              <td className="px-2 py-1 text-right font-mono text-[11px] font-bold">
                -{formatINR(refundedAmt)}
              </td>
            </tr>
          )}
        </tfoot>
      </table>

      {/* Payment Split Box + QR Code + Signatures */}
      <div
        className={`relative z-0 mt-2.5 flex gap-3 ${
          compact ? "flex-col items-center text-center" : "items-start justify-between"
        }`}
      >
        <div className="flex-1 space-y-1.5 w-full">
          {/* Payment Split Box */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[10px]">
            <span className="font-bold uppercase text-slate-700">
              Mode: {formatPaymentMode(transaction.payment_mode)}
            </span>
            <span className="text-slate-300">|</span>
            <span>
              Cash: <strong className="font-mono">{formatINR(cashAmt)}</strong>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              Online/UPI:{" "}
              <strong className="font-mono">{formatINR(onlineAmt)}</strong>
            </span>
            {transaction.reference_no && (
              <>
                <span className="text-slate-300">|</span>
                <span className="font-mono text-slate-700">
                  Ref: {transaction.reference_no}
                </span>
              </>
            )}
          </div>

          <p className="text-[10px] text-slate-800">
            <strong>Amount in Words:</strong>{" "}
            <span className="italic">
              {amountToIndianWords(transaction.total_amount)}
            </span>
          </p>

          <div className="flex flex-wrap items-center gap-x-3 text-[10px] text-slate-700">
            <span>
              Balance Remaining:{" "}
              <strong className="font-mono text-slate-950">
                {formatINR(remainingBalance)}
              </strong>
            </span>
            {family &&
              ((oldArrearsRemaining ?? 0) > 0 || (currentDuesRemaining ?? 0) > 0) && (
                <span className="text-[9.5px] text-slate-500">
                  (Old: {formatINR(oldArrearsRemaining ?? 0)} · Current:{" "}
                  {formatINR(currentDuesRemaining ?? 0)})
                </span>
              )}
          </div>

          {transaction.remarks && (
            <p className="text-[9.5px] text-slate-600">
              <strong>Remarks:</strong> {transaction.remarks}
            </p>
          )}

          {isCancelled && (
            <p className="rounded border border-red-300 bg-red-50 px-2 py-1 text-[10px] font-bold text-red-800">
              RECEIPT CANCELLED
              {transaction.cancelled_reason
                ? ` — ${transaction.cancelled_reason}`
                : ""}
            </p>
          )}
          {isPartialRefund && refunds && refunds.length > 0 && (
            <p className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[9.5px] font-semibold text-amber-900">
              Partial Refund Issued: {formatINR(refundedAmt)} (
              {refunds.map((r) => r.reason).join("; ")})
            </p>
          )}
        </div>

        {/* Verification QR Code */}
        <div className="shrink-0 flex flex-col items-center gap-0.5 rounded-md border border-slate-200 bg-white p-1.5">
          <QrCodeBadge value={qrPayload} size={compact ? 58 : 64} />
          <span className="text-[8px] font-bold uppercase tracking-wide text-slate-500">
            Scan to Verify
          </span>
        </div>
      </div>

      {/* Cashier / Principal Signatures + Stamp */}
      <div className="relative z-0 mt-5 flex items-end justify-between border-t border-dotted border-slate-300 pt-2 text-[9.5px] text-slate-600">
        <div>
          <span className="block font-semibold text-slate-800">
            Cashier: {transaction.collector_name || "Office Staff"}
          </span>
          <span className="text-[8.5px] text-slate-400">
            Digitally verified receipt
          </span>
        </div>

        <div className="flex items-end gap-3">
          {school.school_stamp_url && !compact && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={school.school_stamp_url}
              alt="School stamp"
              className="h-10 w-10 object-contain opacity-85"
            />
          )}
          <div className="text-right">
            {school.principal_signature_url && !compact && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={school.principal_signature_url}
                alt="Principal signature"
                className="ml-auto mb-0.5 h-7 max-w-[96px] object-contain"
              />
            )}
            <span className="font-bold text-slate-900">
              Cashier / Principal Sign.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PrintableReceiptView({ receiptId }: { receiptId: string }) {
  const [data, setData] = useState<ReceiptPrintResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [layout, setLayout] = useState<PrintLayout>("dual");

  const loadReceipt = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/school/fees/receipts/${receiptId}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as Partial<
        ReceiptPrintResponse & { error?: string }
      >;
      if (!res.ok || !json.transaction) {
        setError(json.error || `Failed to load receipt (HTTP ${res.status}).`);
        return;
      }
      setData(json as ReceiptPrintResponse);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error loading receipt."
      );
    } finally {
      setIsLoading(false);
    }
  }, [receiptId]);

  useEffect(() => {
    void loadReceipt();
  }, [loadReceipt]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading QR-verified fee slip...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div>
            <h1 className="font-semibold">Unable to display receipt</h1>
            <p className="mt-1 text-sm">{error ?? "Receipt not found."}</p>
            <Link
              href="/dashboard/fees?tab=receipts"
              className="mt-3 inline-flex items-center gap-1 text-sm font-semibold underline"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Fees
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const receiptUrl =
    typeof window !== "undefined" ? window.location.href : undefined;
  const waPhone =
    data.family?.whatsapp_number ||
    data.family?.primary_phone ||
    data.student.phone;
  const waName = data.family
    ? `${data.family.father_name} (${data.family.family_code})`
    : data.student.full_name;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <style jsx global>{`
        @media print {
          @page {
            size: ${layout === "thermal"
              ? "80mm auto"
              : layout === "single"
                ? "A5 landscape"
                : "A4 portrait"};
            margin: ${layout === "thermal" ? "2mm" : "8mm"};
          }
        }
      `}</style>

      {/* Action Bar */}
      <div
        data-app-chrome="true"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs print:hidden"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/fees?tab=receipts"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Fees</span>
          </Link>

          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLayout("dual")}
              className={`rounded-md px-3 py-1.5 transition ${
                layout === "dual"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              A4 Dual Copy (School + Parent)
            </button>
            <button
              type="button"
              onClick={() => setLayout("single")}
              className={`rounded-md px-3 py-1.5 transition ${
                layout === "single"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              A5 Single (Parent)
            </button>
            <button
              type="button"
              onClick={() => setLayout("thermal")}
              className={`rounded-md px-3 py-1.5 transition ${
                layout === "thermal"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Thermal 80mm
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={buildReceiptWhatsAppUrl({
              phone: waPhone,
              schoolName: data.school.name,
              studentName: waName,
              admissionNo: data.family ? undefined : data.student.admission_no,
              receiptNo: data.transaction.receipt_no,
              physicalSlipNo: data.transaction.physical_slip_no,
              amount: data.transaction.total_amount,
              cashAmount: data.transaction.cash_amount,
              onlineAmount: data.transaction.online_amount,
              oldArrearsPaid: data.transaction.old_arrears_paid,
              currentFeePaid: data.transaction.current_fee_paid,
              lateFee: data.transaction.late_fee,
              gstAmount: data.transaction.gst_amount,
              paymentDate: data.transaction.payment_date,
              paymentMode: data.transaction.payment_mode,
              remainingBalance: data.remainingBalance,
              receiptUrl,
            })}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#15803D]"
          >
            <WhatsAppIcon className="h-4 w-4" />
            <span>Share on WhatsApp</span>
          </a>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            <span>Print / Save as PDF</span>
          </button>
        </div>
      </div>

      {/* Printable Sheets */}
      {layout === "thermal" ? (
        <ReceiptCopyCard data={data} copyLabel="Parent Copy" compact />
      ) : layout === "single" ? (
        <div className="mx-auto max-w-2xl">
          <ReceiptCopyCard data={data} copyLabel="Parent Copy" />
        </div>
      ) : (
        <div className="space-y-3">
          <ReceiptCopyCard data={data} copyLabel="Parent Copy" />
          <div className="border-t-2 border-dashed border-slate-400 text-center text-[9px] font-semibold uppercase tracking-widest text-slate-400">
            <span className="bg-slate-50 px-3 print:bg-white">✂ Cut Here</span>
          </div>
          <ReceiptCopyCard data={data} copyLabel="School Copy" />
        </div>
      )}
    </div>
  );
}
