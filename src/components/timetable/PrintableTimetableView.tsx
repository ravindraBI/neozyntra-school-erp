"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Loader2, Printer } from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { toTitleCase } from "@/lib/format/text";
import { DAY_OPTIONS, formatTime12h, getDayName } from "@/lib/timetable/helpers";
import type { TimetableEntryItem, TimetableGetResponse } from "@/types/timetable";

type PrintMode = "day" | "class" | "teacher";

function shortTeacherName(full: string): string {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts[0]} ${parts[parts.length - 1][0]?.toUpperCase() ?? ""}.`;
}

export function PrintableTimetableView({
  initialDay = 1,
  sessionId,
}: {
  initialDay?: number;
  sessionId?: string;
}) {
  const { school, activeSessionId } = useSchoolContext();
  const effectiveSessionId = sessionId || activeSessionId;

  const [data, setData] = useState<TimetableGetResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<PrintMode>("day");
  const [selectedDay, setSelectedDay] = useState(
    initialDay >= 1 && initialDay <= 6 ? initialDay : 1
  );
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedTeacherId, setSelectedTeacherId] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const qs = effectiveSessionId
          ? `?sessionId=${encodeURIComponent(effectiveSessionId)}`
          : "";
        const res = await fetch(`/api/school/timetable${qs}`, {
          cache: "no-store",
        });
        const json = (await res.json().catch(() => ({}))) as Partial<
          TimetableGetResponse & { error?: string }
        >;
        if (!res.ok || !json.periods) {
          if (!cancelled) setError(json.error || "Failed to load timetable.");
          return;
        }
        if (!cancelled) {
          setData(json as TimetableGetResponse);
          setSelectedClassId((p) => p || json.classes?.[0]?.id || "");
          setSelectedTeacherId((p) => p || json.teachers?.[0]?.id || "");
        }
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
  }, [effectiveSessionId]);

  const activePeriods = useMemo(
    () => (data?.periods ?? []).filter((p) => p.is_active),
    [data?.periods]
  );

  const slotIndex = useMemo(() => {
    const byDayClassPeriod = new Map<string, TimetableEntryItem>();
    const byTeacherDayPeriod = new Map<string, TimetableEntryItem>();
    for (const e of data?.entries ?? []) {
      byDayClassPeriod.set(`${e.day_of_week}||${e.class_id}||${e.period_id}`, e);
      byTeacherDayPeriod.set(
        `${e.teacher_id}||${e.day_of_week}||${e.period_id}`,
        e
      );
    }
    return { byDayClassPeriod, byTeacherDayPeriod };
  }, [data?.entries]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        Preparing A4 Landscape Timetable...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
        <div className="flex items-start gap-2">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="text-sm font-bold">Unable to load timetable</p>
            <p className="mt-1 text-xs">{error}</p>
            <Link href="/dashboard/timetable" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold underline">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Timetable
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const displaySchool = toTitleCase(school.name) || school.name;
  const activeClassObj = data.classes.find((c) => c.id === selectedClassId);
  const activeTeacherObj = data.teachers.find((t) => t.id === selectedTeacherId);

  const reportTitle =
    mode === "day"
      ? `Master School Timetable — ${getDayName(selectedDay)}`
      : mode === "class"
        ? `Class Timetable — ${activeClassObj ? `${activeClassObj.name} - ${activeClassObj.section}` : ""}`
        : `Teacher Timetable — ${activeTeacherObj?.full_name ?? ""}`;

  return (
    <div className="space-y-4">
      <style>{`@media print { @page { size: A4 landscape; margin: 7mm; } body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; background: #fff !important; } }`}</style>

      {/* Non-printable Sticky Toolbar */}
      <div
        data-app-chrome="true"
        className="sticky top-2 z-30 mx-auto flex max-w-[290mm] flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-md backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 print:hidden"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/timetable"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>

          <div className="flex rounded-xl bg-slate-100 p-0.5 text-xs font-bold">
            {(
              [
                { id: "day", label: "Classes × Periods" },
                { id: "class", label: "By Class" },
                { id: "teacher", label: "By Teacher" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`rounded-lg px-2.5 py-1 transition ${
                  mode === opt.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {mode === "day" && (
            <select
              value={selectedDay}
              onChange={(e) => setSelectedDay(Number(e.target.value))}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              {DAY_OPTIONS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          )}

          {mode === "class" && (
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - {c.section}
                </option>
              ))}
            </select>
          )}

          {mode === "teacher" && (
            <select
              value={selectedTeacherId}
              onChange={(e) => setSelectedTeacherId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              {data.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name}
                </option>
              ))}
            </select>
          )}
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <Printer className="h-3.5 w-3.5" />
          Print / Save PDF (A4 Landscape)
        </button>
      </div>

      {/* Crisp White A4 Landscape Sheet */}
      <article
        className="print-paper mx-auto w-full max-w-[290mm] overflow-x-auto rounded-xl bg-white p-5 text-slate-900 shadow-md ring-1 ring-slate-200 print:max-w-none print:overflow-visible print:rounded-none print:p-0 print:shadow-none print:ring-0"
        style={{ backgroundColor: "#ffffff", color: "#0f172a" }}
      >
        <header className="flex items-center justify-between gap-4 border-b-2 border-slate-900 pb-3">
          <div className="flex items-center gap-3">
            {school.logo_url && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={school.logo_url}
                alt={displaySchool}
                className="h-12 w-12 shrink-0 rounded-lg object-contain ring-1 ring-slate-200"
              />
            )}
            <div>
              <h1 className="text-lg font-extrabold uppercase tracking-wide text-slate-900">
                {displaySchool}
              </h1>
              {school.address && (
                <p className="text-[11px] text-slate-600">{school.address}</p>
              )}
            </div>
          </div>
          <div className="text-right">
            <p className="inline-block rounded bg-slate-900 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
              {reportTitle}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-slate-600">
              Academic Session: {data.activeSessionName ?? "—"}
            </p>
          </div>
        </header>

        <table className="mt-3 w-full border-collapse border border-slate-800 text-[10.5px]">
          <thead>
            <tr className="bg-slate-100 text-slate-900">
              <th className="w-[105px] border border-slate-700 px-2 py-2 text-left font-extrabold uppercase">
                {mode === "day" ? "Class" : "Day"}
              </th>
              {activePeriods.map((p) => (
                <th
                  key={p.id}
                  className={`border border-slate-700 px-1.5 py-1.5 text-center font-bold ${
                    p.is_break ? "w-14 bg-slate-200" : ""
                  }`}
                >
                  <div className="font-extrabold">{p.name}</div>
                  <div className="mt-0.5 font-mono text-[8.5px] font-normal text-slate-600">
                    {formatTime12h(p.start_time)}–{formatTime12h(p.end_time)}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {mode === "day"
              ? data.classes.map((cls) => (
                  <tr key={cls.id}>
                    <td className="border border-slate-700 bg-slate-50 px-2 py-2 font-bold">
                      {cls.name} - {cls.section}
                      {cls.room_no && (
                        <div className="text-[8.5px] font-normal text-slate-500">
                          Rm {cls.room_no}
                        </div>
                      )}
                    </td>
                    {activePeriods.map((p) => {
                      if (p.is_break) {
                        return (
                          <td
                            key={p.id}
                            className="border border-slate-700 bg-slate-100 px-1 py-2 text-center text-[8.5px] font-bold uppercase text-slate-500"
                          >
                            Break
                          </td>
                        );
                      }
                      const entry = slotIndex.byDayClassPeriod.get(
                        `${selectedDay}||${cls.id}||${p.id}`
                      );
                      return (
                        <td
                          key={p.id}
                          className="border border-slate-700 px-1.5 py-1.5 text-center align-middle"
                        >
                          {entry ? (
                            <>
                              <p className="font-bold leading-tight text-slate-900">
                                {entry.subject_name}
                              </p>
                              <p className="mt-0.5 text-[9px] text-slate-600">
                                {shortTeacherName(entry.teacher_name)}
                              </p>
                            </>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              : DAY_OPTIONS.map((d) => (
                  <tr key={d.value}>
                    <td className="border border-slate-700 bg-slate-50 px-2 py-2.5 font-bold">
                      {d.label}
                    </td>
                    {activePeriods.map((p) => {
                      if (p.is_break) {
                        return (
                          <td
                            key={p.id}
                            className="border border-slate-700 bg-slate-100 px-1 py-2 text-center text-[8.5px] font-bold uppercase text-slate-500"
                          >
                            Break
                          </td>
                        );
                      }
                      const entry =
                        mode === "class"
                          ? slotIndex.byDayClassPeriod.get(
                              `${d.value}||${selectedClassId}||${p.id}`
                            )
                          : slotIndex.byTeacherDayPeriod.get(
                              `${selectedTeacherId}||${d.value}||${p.id}`
                            );
                      return (
                        <td
                          key={p.id}
                          className="border border-slate-700 px-1.5 py-2 text-center align-middle"
                        >
                          {entry ? (
                            <>
                              <p className="font-bold leading-tight text-slate-900">
                                {entry.subject_name}
                              </p>
                              <p className="mt-0.5 text-[9px] text-slate-600">
                                {mode === "class"
                                  ? shortTeacherName(entry.teacher_name)
                                  : `${entry.class_name} - ${entry.class_section}`}
                              </p>
                            </>
                          ) : (
                            <span className="text-slate-300">Free</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
          </tbody>
        </table>

        <footer className="mt-6 flex items-center justify-between text-[10.5px] font-semibold text-slate-700">
          <span>Timetable In-Charge: ___________________</span>
          <span>Principal Signature &amp; Seal: ___________________</span>
        </footer>
      </article>
    </div>
  );
}
