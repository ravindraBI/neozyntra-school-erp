"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Loader2, Printer } from "lucide-react";
import type { IdCardConfig, IdCardPerson } from "@/types/sprint4b";
import { IdCardRenderer } from "./IdCardRenderer";

interface PrintableIdCardsViewProps {
  type: "student" | "teacher";
  ids: string;
}

export function PrintableIdCardsView({
  type,
  ids,
}: PrintableIdCardsViewProps) {
  const [config, setConfig] = useState<IdCardConfig | null>(null);
  const [schoolCode, setSchoolCode] = useState("");
  const [people, setPeople] = useState<IdCardPerson[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ type });
        if (ids) qs.set("ids", ids);
        const [cfgRes, pplRes] = await Promise.all([
          fetch("/api/school/id-cards/config", { cache: "no-store" }),
          fetch(`/api/school/id-cards/people?${qs.toString()}`, {
            cache: "no-store",
          }),
        ]);
        if (!cfgRes.ok || !pplRes.ok) {
          if (!cancelled) setError("Failed to load ID cards for printing.");
          return;
        }
        const cfgJson = (await cfgRes.json()) as {
          config: IdCardConfig;
          schoolCode: string;
        };
        const pplJson = (await pplRes.json()) as { people: IdCardPerson[] };
        if (!cancelled) {
          setConfig(cfgJson.config);
          setSchoolCode(cfgJson.schoolCode);
          setPeople(pplJson.people ?? []);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [type, ids]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        Preparing ID card sheets...
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <AlertCircle className="mb-2 h-5 w-5 text-rose-600" />
        <p className="text-sm font-semibold">{error || "Unable to load."}</p>
        <Link
          href="/dashboard/id-cards"
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to ID Card Studio
        </Link>
      </div>
    );
  }

  const perPage = config.cardsPerPage || 8;
  const pages: IdCardPerson[][] = [];
  for (let i = 0; i < people.length; i += perPage) {
    pages.push(people.slice(i, i + perPage));
  }

  const layoutLabel =
    perPage === 6 ? "2×3 (6/A4)" : perPage === 10 ? "2×5 (10/A4)" : "2×4 (8/A4)";

  return (
    <div className="space-y-6">
      <div className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-xs print:hidden">
        <div>
          <p className="text-sm font-bold text-slate-900">
            {people.length} {type === "teacher" ? "Staff" : "Student"} ID Card
            {people.length === 1 ? "" : "s"}
          </p>
          <p className="text-xs text-slate-500">
            Layout: {layoutLabel} · {pages.length} A4 page
            {pages.length === 1 ? "" : "s"} (enable Background Graphics in print
            dialog)
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/dashboard/id-cards"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to ID Card Studio</span>
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>

      {pages.length === 0 ? (
        <div className="mx-auto max-w-[210mm] rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
          No records selected for printing.
        </div>
      ) : (
        <div className="space-y-8 print:space-y-0">
          {pages.map((sheet, idx) => {
            const isLast = idx === pages.length - 1;
            return (
              <section
                key={idx}
                className={`mx-auto grid w-full max-w-[210mm] grid-cols-2 gap-4 bg-white p-5 shadow-sm print:max-w-none print:gap-3 print:p-3 print:shadow-none ${
                  !isLast ? "break-after-page" : ""
                }`}
                style={{
                  pageBreakAfter: !isLast ? "always" : "auto",
                  WebkitPrintColorAdjust: "exact",
                  printColorAdjust: "exact",
                }}
              >
                {sheet.map((person) => (
                  <div
                    key={person.id}
                    className="rounded-xl border border-dashed border-slate-300 p-1.5 break-inside-avoid"
                  >
                    <IdCardRenderer
                      config={config}
                      person={person}
                      schoolCode={schoolCode}
                    />
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
