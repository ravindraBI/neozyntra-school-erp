"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  MessageCircle,
  Printer,
} from "lucide-react";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatINR } from "@/lib/fees/calc";
import {
  buildReceiptWhatsAppUrl,
  formatPaymentMode,
} from "@/lib/fees/format";
import { amountToIndianWords } from "@/lib/fees/words";
import type { ReceiptPrintResponse } from "@/types/fees";

type PrintLayout = "a4" | "thermal";

function ReceiptCopyCard({
  data,
  copyLabel,
  compact = false,
}: {
  data: ReceiptPrintResponse;
  copyLabel: string;
  compact?: boolean;
}) {
  const { school, session, student, transaction, items, remainingBalance } =
    data;
  const isCancelled = transaction.status === "cancelled";

  return (
    <div
      className={`relative overflow-hidden border border-slate-300 bg-white text-slate-900 ${
        compact ? "mx-auto w-[80mm] p-3 text-[11px]" : "p-6 text-xs"
      }`}
    >
      {/* Diagonal CANCELLED watermark */}
      {isCancelled && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center"
        >
          <span className="-rotate-24 rounded-lg border-4 border-red-600/70 px-6 py-2 text-4xl font-black tracking-[0.2em] text-red-600/35">
            CANCELLED
          </span>
        </div>
      )}

      {/* Copy Tag + School Header */}
      <div
        className={`relative z-0 border-b border-slate-300 pb-3 ${
          compact ? "text-center" : "flex items-start justify-between gap-4"
        }`}
      >
        <div
          className={
            compact ? "flex flex-col items-center gap-1" : "flex items-start gap-3"
          }
        >
          {school.logo_url && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={school.logo_url}
              alt={`${school.name} logo`}
              className={`rounded-lg border border-slate-200 object-cover ${
                compact ? "h-12 w-12" : "h-14 w-14"
              }`}
            />
          )}
          <div>
            <h2
              className={`font-bold tracking-tight text-slate-950 ${
                compact ? "text-sm" : "text-lg"
              }`}
            >
              {school.name}
            </h2>
            {school.address && (
              <p className="text-[11px] text-slate-600">{school.address}</p>
            )}
            {school.phone && (
              <p className="text-[11px] text-slate-600">Ph: {school.phone}</p>
            )}
          </div>
        </div>

        <div className={compact ? "mt-2" : "text-right"}>
          <span className="inline-flex rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
            {copyLabel}
          </span>
          <p className="mt-1.5 font-mono text-xs font-bold text-slate-900">
            Receipt: {transaction.receipt_no}
          </p>
          <p className="text-[11px] text-slate-600">
            Date: {formatShortDate(transaction.payment_date)}
          </p>
          {session && (
            <p className="text-[10px] text-slate-500">Session: {session.name}</p>
          )}
        </div>
      </div>

      {/* Student Metadata */}
      <div
        className={`relative z-0 mt-3 grid gap-2 border-b border-dashed border-slate-300 pb-3 ${
          compact ? "grid-cols-1" : "grid-cols-2 sm:grid-cols-3"
        }`}
      >
        <div>
          <span className="text-[10px] uppercase text-slate-500">Student</span>
          <p className="font-bold text-slate-950">{student.full_name}</p>
        </div>
        <div>
          <span className="text-[10px] uppercase text-slate-500">
            Admission No
          </span>
          <p className="font-mono font-semibold text-slate-900">
            {student.admission_no}
          </p>
        </div>
        <div>
          <span className="text-[10px] uppercase text-slate-500">
            Class / Roll No
          </span>
          <p className="font-semibold text-slate-900">
            {student.class_name
              ? `${student.class_name} - ${student.class_section}`
              : "—"}
            {student.roll_no ? ` (Roll ${student.roll_no})` : ""}
          </p>
        </div>
        <div>
          <span className="text-[10px] uppercase text-slate-500">
            Father&apos;s Name
          </span>
          <p className="font-medium text-slate-800">{student.father_name}</p>
        </div>
        <div>
          <span className="text-[10px] uppercase text-slate-500">Phone</span>
          <p className="font-mono text-slate-800">{student.phone}</p>
        </div>
        <div>
          <span className="text-[10px] uppercase text-slate-500">
            Payment Mode
          </span>
          <p className="font-semibold text-slate-900">
            {formatPaymentMode(transaction.payment_mode)}
            {transaction.reference_no ? ` (${transaction.reference_no})` : ""}
          </p>
        </div>
      </div>

      {/* Itemized Table */}
      <table className="relative z-0 mt-3 w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-slate-300 bg-slate-50 text-[10px] font-bold uppercase text-slate-600">
            <th className="px-2 py-1.5">#</th>
            <th className="px-2 py-1.5">Fee Head</th>
            <th className="px-2 py-1.5">Period</th>
            <th className="px-2 py-1.5 text-right">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {items.map((it, idx) => (
            <tr key={it.id}>
              <td className="px-2 py-1.5 font-mono text-slate-500">{idx + 1}</td>
              <td className="px-2 py-1.5 font-medium text-slate-900">
                {it.fee_head_name}
              </td>
              <td className="px-2 py-1.5 text-slate-600">{it.billing_period}</td>
              <td className="px-2 py-1.5 text-right font-mono font-semibold text-slate-900">
                {formatINR(it.allocated_amount)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-slate-800 bg-slate-50">
            <td colSpan={3} className="px-2 py-2 text-right font-bold uppercase">
              Total Paid
            </td>
            <td className="px-2 py-2 text-right font-mono text-sm font-black text-slate-950">
              {formatINR(transaction.total_amount)}
            </td>
          </tr>
        </tfoot>
      </table>

      {/* Amount in Words + Balance */}
      <div className="relative z-0 mt-3 space-y-1.5 text-[11px]">
        <p className="rounded bg-slate-50 px-2.5 py-1.5 text-slate-800">
          <span className="font-semibold">Amount in Words:</span>{" "}
          <span className="italic">
            {amountToIndianWords(transaction.total_amount)}
          </span>
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px]">
          <span className="text-slate-600">
            Remaining Session Balance:{" "}
            <strong className="font-mono text-slate-950">
              {formatINR(remainingBalance)}
            </strong>
          </span>
          {transaction.collector_name && (
            <span className="text-slate-500">
              Received by: {transaction.collector_name}
            </span>
          )}
        </div>

        {transaction.remarks && (
          <p className="px-1 text-[11px] text-slate-600">
            <strong>Remarks:</strong> {transaction.remarks}
          </p>
        )}

        {isCancelled && (
          <div className="mt-2 rounded border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-800">
            RECEIPT CANCELLED
            {transaction.cancelled_reason
              ? ` — Reason: ${transaction.cancelled_reason}`
              : ""}
          </div>
        )}
      </div>

      {/* Signatory */}
      <div
        className={`relative z-0 mt-7 flex items-end justify-between border-t border-dotted border-slate-300 pt-2 text-[10px] text-slate-500`}
      >
        <span>Computer generated receipt</span>
        <span className="font-semibold text-slate-800">
          Authorized Signatory
        </span>
      </div>
    </div>
  );
}

export function PrintableReceiptView({ receiptId }: { receiptId: string }) {
  const [data, setData] = useState<ReceiptPrintResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [layout, setLayout] = useState<PrintLayout>("a4");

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
        Loading printable receipt...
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

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Action Bar (hidden when printing) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs print:hidden">
        <div className="flex items-center gap-2">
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
              onClick={() => setLayout("a4")}
              className={`rounded-md px-3 py-1.5 transition ${
                layout === "a4"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              A4 Half-Page (Office + Parent)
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
              phone: data.student.phone,
              schoolName: data.school.name,
              studentName: data.student.full_name,
              admissionNo: data.student.admission_no,
              receiptNo: data.transaction.receipt_no,
              amount: data.transaction.total_amount,
              paymentDate: data.transaction.payment_date,
              paymentMode: data.transaction.payment_mode,
              receiptUrl,
            })}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <MessageCircle className="h-4 w-4" />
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

      {/* Printable Sheet */}
      {layout === "thermal" ? (
        <ReceiptCopyCard data={data} copyLabel="Parent Copy" compact />
      ) : (
        <div className="space-y-4">
          <ReceiptCopyCard data={data} copyLabel="Parent Copy" />
          <div className="border-t-2 border-dashed border-slate-400 text-center text-[10px] font-medium uppercase tracking-widest text-slate-400">
            <span className="bg-slate-50 px-3 print:bg-white">✂ Cut Here</span>
          </div>
          <ReceiptCopyCard data={data} copyLabel="Office Copy" />
        </div>
      )}
    </div>
  );
}
