"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  Coffee,
  Copy,
  Download,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { toTitleCase } from "@/lib/format/text";
import {
  DAY_OPTIONS,
  formatTime12h,
  getDayName,
} from "@/lib/timetable/helpers";
import type {
  TimetableEntryItem,
  TimetableGetResponse,
} from "@/types/timetable";

interface MasterMatrixTabProps {
  refreshToken: number;
  onDataChanged?: () => void;
}

export function MasterMatrixTab({
  refreshToken,
  onDataChanged,
}: MasterMatrixTabProps) {
  const { activeSessionId, profile, school } = useSchoolContext();
  const isAdmin =
    profile.role === "school_admin" || profile.role === "supervisor";

  const [selectedDay, setSelectedDay] = useState<number>(1);
  const [spotlightTeacherId, setSpotlightTeacherId] = useState<string>("");
  const [data, setData] = useState<TimetableGetResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Cell editor modal state
  const [cellTarget, setCellTarget] = useState<{
    classId: string;
    classLabel: string;
    defaultRoom: string;
    periodId: string;
    periodName: string;
    existing: TimetableEntryItem | null;
  } | null>(null);
  const [slotForm, setSlotForm] = useState({
    subject_id: "",
    teacher_id: "",
    room_no: "",
  });
  const [slotError, setSlotError] = useState<string | null>(null);
  const [isSavingSlot, setIsSavingSlot] = useState(false);

  // Copy day modal state
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyTargets, setCopyTargets] = useState<number[]>([2, 3, 4, 5, 6]);
  const [isCopying, setIsCopying] = useState(false);

  // Cross-class copy modal state
  const [copyClassOpen, setCopyClassOpen] = useState(false);
  const [copyClassForm, setCopyClassForm] = useState({
    sourceClassId: "",
    targetClassId: "",
    overwrite: false,
  });
  const [isCopyingClass, setIsCopyingClass] = useState(false);

  // Sync Class Teachers -> P1 modal state
  const [syncP1Open, setSyncP1Open] = useState(false);
  const [syncP1Overwrite, setSyncP1Overwrite] = useState(false);
  const [isSyncingP1, setIsSyncingP1] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const qs = activeSessionId
        ? `?sessionId=${encodeURIComponent(activeSessionId)}`
        : "";
      const res = await fetch(`/api/school/timetable${qs}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as Partial<
        TimetableGetResponse & { error?: string }
      >;
      if (!res.ok || !json.periods) {
        setError(json.error || "Failed to load timetable matrix.");
        return;
      }
      setData(json as TimetableGetResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshToken]);

  const activePeriods = useMemo(
    () => (data?.periods ?? []).filter((p) => p.is_active),
    [data?.periods]
  );

  const entryMap = useMemo(() => {
    const map = new Map<string, TimetableEntryItem>();
    for (const e of data?.entries ?? []) {
      if (e.day_of_week === selectedDay) {
        map.set(`${e.class_id}||${e.period_id}`, e);
      }
    }
    return map;
  }, [data?.entries, selectedDay]);

  const spotlightCount = useMemo(() => {
    if (!spotlightTeacherId) return 0;
    let count = 0;
    for (const e of entryMap.values()) {
      if (e.teacher_id === spotlightTeacherId) count += 1;
    }
    return count;
  }, [entryMap, spotlightTeacherId]);

  const spotlightTeacherName = useMemo(
    () =>
      data?.teachers.find((t) => t.id === spotlightTeacherId)?.full_name ?? "",
    [data?.teachers, spotlightTeacherId]
  );

  function openCopyClassModal() {
    const first = data?.classes[0]?.id ?? "";
    const second = data?.classes[1]?.id ?? "";
    setCopyClassForm({
      sourceClassId: first,
      targetClassId: second,
      overwrite: false,
    });
    setCopyClassOpen(true);
    setError(null);
  }

  async function handleCopyClass() {
    setIsCopyingClass(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/school/timetable/copy-class", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          ...copyClassForm,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        copiedCount?: number;
        skippedClashes?: number;
        skippedExisting?: number;
        sourceLabel?: string;
        targetLabel?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || "Failed to copy class timetable.");
        return;
      }
      setCopyClassOpen(false);
      setNotice(
        `Copied ${json.copiedCount ?? 0} slot(s) from ${json.sourceLabel} → ${json.targetLabel}${
          json.skippedClashes
            ? ` (${json.skippedClashes} skipped due to teacher clash)`
            : ""
        }${
          json.skippedExisting
            ? ` (${json.skippedExisting} already occupied)`
            : ""
        }.`
      );
      await loadData();
      onDataChanged?.();
    } finally {
      setIsCopyingClass(false);
    }
  }

  async function handleSyncP1() {
    setIsSyncingP1(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/school/timetable/sync-p1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          overwrite: syncP1Overwrite,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        periodName?: string;
        syncedCount?: number;
        skippedExisting?: number;
        skippedClashes?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || "Failed to sync Class Teachers to Period 1.");
        return;
      }
      setSyncP1Open(false);
      setNotice(
        `Synced ${json.syncedCount ?? 0} ${json.periodName ?? "Period 1"} slot(s) across Mon–Sat${
          json.skippedExisting ? ` (${json.skippedExisting} already filled)` : ""
        }${json.skippedClashes ? ` (${json.skippedClashes} clashes skipped)` : ""}.`
      );
      await loadData();
      onDataChanged?.();
    } finally {
      setIsSyncingP1(false);
    }
  }

  function handleShareWhatsApp() {
    if (!data || activePeriods.length === 0) return;
    const displaySchool = toTitleCase(school.name) || school.name;
    const lines = [
      `📅 *${displaySchool} — Timetable Summary*`,
      `*Day:* ${getDayName(selectedDay)} | *Session:* ${data.activeSessionName ?? ""}`,
      `━━━━━━━━━━━━━━━━━━━━`,
    ];
    for (const cls of data.classes) {
      const slots: string[] = [];
      for (const p of activePeriods) {
        if (p.is_break) continue;
        const entry = entryMap.get(`${cls.id}||${p.id}`);
        if (entry) {
          slots.push(`${p.name}: ${entry.subject_name} (${entry.teacher_name.split(" ")[0]})`);
        }
      }
      if (slots.length > 0) {
        lines.push(`*${cls.name}-${cls.section}:* ${slots.join(" | ")}`);
      }
    }
    if (spotlightTeacherId && spotlightTeacherName) {
      lines.push(``);
      lines.push(`_Filtered view ready for ${spotlightTeacherName}_`);
    }
    const url = `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function openCell(
    classId: string,
    classLabel: string,
    defaultRoom: string | null,
    periodId: string,
    periodName: string
  ) {
    if (!isAdmin) return;
    const existing = entryMap.get(`${classId}||${periodId}`) ?? null;
    setCellTarget({
      classId,
      classLabel,
      defaultRoom: defaultRoom ?? "",
      periodId,
      periodName,
      existing,
    });
    setSlotForm({
      subject_id: existing?.subject_id ?? data?.subjects[0]?.id ?? "",
      teacher_id: existing?.teacher_id ?? data?.teachers[0]?.id ?? "",
      room_no: existing?.room_no ?? defaultRoom ?? "",
    });
    setSlotError(null);
  }

  async function handleSaveSlot(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!cellTarget) return;
    setSlotError(null);
    setIsSavingSlot(true);
    try {
      const res = await fetch("/api/school/timetable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          day_of_week: selectedDay,
          period_id: cellTarget.periodId,
          class_id: cellTarget.classId,
          subject_id: slotForm.subject_id,
          teacher_id: slotForm.teacher_id,
          room_no: slotForm.room_no.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setSlotError(json.error || `Failed to save slot (HTTP ${res.status}).`);
        return;
      }
      setCellTarget(null);
      setNotice(
        `Saved ${cellTarget.classLabel} · ${cellTarget.periodName} (${getDayName(
          selectedDay
        )}).`
      );
      await loadData();
      onDataChanged?.();
    } finally {
      setIsSavingSlot(false);
    }
  }

  async function handleClearSlot() {
    if (!cellTarget?.existing) return;
    setSlotError(null);
    setIsSavingSlot(true);
    try {
      const res = await fetch(`/api/school/timetable/${cellTarget.existing.id}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setSlotError(json.error || "Failed to clear slot.");
        return;
      }
      setCellTarget(null);
      setNotice(
        `Cleared ${cellTarget.classLabel} · ${cellTarget.periodName} (${getDayName(
          selectedDay
        )}).`
      );
      await loadData();
      onDataChanged?.();
    } finally {
      setIsSavingSlot(false);
    }
  }

  function openCopyModal() {
    setCopyTargets(DAY_OPTIONS.map((d) => d.value).filter((d) => d !== selectedDay));
    setCopyOpen(true);
    setError(null);
  }

  async function handleCopyDay() {
    if (copyTargets.length === 0) return;
    setIsCopying(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/school/timetable/copy-day", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          sourceDay: selectedDay,
          targetDays: copyTargets,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        copiedCount?: number;
        skippedClashes?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || "Failed to copy day timetable.");
        return;
      }
      setCopyOpen(false);
      setNotice(
        `Copied ${json.copiedCount ?? 0} slot(s) from ${getDayName(
          selectedDay
        )}${
          json.skippedClashes
            ? ` (${json.skippedClashes} skipped due to teacher clash)`
            : ""
        }.`
      );
      await loadData();
      onDataChanged?.();
    } finally {
      setIsCopying(false);
    }
  }

  async function handleExportXlsx() {
    if (!data || activePeriods.length === 0 || data.classes.length === 0) return;
    setIsExporting(true);
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();

      for (const day of DAY_OPTIONS) {
        const rows = data.classes.map((cls) => {
          const row: Record<string, string> = {
            Class: `${cls.name} - ${cls.section}`,
            Room: cls.room_no ?? "",
          };
          for (const p of activePeriods) {
            if (p.is_break) {
              row[`${p.name}`] = "BREAK";
              continue;
            }
            const entry = data.entries.find(
              (e) =>
                e.day_of_week === day.value &&
                e.class_id === cls.id &&
                e.period_id === p.id
            );
            row[`${p.name} (${p.start_time.slice(0, 5)})`] = entry
              ? `${entry.subject_name} - ${entry.teacher_name}`
              : "";
          }
          return row;
        });
        const ws = XLSX.utils.json_to_sheet(rows);
        XLSX.utils.book_append_sheet(wb, ws, day.label);
      }

      XLSX.writeFile(wb, `Master_Timetable_${data.activeSessionName ?? "ERP"}.xlsx`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export Excel.");
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {DAY_OPTIONS.map((d) => {
              const active = selectedDay === d.value;
              return (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => {
                    setSelectedDay(d.value);
                    setNotice(null);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                    active
                      ? "bg-[#0F172A] text-white shadow-xs"
                      : "bg-slate-50 text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {d.short}
                </button>
              );
            })}
          </div>

          {/* Teacher Spotlight Highlight */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
              <select
                value={spotlightTeacherId}
                onChange={(e) => setSpotlightTeacherId(e.target.value)}
                aria-label="Teacher Spotlight Highlight"
                className="bg-transparent text-xs font-semibold text-indigo-950 focus:outline-none"
              >
                <option value="">Spotlight Teacher...</option>
                {(data?.teachers ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </select>
              {spotlightTeacherId && (
                <button
                  type="button"
                  onClick={() => setSpotlightTeacherId("")}
                  className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  Clear ({spotlightCount})
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Pro Tools Row */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={openCopyModal}
                disabled={!data || activePeriods.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Day</span>
              </button>
              <button
                type="button"
                onClick={openCopyClassModal}
                disabled={!data || (data?.classes.length ?? 0) < 2}
                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>Copy Class → Class</span>
              </button>
              <button
                type="button"
                onClick={() => setSyncP1Open(true)}
                disabled={!data || activePeriods.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Sync Class Teachers → P1</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleShareWhatsApp}
            disabled={!data || activePeriods.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1ebe5a] disabled:opacity-50"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>WhatsApp Share</span>
          </button>

          <Link
            href={`/dashboard/timetable/print?day=${selectedDay}${
              activeSessionId
                ? `&sessionId=${encodeURIComponent(activeSessionId)}`
                : ""
            }`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Master PDF (A4)</span>
          </Link>

          <button
            type="button"
            onClick={() => void handleExportXlsx()}
            disabled={isExporting || !data || activePeriods.length === 0}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {isExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>Export (.xlsx)</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 sm:text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 sm:text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      {/* Matrix Grid */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            <span>Loading timetable matrix...</span>
          </div>
        ) : activePeriods.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            Add periods in the <strong>Bell Schedule</strong> tab first.
          </div>
        ) : !data || data.classes.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            No active classes found. Add classes first.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-max divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="sticky left-0 z-10 min-w-[130px] border-r border-slate-200 bg-slate-50 px-3 py-3 uppercase tracking-wide">
                    Class / Period
                  </th>
                  {activePeriods.map((p) => (
                    <th
                      key={p.id}
                      className={`min-w-[140px] border-r border-slate-200 px-3 py-2.5 text-center last:border-r-0 ${
                        p.is_break ? "bg-amber-50 text-amber-800" : ""
                      }`}
                    >
                      <div className="inline-flex items-center gap-1 font-bold text-slate-900">
                        {p.is_break && (
                          <Coffee className="h-3.5 w-3.5 text-amber-600" />
                        )}
                        <span>{p.name}</span>
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] font-medium text-slate-500">
                        {formatTime12h(p.start_time)} – {formatTime12h(p.end_time)}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {data.classes.map((cls) => {
                  const classLabel = `${cls.name} - ${cls.section}`;
                  return (
                    <tr key={cls.id}>
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-3 font-semibold text-slate-900">
                        <div>{classLabel}</div>
                        {cls.room_no && (
                          <div className="text-[10px] font-medium text-slate-400">
                            Room {cls.room_no}
                          </div>
                        )}
                      </td>
                      {activePeriods.map((p) => {
                        if (p.is_break) {
                          return (
                            <td
                              key={p.id}
                              className="border-r border-slate-100 bg-amber-50/50 px-2 py-2 text-center text-[10px] font-semibold uppercase tracking-wide text-amber-600 last:border-r-0"
                            >
                              Break
                            </td>
                          );
                        }
                        const entry = entryMap.get(`${cls.id}||${p.id}`);
                        const isSpotMatch = Boolean(
                          spotlightTeacherId &&
                            entry?.teacher_id === spotlightTeacherId
                        );
                        const isSpotDim = Boolean(
                          spotlightTeacherId && !isSpotMatch
                        );
                        return (
                          <td
                            key={p.id}
                            className="border-r border-slate-100 p-1.5 align-top last:border-r-0"
                          >
                            <button
                              type="button"
                              disabled={!isAdmin}
                              onClick={() =>
                                openCell(
                                  cls.id,
                                  classLabel,
                                  cls.room_no,
                                  p.id,
                                  p.name
                                )
                              }
                              className={`flex h-full min-h-[62px] w-full flex-col justify-between rounded-lg p-2 text-left transition ${
                                isSpotMatch
                                  ? "border-2 border-indigo-700 bg-indigo-600 text-white shadow-md ring-2 ring-indigo-300"
                                  : isSpotDim
                                    ? "border border-slate-200 bg-slate-50/40 opacity-30"
                                    : entry
                                      ? "border border-indigo-200 bg-indigo-50/60 hover:border-indigo-400 hover:bg-indigo-50"
                                      : "border border-dashed border-slate-200 bg-slate-50/40 text-slate-400 hover:border-slate-400 hover:bg-slate-100"
                              } disabled:cursor-default`}
                            >
                              {entry ? (
                                <>
                                  <p
                                    className={`font-bold leading-snug ${
                                      isSpotMatch
                                        ? "text-white"
                                        : "text-indigo-950"
                                    }`}
                                  >
                                    {entry.subject_name}
                                  </p>
                                  <p
                                    className={`mt-1 truncate text-[11px] font-medium ${
                                      isSpotMatch
                                        ? "text-indigo-100"
                                        : "text-slate-600"
                                    }`}
                                  >
                                    {entry.teacher_name}
                                  </p>
                                  {entry.room_no && (
                                    <span
                                      className={`mt-0.5 text-[10px] ${
                                        isSpotMatch
                                          ? "text-indigo-200"
                                          : "text-slate-400"
                                      }`}
                                    >
                                      Room {entry.room_no}
                                    </span>
                                  )}
                                </>
                              ) : isAdmin ? (
                                <span className="m-auto inline-flex items-center gap-1 text-[11px] font-medium">
                                  <Plus className="h-3 w-3" />
                                  Assign
                                </span>
                              ) : (
                                <span className="m-auto text-[11px]">Free</span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Assign / Edit Cell Modal */}
      {cellTarget && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {cellTarget.classLabel} · {cellTarget.periodName}
                </h3>
                <p className="text-xs text-slate-500">
                  {getDayName(selectedDay)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCellTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveSlot(e)}
              className="space-y-4 p-5"
            >
              {slotError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{slotError}</span>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Subject
                </label>
                <select
                  required
                  value={slotForm.subject_id}
                  onChange={(e) =>
                    setSlotForm((f) => ({ ...f, subject_id: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                >
                  <option value="">Select subject...</option>
                  {data.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.code ? ` (${s.code})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Teacher
                </label>
                <select
                  required
                  value={slotForm.teacher_id}
                  onChange={(e) =>
                    setSlotForm((f) => ({ ...f, teacher_id: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                >
                  <option value="">Select teacher...</option>
                  {data.teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name}
                      {t.specialization ? ` · ${t.specialization}` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Room No. (Optional)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={slotForm.room_no}
                  onChange={(e) =>
                    setSlotForm((f) => ({ ...f, room_no: e.target.value }))
                  }
                  placeholder="e.g. Room 101"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                {cellTarget.existing ? (
                  <button
                    type="button"
                    disabled={isSavingSlot}
                    onClick={() => void handleClearSlot()}
                    className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear Slot</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setCellTarget(null)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingSlot}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {isSavingSlot && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>Save Slot</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Copy Day Modal */}
      {copyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Copy {getDayName(selectedDay)} Schedule
              </h3>
              <button
                type="button"
                onClick={() => setCopyOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <p className="text-xs text-slate-500">
                Select target days to copy all slots from{" "}
                <strong>{getDayName(selectedDay)}</strong>. Existing conflicting
                slots for the same class/period will be overwritten.
              </p>
              <div className="grid grid-cols-3 gap-2">
                {DAY_OPTIONS.filter((d) => d.value !== selectedDay).map((d) => {
                  const checked = copyTargets.includes(d.value);
                  return (
                    <label
                      key={d.value}
                      className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                        checked
                          ? "border-indigo-500 bg-indigo-50 text-indigo-900"
                          : "border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setCopyTargets((prev) =>
                            e.target.checked
                              ? [...prev, d.value]
                              : prev.filter((x) => x !== d.value)
                          )
                        }
                        className="sr-only"
                      />
                      <span>{d.short}</span>
                    </label>
                  );
                })}
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setCopyOpen(false)}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isCopying || copyTargets.length === 0}
                  onClick={() => void handleCopyDay()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isCopying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Copy Schedule</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cross-Class Copy Timetable Modal */}
      {copyClassOpen && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Copy Timetable (Class → Class)
              </h3>
              <button
                type="button"
                onClick={() => setCopyClassOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <p className="text-xs text-slate-500">
                Copies all Mon–Sat period slots from Source to Target class with
                automatic teacher clash protection.
              </p>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Source Class
                </label>
                <select
                  value={copyClassForm.sourceClassId}
                  onChange={(e) =>
                    setCopyClassForm((f) => ({ ...f, sourceClassId: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {data.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - {c.section}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Target Class
                </label>
                <select
                  value={copyClassForm.targetClassId}
                  onChange={(e) =>
                    setCopyClassForm((f) => ({ ...f, targetClassId: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {data.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - {c.section}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={copyClassForm.overwrite}
                  onChange={(e) =>
                    setCopyClassForm((f) => ({ ...f, overwrite: e.target.checked }))
                  }
                  className="h-4 w-4 rounded accent-indigo-600"
                />
                Overwrite existing slots in Target Class
              </label>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setCopyClassOpen(false)}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    isCopyingClass ||
                    !copyClassForm.sourceClassId ||
                    !copyClassForm.targetClassId ||
                    copyClassForm.sourceClassId === copyClassForm.targetClassId
                  }
                  onClick={() => void handleCopyClass()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isCopyingClass && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Copy Mon–Sat Slots
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sync Class Teachers -> Period 1 Modal */}
      {syncP1Open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Sync Class Teachers → Period 1
              </h3>
              <button
                type="button"
                onClick={() => setSyncP1Open(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <p className="text-xs text-slate-500">
                Automatically assigns every class&apos;s designated Class Teacher
                into Period 1 across Mon–Sat (with clash check).
              </p>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={syncP1Overwrite}
                  onChange={(e) => setSyncP1Overwrite(e.target.checked)}
                  className="h-4 w-4 rounded accent-indigo-600"
                />
                Overwrite already occupied Period 1 slots
              </label>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setSyncP1Open(false)}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSyncingP1}
                  onClick={() => void handleSyncP1()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isSyncingP1 && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Sync Now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
