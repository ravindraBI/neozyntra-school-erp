"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { AlertCircle, ArrowLeft, Loader2, Printer } from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatINR } from "@/lib/fees/calc";
import type { FamilyLedgerResponse } from "@/types/fees";

interface PrintableDefaultersViewProps {
  initialClassId: string;
  initialVillage: string;
  initialMinDue: string;
  initialSessionId: string;
}

export function PrintableDefaultersView({
  initialClassId,
  initialVillage,
  initialMinDue,
  initialSessionId,
}: PrintableDefaultersViewProps) {
  const { school, activeSessionId, activeSession } = useSchoolContext();
  const [orientation, setOrientation] = useState<"landscape" | "portrait">(
    "landscape"
  );
  const [classId, setClassId] = useState(initialClassId || "all");
  const [village, setVillage] = useState(initialVillage || "all");
  const [minDue, setMinDue] = useState(initialMinDue || "1");

  const effectiveSession = initialSessionId || activeSessionId || "";

  const apiUrl = useMemo(() => {
    const p = new URLSearchParams();
    if (effectiveSession) p.set("sessionId", effectiveSession);
    if (classId && classId !== "all") p.set("classId", classId);
    if (village && village !== "all") p.set("village", village);
    const numMin = Number(minDue);
    if (Number.isFinite(numMin) && numMin > 0) p.set("minDue", String(numMin));
    return `/api/school/fees/family-ledger?${p.toString()}`;
  }, [effectiveSession, classId, village, minDue]);

  const { data, error, isLoading } = useSWR<FamilyLedgerResponse>(apiUrl);

  const tolerance = data?.feeConfig?.roundingTolerance ?? 0.5;
  const rows = useMemo(
    () =>
      (data?.families ?? []).filter(
        (f) => f.total_pending > tolerance && f.total_pending >= (Number(minDue) || 0)
      ),
    [data, tolerance, minDue]
  );

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        oldPending: acc.oldPending + r.old_arrears_pending,
        currentPending: acc.currentPending + r.current_pending_total,
        totalPending: acc.totalPending + r.total_pending,
      }),
      { oldPending: 0, currentPending: 0, totalPending: 0 }
    );
  }, [rows]);

  const printDate = useMemo(
    () =>
      new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(new Date()),
    []
  );

  const selectedClassName =
    classId !== "all"
      ? data?.classes.find((c) => c.id === classId)
      : undefined;

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <style jsx global>{`
        @media print {
          @page {
            size: A4 ${orientation};
            margin: 8mm;
          }
          body {
            background: #fff !important;
          }
        }
      `}</style>

      {/* Toolbar (hidden when printing) */}
      <div
        data-app-chrome="true"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs print:hidden"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/fees"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Fees
          </Link>

          <select
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
          >
            <option value="all">All Classes</option>
            {(data?.classes ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} - {c.section}
              </option>
            ))}
          </select>

          <select
            value={village}
            onChange={(e) => setVillage(e.target.value)}
            className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
          >
            <option value="all">All Villages</option>
            {(data?.villages ?? []).map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>

          <input
            type="number"
            min={0}
            value={minDue}
            onChange={(e) => setMinDue(e.target.value)}
            placeholder="Min Due ₹"
            aria-label="Minimum Pending Due"
            className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
          />

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setOrientation("landscape")}
              className={`rounded px-2.5 py-1 ${
                orientation === "landscape"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              A4 Landscape
            </button>
            <button
              type="button"
              onClick={() => setOrientation("portrait")}
              className={`rounded px-2.5 py-1 ${
                orientation === "portrait"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              A4 Portrait
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          disabled={rows.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          <Printer className="h-4 w-4" />
          Print Defaulter Call Sheet PDF
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Preparing Defaulter Call Sheet...
        </div>
      ) : error ? (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error.message || "Failed to load defaulter sheet."}</span>
        </div>
      ) : (
        <div
          className="print-paper rounded-xl border border-slate-300 bg-white p-5 text-slate-900 shadow-lg print:border-0 print:p-0 print:shadow-none"
          style={{
            backgroundColor: "#ffffff",
            color: "#0f172a",
            colorScheme: "light",
            WebkitPrintColorAdjust: "exact",
            printColorAdjust: "exact",
          }}
        >
          {/* Official Print Header */}
          <div className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
            <div className="flex items-center gap-3">
              {school.logo_url && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={school.logo_url}
                  alt={school.name}
                  className="h-12 w-12 rounded-md border border-slate-200 object-contain"
                />
              )}
              <div>
                <h1 className="text-lg font-black uppercase tracking-tight text-slate-950">
                  {school.name}
                </h1>
                <p className="text-xs font-bold uppercase tracking-wide text-rose-700">
                  Fee Defaulter Office Call Sheet
                </p>
                {school.address && (
                  <p className="text-[10px] text-slate-600">{school.address}</p>
                )}
              </div>
            </div>

            <div className="text-right text-[11px] leading-relaxed">
              <p>
                <strong>Session:</strong>{" "}
                {data?.activeSessionName || activeSession?.name || "—"}
              </p>
              <p>
                <strong>Printed:</strong> {printDate}
              </p>
              <p>
                <strong>Filters:</strong>{" "}
                {selectedClassName
                  ? `${selectedClassName.name}-${selectedClassName.section}`
                  : "All Classes"}{" "}
                · {village !== "all" ? village : "All Villages"} · Min{" "}
                {formatINR(Number(minDue) || 0)}
              </p>
              <p className="font-bold text-slate-950">
                {rows.length} Families · Total Pending:{" "}
                <span className="font-mono text-rose-700">
                  {formatINR(totals.totalPending)}
                </span>
              </p>
            </div>
          </div>

          {/* Office Calling Table */}
          <table className="mt-3 w-full border-collapse border border-slate-400 text-left text-[10px]">
            <thead>
              <tr className="bg-slate-100 text-[9.5px] font-bold uppercase text-slate-800">
                <th className="w-9 border border-slate-400 px-1.5 py-2 text-center">
                  S.No
                </th>
                <th className="border border-slate-400 px-2 py-2">
                  Family / Father Name
                </th>
                <th className="border border-slate-400 px-2 py-2">
                  Students (Class)
                </th>
                <th className="w-24 border border-slate-400 px-2 py-2">
                  Village
                </th>
                <th className="w-28 border border-slate-400 px-2 py-2">
                  Phone / WhatsApp
                </th>
                <th className="w-20 border border-slate-400 px-2 py-2 text-right">
                  Old Arrears
                </th>
                <th className="w-20 border border-slate-400 px-2 py-2 text-right">
                  Current Due
                </th>
                <th className="w-24 border border-slate-400 px-2 py-2 text-right">
                  Total Pending
                </th>
                <th className="w-48 border border-slate-400 px-2 py-2">
                  Call Remarks / Promise Date
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="border border-slate-400 py-8 text-center text-xs text-slate-500"
                  >
                    No defaulters found matching the selected filters.
                  </td>
                </tr>
              ) : (
                rows.map((fam, idx) => (
                  <tr
                    key={fam.family_id}
                    className="break-inside-avoid even:bg-slate-50/40"
                  >
                    <td className="border border-slate-400 px-1.5 py-2.5 text-center font-mono">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-400 px-2 py-2">
                      <p className="font-bold text-slate-950">{fam.father_name}</p>
                      <p className="font-mono text-[9px] text-slate-500">
                        {fam.family_code}
                      </p>
                    </td>
                    <td className="border border-slate-400 px-2 py-2">
                      {fam.siblings.length > 0
                        ? fam.siblings
                            .map((s) => `${s.full_name} (${s.class_label})`)
                            .join(", ")
                        : "—"}
                    </td>
                    <td className="border border-slate-400 px-2 py-2">
                      {fam.village || "—"}
                    </td>
                    <td className="border border-slate-400 px-2 py-2 font-mono">
                      <p>{fam.primary_phone}</p>
                      {fam.whatsapp_number &&
                        fam.whatsapp_number !== fam.primary_phone && (
                          <p className="text-[9px] text-slate-600">
                            WA: {fam.whatsapp_number}
                          </p>
                        )}
                    </td>
                    <td className="border border-slate-400 px-2 py-2 text-right font-mono">
                      {fam.old_arrears_pending > 0
                        ? formatINR(fam.old_arrears_pending)
                        : "—"}
                    </td>
                    <td className="border border-slate-400 px-2 py-2 text-right font-mono">
                      {fam.current_pending_total > 0
                        ? formatINR(fam.current_pending_total)
                        : "—"}
                    </td>
                    <td className="border border-slate-400 px-2 py-2 text-right font-mono font-black text-rose-800">
                      {formatINR(fam.total_pending)}
                    </td>
                    {/* Blank handwriting box for office staff */}
                    <td className="border border-slate-400 px-2 py-3 align-bottom">
                      <div className="h-5 border-b border-dotted border-slate-300" />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="bg-slate-100 font-bold">
                  <td
                    colSpan={5}
                    className="border border-slate-400 px-2 py-2 text-right uppercase"
                  >
                    Grand Total ({rows.length} Families)
                  </td>
                  <td className="border border-slate-400 px-2 py-2 text-right font-mono">
                    {formatINR(totals.oldPending)}
                  </td>
                  <td className="border border-slate-400 px-2 py-2 text-right font-mono">
                    {formatINR(totals.currentPending)}
                  </td>
                  <td className="border border-slate-400 px-2 py-2 text-right font-mono text-rose-900">
                    {formatINR(totals.totalPending)}
                  </td>
                  <td className="border border-slate-400 px-2 py-2" />
                </tr>
              </tfoot>
            )}
          </table>

          {/* Signature Footer */}
          <div className="mt-8 flex items-end justify-between text-[10px] text-slate-600">
            <div>
              <p className="border-t border-slate-400 pt-1 px-4">
                Prepared By (Accountant / Clerk)
              </p>
            </div>
            <div>
              <p className="border-t border-slate-400 pt-1 px-4">
                Verified By (Principal)
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
