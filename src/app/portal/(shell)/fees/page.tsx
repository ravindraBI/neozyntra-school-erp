"use client";

import { useState } from "react";
import useSWR from "swr";
import {
  AlertCircle,
  CheckCircle2,
  IndianRupee,
  Loader2,
  Printer,
  ReceiptText,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { usePortalContext } from "@/components/portal/PortalShell";
import { PortalFeeReceiptModal } from "@/components/portal/PortalPrintables";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatINR } from "@/lib/fees/calc";
import { formatPaymentMode } from "@/lib/fees/format";
import { toTitleCase } from "@/lib/format/text";
import type { PortalFeeReceipt, PortalFeesResponse } from "@/types/portal";

export default function PortalFeesPage() {
  const { mode } = usePortalContext();
  const isParent = mode === "parent";

  const { data, error, isLoading } = useSWR<PortalFeesResponse>(
    isParent ? "/api/portal/fees" : null
  );
  const [selectedReceipt, setSelectedReceipt] = useState<PortalFeeReceipt | null>(null);

  if (!isParent) {
    return (
      <div className="erp-card flex flex-col items-center rounded-3xl px-6 py-14 text-center">
        <ShieldAlert className="h-10 w-10 text-amber-500" />
        <h1 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">
          Parent Mode Only
        </h1>
        <p className="mt-1 max-w-xs text-xs text-slate-500">
          Fee statements and digital payment receipts are restricted to registered
          parent accounts.
        </p>
      </div>
    );
  }

  if (isLoading && !data) {
    return (
      <div className="erp-card flex items-center justify-center gap-2 rounded-3xl py-16 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-[#3B5BFD]" />
        Loading family fee ledger...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{error?.message || "Unable to load fee details."}</span>
      </div>
    );
  }

  const { family, siblings, receipts } = data;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
          Family Fees &amp; Receipts
        </h1>
        <p className="text-[11px] text-slate-500">
          {toTitleCase(family.father_name)} ({family.family_code})
          {data.session ? ` · Session ${data.session.name}` : ""}
        </p>
      </div>

      {/* Summary Hero Card */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#131D35] to-[#1E1B4B] p-5 text-white shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-indigo-200">
              Total Pending Balance
            </p>
            <p className="mt-1 font-mono text-3xl font-black tabular-nums">
              {formatINR(family.total_pending)}
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-[10px] font-extrabold uppercase ${
              family.status === "Cleared"
                ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40"
                : family.status === "Partial"
                  ? "bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/40"
                  : "bg-rose-500/25 text-rose-200 ring-1 ring-rose-400/40"
            }`}
          >
            {family.status}
          </span>
        </div>

        {/* Paid Progress Bar */}
        <div className="mt-4 space-y-1.5">
          <div className="flex justify-between text-[11px] text-slate-300">
            <span>Paid: {formatINR(family.total_paid)}</span>
            <span className="font-bold text-white">{family.paid_pct}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-500"
              style={{ width: `${family.paid_pct}%` }}
            />
          </div>
        </div>

        {/* Key Breakdown */}
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-white/[0.08] p-3 text-center text-[11px] ring-1 ring-inset ring-white/10">
          <div>
            <p className="font-mono font-bold text-amber-200">
              {formatINR(family.old_arrears_pending)}
            </p>
            <p className="text-[9px] text-slate-300">Old Arrears</p>
          </div>
          <div className="border-x border-white/10">
            <p className="font-mono font-bold text-white">
              {formatINR(family.current_dues_total)}
            </p>
            <p className="text-[9px] text-slate-300">Current Dues</p>
          </div>
          <div>
            <p className="font-mono font-bold text-emerald-200">
              {formatINR(family.concession_amount + family.auto_waiver_amount)}
            </p>
            <p className="text-[9px] text-slate-300">Waiver / Conc.</p>
          </div>
        </div>
      </section>

      {/* Sibling Dues Breakdown */}
      <section className="space-y-2.5">
        <h2 className="flex items-center gap-1.5 px-1 text-xs font-extrabold uppercase tracking-wide text-slate-500">
          <IndianRupee className="h-3.5 w-3.5 text-[#3B5BFD]" />
          Pending Dues by Child
        </h2>
        {siblings.map((sib) => (
          <div key={sib.student_id} className="erp-card rounded-3xl p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {toTitleCase(sib.full_name)}
                </p>
                <p className="text-[11px] text-slate-500">
                  {sib.class_label} · Adm: {sib.admission_no}
                </p>
              </div>
              <div className="text-right">
                {sib.is_third_child_waived ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <Sparkles className="h-3 w-3" /> Tuition Free
                  </span>
                ) : null}
                <p
                  className={`font-mono text-sm font-black ${
                    sib.pending_due > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {sib.pending_due > 0 ? formatINR(sib.pending_due) : "Cleared"}
                </p>
              </div>
            </div>

            {sib.pending_items.length > 0 ? (
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-slate-50/70 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-800/40">
                {sib.pending_items.map((it) => (
                  <div
                    key={it.due_id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                        {it.fee_head_name} · {it.billing_period}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        Due: {formatShortDate(it.due_date)}
                        {it.is_waived_by_policy ? " · Waived by school policy" : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono font-bold text-slate-900 dark:text-white">
                      {it.is_waived_by_policy ? "₹0" : formatINR(it.balance_amount)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                No pending dues for this session.
              </p>
            )}
          </div>
        ))}
      </section>

      {/* Paid Receipts */}
      <section className="space-y-2.5">
        <h2 className="flex items-center gap-1.5 px-1 text-xs font-extrabold uppercase tracking-wide text-slate-500">
          <ReceiptText className="h-3.5 w-3.5 text-emerald-600" />
          Paid Receipts ({receipts.length})
        </h2>

        {receipts.length === 0 ? (
          <div className="erp-card rounded-3xl py-10 text-center text-xs text-slate-500">
            No fee payment receipts recorded yet.
          </div>
        ) : (
          receipts.map((r) => (
            <div key={r.id} className="erp-card rounded-3xl p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-xs font-black text-slate-900 dark:text-white">
                    {r.receipt_no}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {formatShortDate(r.payment_date)} · {formatPaymentMode(r.payment_mode)}
                    {r.physical_slip_no ? ` · Slip ${r.physical_slip_no}` : ""}
                  </p>
                </div>
                <p className="font-mono text-base font-black text-emerald-700 dark:text-emerald-400">
                  {formatINR(r.total_amount)}
                </p>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <p className="text-[10px] font-mono text-slate-500">
                  Cash {formatINR(r.cash_amount)} · Online {formatINR(r.online_amount)}
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(r)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                >
                  <Printer className="h-3.5 w-3.5" />
                  View / Print Receipt
                </button>
              </div>
            </div>
          ))
        )}
      </section>

      {selectedReceipt && (
        <PortalFeeReceiptModal
          receipt={selectedReceipt}
          data={data}
          onClose={() => setSelectedReceipt(null)}
        />
      )}
    </div>
  );
}
