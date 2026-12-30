"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Printer,
  Save,
  Scissors,
  SlidersHorizontal,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { QrCodeBadge } from "@/components/id-cards/QrCodeBadge";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatTime12h } from "@/lib/timetable/helpers";
import type { SchoolSettingsRecord } from "@/types/school";
import {
  DEFAULT_HALL_TICKET_CONFIG,
  type HallTicketConfig,
  type HallTicketsResponse,
  type HallTicketStudentRow,
} from "@/types/exams";

interface PrintableHallTicketsViewProps {
  examId: string;
  classId: string;
  studentIdsParam?: string | null;
}

const ACCENT_PRESETS = [
  { label: "Navy", color: "#0F172A" },
  { label: "Indigo", color: "#4338CA" },
  { label: "Royal", color: "#1D4ED8" },
  { label: "Emerald", color: "#047857" },
  { label: "Maroon", color: "#881337" },
  { label: "Slate", color: "#334155" },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function PrintableHallTicketsView({
  examId,
  classId,
  studentIdsParam = null,
}: PrintableHallTicketsViewProps) {
  const { profile, updateSettings } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const [data, setData] = useState<HallTicketsResponse | null>(null);
  const [config, setConfig] = useState<HallTicketConfig>(
    DEFAULT_HALL_TICKET_CONFIG
  );
  const [instructionsText, setInstructionsText] = useState(
    DEFAULT_HALL_TICKET_CONFIG.instructions.join("\n")
  );
  const [showCustomizer, setShowCustomizer] = useState(true);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/school/exams/hall-tickets?examId=${encodeURIComponent(
            examId
          )}&classId=${encodeURIComponent(classId)}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => ({}))) as Partial<
          HallTicketsResponse & { error?: string }
        >;
        if (!res.ok || !json.students) {
          if (!cancelled) setError(json.error || "Failed to load hall tickets.");
          return;
        }
        if (!cancelled) {
          setData(json as HallTicketsResponse);
          const cfg = json.hallTicketConfig ?? DEFAULT_HALL_TICKET_CONFIG;
          setConfig(cfg);
          setInstructionsText(cfg.instructions.join("\n"));
        }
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

  const parsedInstructions = instructionsText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 8);

  async function handleSaveDefaults() {
    if (!isAdmin) return;
    setIsSavingConfig(true);
    setSaveMsg(null);
    setSaveErr(null);
    try {
      const payload: HallTicketConfig = {
        ...config,
        instructions:
          parsedInstructions.length > 0
            ? parsedInstructions
            : DEFAULT_HALL_TICKET_CONFIG.instructions,
      };
      const res = await fetch("/api/school/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hall_ticket_config: payload }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        settings?: SchoolSettingsRecord;
        error?: string;
      };
      if (!res.ok) {
        setSaveErr(json.error || "Failed to save hall ticket defaults.");
        return;
      }
      if (json.settings) updateSettings(json.settings);
      setSaveMsg("Hall ticket customization saved as school default.");
    } finally {
      setIsSavingConfig(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span>Generating printable hall tickets...</span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="text-sm font-semibold">Unable to Load Hall Tickets</p>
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

  const filterIds = studentIdsParam
    ? new Set(studentIdsParam.split(",").map((s) => s.trim()).filter(Boolean))
    : null;
  const students = filterIds
    ? data.students.filter((s) => filterIds.has(s.student_id))
    : data.students;

  const perPage = config.layout === "4up" ? 4 : 2;
  const pages: HallTicketStudentRow[][] = [];
  for (let i = 0; i < students.length; i += perPage) {
    pages.push(students.slice(i, i + perPage));
  }

  const effectiveInstructions =
    parsedInstructions.length > 0
      ? parsedInstructions
      : DEFAULT_HALL_TICKET_CONFIG.instructions;

  function renderCard(st: HallTicketStudentRow, compact: boolean) {
    const qrValue = `${data!.school.school_code} | ${data!.exam.name} | ${
      st.scholar_no || st.admission_no
    } | ${st.roll_no || "-"}`;

    return (
      <article
        key={st.student_id}
        className={`print-paper flex h-full flex-col justify-between overflow-hidden rounded-md border-2 bg-white text-slate-900 ${
          compact ? "p-2" : "p-4"
        }`}
        style={{
          borderColor: config.accentColor,
          backgroundColor: "#ffffff",
          color: "#0f172a",
          colorScheme: "light",
          WebkitPrintColorAdjust: "exact",
          printColorAdjust: "exact",
        }}
      >
        <div>
          {/* Accent Header */}
          <header
            className={`flex items-center gap-2 text-white ${
              compact ? "-mx-2 -mt-2 mb-1.5 px-2 py-1.5" : "-mx-4 -mt-4 mb-2.5 px-4 py-2.5"
            }`}
            style={{ backgroundColor: config.accentColor }}
          >
            {data!.school.logo_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={data!.school.logo_url}
                alt={data!.school.name}
                className={`${
                  compact ? "h-7 w-7" : "h-11 w-11"
                } shrink-0 rounded bg-white object-contain p-0.5`}
              />
            ) : (
              <div
                className={`${
                  compact ? "h-7 w-7 text-[9px]" : "h-11 w-11 text-xs"
                } flex shrink-0 items-center justify-center rounded bg-white/20 font-extrabold text-white`}
              >
                {data!.school.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1 text-center">
              <h1
                className={`truncate font-extrabold uppercase tracking-wide ${
                  compact ? "text-[10px] leading-tight" : "text-sm"
                }`}
              >
                {data!.school.name}
              </h1>
              {!compact && data!.school.address && (
                <p className="truncate text-[9.5px] text-white/80">
                  {data!.school.address}
                </p>
              )}
              <p
                className={`font-bold uppercase tracking-wider text-white/90 ${
                  compact ? "text-[7.5px]" : "text-[9.5px]"
                }`}
              >
                Admit Card · {data!.exam.name} ({data!.session.name})
              </p>
            </div>
          </header>

          {/* Student Details + Photo + QR */}
          <div className={`flex items-start ${compact ? "gap-1.5 mb-1.5" : "gap-3 mb-2.5"}`}>
            <div
              className={`grid min-w-0 flex-1 grid-cols-2 ${
                compact ? "gap-x-1.5 gap-y-0.5 text-[8.5px] leading-tight" : "gap-x-3 gap-y-1 text-xs"
              }`}
            >
              <div className="col-span-2 truncate">
                <span className="text-slate-500">Name:</span>{" "}
                <strong className="uppercase">{st.full_name}</strong>
              </div>
              <div>
                <span className="text-slate-500">Class:</span>{" "}
                <strong>
                  {data!.classItem.name}-{data!.classItem.section}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Roll:</span>{" "}
                <strong className="font-mono">{st.roll_no || "—"}</strong>
              </div>
              <div className="truncate">
                <span className="text-slate-500">Adm:</span>{" "}
                <strong className="font-mono">{st.admission_no}</strong>
              </div>
              {config.showScholarNo && (
                <div className="truncate">
                  <span className="text-slate-500">Sch:</span>{" "}
                  <strong className="font-mono">{st.scholar_no || "—"}</strong>
                </div>
              )}
              <div className="col-span-2 truncate">
                <span className="text-slate-500">Father:</span>{" "}
                <strong>{st.father_name}</strong>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {config.showPhoto && (
                <div
                  className={`${
                    compact ? "h-12 w-10" : "h-20 w-16"
                  } overflow-hidden rounded border border-slate-400 bg-slate-100`}
                >
                  {st.photo_url ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={st.photo_url}
                      alt={st.full_name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      className={`flex h-full w-full items-center justify-center font-extrabold text-slate-500 ${
                        compact ? "text-[10px]" : "text-sm"
                      }`}
                    >
                      {getInitials(st.full_name)}
                    </div>
                  )}
                </div>
              )}
              {config.showQR && (
                <div className="shrink-0">
                  <QrCodeBadge value={qrValue} size={compact ? 42 : 66} />
                </div>
              )}
            </div>
          </div>

          {/* Timetable Grid */}
          <table
            className={`w-full border-collapse border border-slate-600 ${
              compact ? "text-[7.5px] leading-tight" : "text-[10px]"
            }`}
          >
            <thead>
              <tr style={{ backgroundColor: `${config.accentColor}15` }}>
                <th className={`border border-slate-500 text-left ${compact ? "px-1 py-0.5" : "px-2 py-1"}`}>
                  Date
                </th>
                <th className={`border border-slate-500 text-left ${compact ? "px-1 py-0.5" : "px-2 py-1"}`}>
                  Time
                </th>
                <th className={`border border-slate-500 text-left ${compact ? "px-1 py-0.5" : "px-2 py-1"}`}>
                  Subject
                </th>
                <th className={`border border-slate-500 text-center ${compact ? "px-1 py-0.5" : "px-2 py-1"}`}>
                  Rm
                </th>
                <th className={`border border-slate-500 text-center ${compact ? "px-1 py-0.5" : "px-2 py-1"}`}>
                  Sign
                </th>
              </tr>
            </thead>
            <tbody>
              {data!.dateSheet.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="border border-slate-500 px-2 py-1.5 text-center text-slate-400"
                  >
                    Date sheet not scheduled yet
                  </td>
                </tr>
              ) : (
                data!.dateSheet.map((row) => (
                  <tr key={row.id}>
                    <td className={`whitespace-nowrap border border-slate-500 font-medium ${compact ? "px-1 py-0.5" : "px-2 py-1"}`}>
                      {row.exam_date ? formatShortDate(row.exam_date) : "TBD"}
                    </td>
                    <td className={`whitespace-nowrap border border-slate-500 font-mono ${compact ? "px-1 py-0.5" : "px-2 py-1"}`}>
                      {row.start_time
                        ? `${formatTime12h(row.start_time)}${
                            row.end_time && !compact
                              ? `–${formatTime12h(row.end_time)}`
                              : ""
                          }`
                        : "TBD"}
                    </td>
                    <td className={`border border-slate-500 font-semibold ${compact ? "px-1 py-0.5" : "px-2 py-1"}`}>
                      {row.subject_name}
                    </td>
                    <td className={`border border-slate-500 text-center font-mono ${compact ? "px-1 py-0.5" : "px-2 py-1"}`}>
                      {row.room_no || "—"}
                    </td>
                    <td className={`border border-slate-500 ${compact ? "w-8 px-1 py-0.5" : "w-16 px-2 py-1"}`} />
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Instructions + Principal Signature/Stamp */}
        <div
          className={`flex items-end justify-between gap-2 ${
            compact ? "mt-1.5 pt-1" : "mt-3 pt-2"
          }`}
        >
          <ol
            className={`list-inside list-decimal text-slate-600 ${
              compact ? "space-y-0 text-[6.8px] leading-tight" : "space-y-0.5 text-[9px]"
            }`}
          >
            {(compact
              ? effectiveInstructions.slice(0, 3)
              : effectiveInstructions
            ).map((line, i) => (
              <li key={i} className="line-clamp-1">
                {line}
              </li>
            ))}
          </ol>

          <div className="flex shrink-0 flex-col items-center">
            <div className="flex items-end gap-1">
              {data!.school.school_stamp_url && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={data!.school.school_stamp_url}
                  alt="School Stamp"
                  className={`${
                    compact ? "h-6 w-6" : "h-10 w-10"
                  } object-contain opacity-90`}
                />
              )}
              {data!.school.principal_signature_url && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={data!.school.principal_signature_url}
                  alt="Principal Signature"
                  className={`${
                    compact ? "h-5 max-w-[56px]" : "h-9 max-w-[90px]"
                  } object-contain`}
                />
              )}
            </div>
            <div
              className={`border-t border-slate-800 px-2 pt-0.5 text-center font-bold ${
                compact ? "text-[7px]" : "text-[9.5px]"
              }`}
            >
              Principal / Controller
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <div className="space-y-5">
      <style>{`@media print { @page { size: A4 portrait; margin: 6mm; } }`}</style>

      {/* Non-printable Action Bar + Customizer */}
      <div className="mx-auto max-w-[210mm] space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-xs">
          <div>
            <p className="text-sm font-bold text-slate-900">
              {students.length} Hall Ticket{students.length === 1 ? "" : "s"} (
              {pages.length} A4 Page{pages.length === 1 ? "" : "s"},{" "}
              {perPage} per sheet)
            </p>
            <p className="text-xs text-slate-500">
              {data.exam.name} · {data.classItem.name} - {data.classItem.section}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowCustomizer((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{showCustomizer ? "Hide Customizer" : "Customize"}</span>
            </button>
            <Link
              href="/dashboard/exams?tab=reports"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>

        {showCustomizer && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              {/* Layout Toggle */}
              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Page Layout
                </p>
                <div className="inline-flex w-full rounded-xl bg-slate-100 p-1">
                  {(
                    [
                      { id: "4up", label: "4 per page (2×2)" },
                      { id: "2up", label: "2 per page" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setConfig((c) => ({ ...c, layout: opt.id }))
                      }
                      className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-bold transition ${
                        config.layout === opt.id
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Accent Color */}
              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Header Accent Color
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {ACCENT_PRESETS.map((p) => (
                    <button
                      key={p.color}
                      type="button"
                      title={p.label}
                      onClick={() =>
                        setConfig((c) => ({ ...c, accentColor: p.color }))
                      }
                      className={`h-7 w-7 rounded-full border-2 transition ${
                        config.accentColor.toLowerCase() ===
                        p.color.toLowerCase()
                          ? "scale-110 border-slate-900 ring-2 ring-slate-300"
                          : "border-white"
                      }`}
                      style={{ backgroundColor: p.color }}
                    />
                  ))}
                  <input
                    type="color"
                    value={config.accentColor}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, accentColor: e.target.value }))
                    }
                    className="h-7 w-8 cursor-pointer rounded border border-slate-300"
                    title="Custom color"
                  />
                </div>
              </div>

              {/* Field Toggles */}
              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Show Fields
                </p>
                <div className="flex flex-wrap gap-3 text-xs font-semibold text-slate-700">
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={config.showPhoto}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, showPhoto: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    Photo
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={config.showScholarNo}
                      onChange={(e) =>
                        setConfig((c) => ({
                          ...c,
                          showScholarNo: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    Scholar No
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={config.showQR}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, showQR: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    QR Code
                  </label>
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Exam Instructions (one per line)
              </label>
              <textarea
                rows={3}
                value={instructionsText}
                onChange={(e) => setInstructionsText(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                {saveMsg && (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {saveMsg}
                  </span>
                )}
                {saveErr && (
                  <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {saveErr}
                  </span>
                )}
              </div>
              {isAdmin && (
                <button
                  type="button"
                  disabled={isSavingConfig}
                  onClick={() => void handleSaveDefaults()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {isSavingConfig ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>Save Defaults to School Settings</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Rendered Printable Sheets */}
      <div className="space-y-8 print:space-y-0">
        {pages.map((group, pageIdx) => {
          const isLastPage = pageIdx === pages.length - 1;
          if (config.layout === "4up") {
            return (
              <section
                key={pageIdx}
                className={`print-paper mx-auto grid w-full max-w-[210mm] grid-cols-1 gap-3 border border-slate-300 bg-white p-3 text-slate-900 shadow-lg sm:grid-cols-2 print:h-[283mm] print:max-w-none print:grid-cols-2 print:grid-rows-2 print:gap-2.5 print:border-0 print:p-1 print:shadow-none ${
                  !isLastPage ? "break-after-page" : ""
                }`}
                style={{
                  pageBreakAfter: !isLastPage ? "always" : "auto",
                  backgroundColor: "#ffffff",
                  color: "#0f172a",
                  colorScheme: "light",
                }}
              >
                {group.map((st) => renderCard(st, true))}
              </section>
            );
          }

          return (
            <section
              key={pageIdx}
              className={`print-paper mx-auto flex w-full max-w-[210mm] flex-col justify-between border border-slate-300 bg-white p-4 text-slate-900 shadow-lg print:min-h-[282mm] print:max-w-none print:border-0 print:p-2 print:shadow-none ${
                !isLastPage ? "break-after-page" : ""
              }`}
              style={{
                pageBreakAfter: !isLastPage ? "always" : "auto",
                backgroundColor: "#ffffff",
                color: "#0f172a",
                colorScheme: "light",
              }}
            >
              {group.map((st, idxInPair) => (
                <div key={st.student_id}>
                  {renderCard(st, false)}
                  {idxInPair === 0 && group.length === 2 && (
                    <div className="my-4 flex items-center gap-2 text-[10px] text-slate-400">
                      <Scissors className="h-3.5 w-3.5 shrink-0" />
                      <div className="flex-1 border-t border-dashed border-slate-400" />
                      <span>Cut Here</span>
                      <div className="flex-1 border-t border-dashed border-slate-400" />
                    </div>
                  )}
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
