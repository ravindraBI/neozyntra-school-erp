"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import {
  AlertCircle,
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  Loader2,
  Lock,
  Save,
  Search,
  Share2,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { HindiAttendanceReportModal } from "@/components/attendance/HindiAttendanceReportModal";
import { useTeacherContext } from "@/components/teacher/TeacherAppShell";
import { submitWithOfflineQueue } from "@/lib/syncEngine";
import { formatShortDate } from "@/components/super-admin/helpers";
import {
  buildHindiDailyAttendanceReport,
  getTodayIstString,
} from "@/lib/attendance/format";
import { toTitleCase } from "@/lib/format/text";
import type {
  StudentAttendanceGetResponse,
  StudentAttendanceRow,
  StudentAttendanceStatus,
} from "@/types/attendance";
import { buildWhatsAppUrl } from "@/types/sprint4c";
import type { TeacherAssignedClass } from "@/types/teacher-app";

const PILL_OPTIONS: {
  k: StudentAttendanceStatus;
  label: string;
  title: string;
  activeCls: string;
}[] = [
  {
    k: "present",
    label: "P",
    title: "Present",
    activeCls: "bg-emerald-600 text-white border-emerald-600 shadow-xs",
  },
  {
    k: "absent",
    label: "A",
    title: "Absent",
    activeCls: "bg-rose-600 text-white border-rose-600 shadow-xs",
  },
  {
    k: "half_day",
    label: "HD",
    title: "Half-Day",
    activeCls: "bg-orange-500 text-white border-orange-500 shadow-xs",
  },
  {
    k: "leave",
    label: "LV",
    title: "Leave",
    activeCls: "bg-sky-600 text-white border-sky-600 shadow-xs",
  },
  {
    k: "late",
    label: "L",
    title: "Late",
    activeCls: "bg-amber-500 text-white border-amber-500 shadow-xs",
  },
];

export default function TeacherAttendancePage() {
  const searchParams = useSearchParams();
  const { session, school } = useTeacherContext();

  const [classId, setClassId] = useState(searchParams.get("classId") ?? "");
  const [date, setDate] = useState(getTodayIstString());
  const [searchQuery, setSearchQuery] = useState("");
  const [rows, setRows] = useState<StudentAttendanceRow[]>([]);
  const [draft, setDraft] = useState<Record<string, StudentAttendanceStatus>>({});
  const [isDirty, setIsDirty] = useState(false);
  const [overrideHoliday, setOverrideHoliday] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportIsUnsaved, setReportIsUnsaved] = useState(false);
  const [lastReportText, setLastReportText] = useState("");
  const [lastReportStats, setLastReportStats] = useState({
    total: 0,
    present: 0,
    absent: 0,
    halfDay: 0,
    leave: 0,
    late: 0,
  });

  const { data: homeData } = useSWR<{
    assignedClasses?: TeacherAssignedClass[];
  }>("/api/teacher/home");
  const classes = useMemo(
    () => homeData?.assignedClasses ?? [],
    [homeData?.assignedClasses]
  );

  useEffect(() => {
    setClassId((prev) =>
      prev && classes.some((c) => c.id === prev) ? prev : classes[0]?.id ?? ""
    );
  }, [classes]);

  const rosterKey = classId
    ? `/api/school/attendance/students?classId=${encodeURIComponent(
        classId
      )}&date=${encodeURIComponent(date)}&sessionId=${encodeURIComponent(
        session.id
      )}`
    : null;

  const {
    data: rosterData,
    error: rosterErr,
    isLoading: rosterLoading,
    mutate: mutateRoster,
  } = useSWR<StudentAttendanceGetResponse>(rosterKey);

  const isLocked = Boolean(rosterData?.isLocked);
  const holiday = rosterData?.holiday ?? null;

  useEffect(() => {
    setLoading(rosterLoading && !rosterData);
  }, [rosterLoading, rosterData]);

  useEffect(() => {
    if (rosterErr) {
      setError(
        rosterErr instanceof Error
          ? rosterErr.message
          : "Failed to load class roster."
      );
    }
  }, [rosterErr]);

  useEffect(() => {
    if (!rosterData?.students) return;
    setRows(rosterData.students);
    const next: Record<string, StudentAttendanceStatus> = {};
    for (const s of rosterData.students) {
      if (s.status) {
        next[s.student_id] = s.status;
      }
    }
    setDraft(next);
    setIsDirty(false);
    setOverrideHoliday(false);
  }, [rosterData]);

  // Warn on tab close / reload when unsaved changes exist
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  function confirmDiscardIfDirty(): boolean {
    if (!isDirty) return true;
    return window.confirm(
      "You have unsaved attendance changes. Discard changes and switch?"
    );
  }

  function handleClassChange(nextId: string) {
    if (nextId === classId) return;
    if (!confirmDiscardIfDirty()) return;
    setClassId(nextId);
    setSavedMsg(null);
    setError(null);
    setSearchQuery("");
  }

  function handleDateChange(nextDate: string) {
    if (nextDate === date) return;
    if (!confirmDiscardIfDirty()) return;
    setDate(nextDate);
    setSavedMsg(null);
    setError(null);
  }

  function setStatus(studentId: string, status: StudentAttendanceStatus) {
    if (isLocked) return;
    setDraft((d) => ({ ...d, [studentId]: status }));
    setIsDirty(true);
    setSavedMsg(null);
  }

  function quickToggleCard(studentId: string) {
    if (isLocked) return;
    setDraft((d) => {
      const current = d[studentId];
      // Card-tap quick toggle: P -> A -> P (unmarked or other defaults to P -> A)
      const next: StudentAttendanceStatus =
        current === "present" ? "absent" : "present";
      return { ...d, [studentId]: next };
    });
    setIsDirty(true);
    setSavedMsg(null);
  }

  function markAllPresent() {
    if (isLocked) return;
    const next: Record<string, StudentAttendanceStatus> = {};
    for (const s of rows) next[s.student_id] = "present";
    setDraft(next);
    setIsDirty(true);
    setSavedMsg(null);
  }

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((s) =>
      `${s.full_name} ${s.roll_no ?? ""} ${s.admission_no ?? ""} ${s.scholar_no ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [rows, searchQuery]);

  const counts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let halfDay = 0;
    let leave = 0;
    let late = 0;
    for (const s of rows) {
      const st = draft[s.student_id];
      if (st === "present") present += 1;
      else if (st === "absent") absent += 1;
      else if (st === "half_day") halfDay += 1;
      else if (st === "leave") leave += 1;
      else if (st === "late") late += 1;
    }
    return {
      total: rows.length,
      marked: present + absent + halfDay + leave + late,
      present,
      absent,
      halfDay,
      leave,
      late,
    };
  }, [rows, draft]);

  const classLabel =
    classes.find((c) => c.id === classId)?.label ??
    (rosterData
      ? `${rosterData.classItem.name} - ${rosterData.classItem.section}`
      : "Class");

  async function handleSave() {
    if (!classId || rows.length === 0 || isLocked) return;
    if (holiday && !overrideHoliday) {
      setError(
        `This date is marked as a holiday (${holiday.title}). Tick the holiday override checkbox to submit.`
      );
      return;
    }

    const records = rows
      .filter((s) => Boolean(draft[s.student_id]))
      .map((s) => ({
        student_id: s.student_id,
        status: draft[s.student_id],
        remarks: null,
      }));
    if (records.length === 0) {
      setError("Mark at least one student before saving.");
      return;
    }

    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const outcome = await submitWithOfflineQueue<{ savedCount?: number }>({
        schoolId: school.id,
        role: "teacher",
        module: "attendance",
        tableName: "student_attendance",
        action: "upsert",
        endpoint: "/api/school/attendance/students",
        method: "POST",
        body: {
          academic_session_id: session.id,
          class_id: classId,
          attendance_date: date,
          override_holiday: holiday ? overrideHoliday : false,
          records,
        },
        optimisticAttendance: records.map((rec) => ({
          id: `${session.id}:${date}:${rec.student_id}`,
          school_id: school.id,
          academic_session_id: session.id,
          class_id: classId,
          student_id: rec.student_id,
          attendance_date: date,
          status: rec.status,
          remarks: rec.remarks,
          is_locked: false,
          updated_at: new Date().toISOString(),
        })),
      });

      if (outcome.mode === "error") {
        setError(outcome.error);
        return;
      }

      const isQueuedOffline = outcome.mode === "queued";

      const absentees = rows
        .filter((s) => draft[s.student_id] === "absent")
        .map((s) => ({ full_name: s.full_name, roll_no: s.roll_no }));

      const report = buildHindiDailyAttendanceReport({
        schoolName: school.name,
        classLabel,
        date,
        total: counts.total,
        present: counts.present,
        absent: counts.absent,
        halfDay: counts.halfDay,
        leave: counts.leave,
        late: counts.late,
        absentees,
      });

      setIsDirty(false);
      setSavedMsg(
        isQueuedOffline
          ? "Saved offline - will sync automatically"
          : "Attendance saved successfully!"
      );
      setReportIsUnsaved(false);
      setLastReportText(report);
      setLastReportStats({
        total: counts.total,
        present: counts.present,
        absent: counts.absent,
        halfDay: counts.halfDay,
        leave: counts.leave,
        late: counts.late,
      });
      setReportModalOpen(true);
      if (rosterData) {
        await mutateRoster(
          {
            ...rosterData,
            students: rows.map((s) => ({
              ...s,
              status: draft[s.student_id] ?? s.status,
            })),
          },
          { revalidate: !isQueuedOffline }
        );
      } else if (!isQueuedOffline) {
        await mutateRoster();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleWhatsApp(s: StudentAttendanceRow) {
    const msg = `Namaste ${toTitleCase(s.father_name)} ji,\nFrom ${toTitleCase(
      school.name
    )}: Your ward ${toTitleCase(s.full_name)} (${classLabel}) is marked ABSENT today (${formatShortDate(
      date
    )}). Please inform the school office if on leave.`;
    window.open(buildWhatsAppUrl(s.phone, msg), "_blank", "noopener,noreferrer");
    await fetch("/api/school/attendance/students/mark-notified", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        student_id: s.student_id,
        academic_session_id: session.id,
        attendance_date: date,
      }),
    });
  }

  function handleOpenCurrentReport() {
    const absentees = rows
      .filter((s) => draft[s.student_id] === "absent")
      .map((s) => ({ full_name: s.full_name, roll_no: s.roll_no }));
    setLastReportText(
      buildHindiDailyAttendanceReport({
        schoolName: school.name,
        classLabel,
        date,
        total: counts.total,
        present: counts.present,
        absent: counts.absent,
        halfDay: counts.halfDay,
        leave: counts.leave,
        late: counts.late,
        absentees,
      })
    );
    setLastReportStats({
      total: counts.total,
      present: counts.present,
      absent: counts.absent,
      halfDay: counts.halfDay,
      leave: counts.leave,
      late: counts.late,
    });
    setReportIsUnsaved(isDirty);
    setReportModalOpen(true);
  }

  const absentRows = rows.filter((s) => draft[s.student_id] === "absent");

  return (
    <div className="space-y-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Mark Attendance
          </h1>
          <p className="text-xs text-slate-500">
            Tap card to toggle P ↔ A, or use P / A / HD / LV / L pills.
          </p>
        </div>
        {isDirty && !isLocked && (
          <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            Unsaved
          </span>
        )}
      </div>

      {/* Class & Date Filters */}
      <div className="erp-card grid grid-cols-2 gap-2 rounded-2xl p-3">
        <select
          value={classId}
          onChange={(e) => handleClassChange(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800"
        >
          {classes.length === 0 ? (
            <option value="">No assigned classes</option>
          ) : (
            classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))
          )}
        </select>
        <input
          type="date"
          value={date}
          onChange={(e) => handleDateChange(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800"
        />
      </div>

      {/* EOD Frozen Lock Badge */}
      {isLocked && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            Attendance Frozen by Admin — read-only view for this date.
          </span>
        </div>
      )}

      {/* Holiday Warning Banner */}
      {holiday && (
        <div className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50/90 px-3.5 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-start gap-2 font-bold">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Holiday Alert: {holiday.title} ({formatShortDate(date)}).
            </span>
          </div>
          {!isLocked && (
            <label className="flex cursor-pointer items-center gap-2 pl-6 text-[11px] font-semibold">
              <input
                type="checkbox"
                checked={overrideHoliday}
                onChange={(e) => setOverrideHoliday(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-amber-400 text-amber-600"
              />
              <span>Override holiday warning &amp; allow submitting attendance</span>
            </label>
          )}
        </div>
      )}

      {/* Live Sticky Counter Strip + Quick Actions (Fixed below h-16 Teacher header while scrolling) */}
      <div className="sticky top-16 z-20 -mx-4 space-y-2 border-b border-slate-200/90 bg-white/95 px-4 py-2.5 shadow-sm backdrop-blur-md dark:border-slate-800 dark:bg-[#121212]/95">
        {rows.length > 0 && (
          <div className="grid grid-cols-4 gap-1.5 text-center">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/90 px-1.5 py-1.5 dark:border-slate-800 dark:bg-slate-900/90">
              <p className="text-[9px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Total
              </p>
              <p className="text-sm font-extrabold leading-tight tabular-nums text-slate-900 dark:text-white">
                {counts.total}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-1.5 py-1.5 dark:border-emerald-900/80 dark:bg-emerald-950/50">
              <p className="text-[9px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                Present
              </p>
              <p className="text-sm font-extrabold leading-tight tabular-nums text-emerald-700 dark:text-emerald-300">
                {counts.present}
              </p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-1.5 py-1.5 dark:border-rose-900/80 dark:bg-rose-950/50">
              <p className="text-[9px] font-bold uppercase tracking-wide text-rose-700 dark:text-rose-300">
                Absent
              </p>
              <p className="text-sm font-extrabold leading-tight tabular-nums text-rose-700 dark:text-rose-300">
                {counts.absent}
              </p>
            </div>
            <div
              title={`Half-Day: ${counts.halfDay}, Leave: ${counts.leave}, Late: ${counts.late}`}
              className="rounded-xl border border-indigo-200 bg-indigo-50/90 px-1.5 py-1.5 dark:border-indigo-900/80 dark:bg-indigo-950/50"
            >
              <p className="text-[9px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                HD/LV/L
              </p>
              <p className="text-sm font-extrabold leading-tight tabular-nums text-indigo-700 dark:text-indigo-300">
                {counts.halfDay + counts.leave + counts.late}
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={markAllPresent}
            disabled={rows.length === 0 || isLocked}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 py-2 text-xs font-bold text-emerald-700 transition active:scale-[0.98] disabled:opacity-50 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            All Present
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={
              saving ||
              rows.length === 0 ||
              isLocked ||
              (Boolean(holiday) && !overrideHoliday)
            }
            className="nz-accent-btn relative inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold shadow-sm disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>
              Save ({counts.marked}/{counts.total})
            </span>
          </button>
          {isDirty && !isLocked && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-1 text-[10px] font-extrabold text-amber-800 dark:border-amber-700 dark:bg-amber-950/80 dark:text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
              Unsaved
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {savedMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {savedMsg}
          </span>
          <button
            type="button"
            onClick={handleOpenCurrentReport}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white"
          >
            <Share2 className="h-3 w-3" />
            Hindi Report
          </button>
        </div>
      )}

      {/* Instant Student Search Bar */}
      {rows.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, roll no, adm or scholar no..."
            className="w-full rounded-2xl border border-slate-200/90 bg-white py-2.5 pl-10 pr-3 text-xs font-semibold text-slate-800 shadow-xs placeholder:font-normal placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      )}

      {/* Student Roster Cards */}
      {loading ? (
        <div className="flex items-center justify-center py-12 text-xs text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading students...
        </div>
      ) : rows.length === 0 ? (
        <div className="erp-card rounded-2xl py-12 text-center text-xs text-slate-500">
          No students found in this class.
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="erp-card rounded-2xl py-10 text-center text-xs text-slate-500">
          No students match &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredRows.map((s) => {
            const st = draft[s.student_id];
            const cardTone =
              st === "absent"
                ? "border-l-4 border-l-rose-500 bg-rose-50/40 dark:bg-rose-950/20"
                : st === "present"
                  ? "border-l-4 border-l-emerald-500"
                  : st === "half_day"
                    ? "border-l-4 border-l-orange-500"
                    : st === "leave"
                      ? "border-l-4 border-l-sky-500"
                      : st === "late"
                        ? "border-l-4 border-l-amber-500"
                        : "border-l-4 border-l-slate-200 dark:border-l-slate-700";

            const rollVal = s.roll_no?.trim() || "";
            const isShortRoll = rollVal.length > 0 && rollVal.length <= 4;
            const studentInitial = (s.full_name || "S").trim().slice(0, 1).toUpperCase();

            return (
              <div
                key={s.student_id}
                onClick={() => quickToggleCard(s.student_id)}
                className={`erp-card flex cursor-pointer flex-col gap-2 overflow-hidden rounded-2xl p-3 transition select-none active:scale-[0.99] ${cardTone} ${
                  isLocked ? "cursor-default" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span
                      className={`inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-2 font-mono text-[11px] font-extrabold tabular-nums ${
                        isShortRoll ? "min-w-8" : "w-8"
                      } ${
                        st === "absent"
                          ? "bg-rose-600 text-white"
                          : st === "present"
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-200/80 text-slate-800 dark:bg-zinc-800 dark:text-zinc-200"
                      }`}
                    >
                      {isShortRoll ? rollVal : studentInitial}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {toTitleCase(s.full_name)}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-slate-500 dark:text-zinc-400">
                        <span className="max-w-full truncate">
                          {toTitleCase(s.father_name)}
                        </span>
                        {!isShortRoll && rollVal && (
                          <span className="inline-flex shrink-0 items-center rounded border border-slate-200 bg-slate-100 px-1.5 py-px font-mono text-[9.5px] font-bold tabular-nums text-slate-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                            Roll {rollVal}
                          </span>
                        )}
                        {s.scholar_no && (
                          <span className="shrink-0 font-mono text-[9.5px] text-slate-500 dark:text-zinc-400">
                            · Sch: {s.scholar_no}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9.5px] font-bold uppercase ${
                      st === "present"
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                        : st === "absent"
                          ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                          : st
                            ? "bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-200"
                            : "text-slate-400"
                    }`}
                  >
                    {st ? st.replace("_", " ") : "Tap"}
                  </span>
                </div>

                {/* Compact Touch Pills: P / A / HD / LV / L */}
                <div
                  className="grid grid-cols-5 gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {PILL_OPTIONS.map((btn) => {
                    const active = st === btn.k;
                    return (
                      <button
                        key={btn.k}
                        type="button"
                        disabled={isLocked}
                        title={btn.title}
                        onClick={() => setStatus(s.student_id, btn.k)}
                        className={`h-8 rounded-xl border text-[11px] font-extrabold transition active:scale-95 disabled:opacity-60 ${
                          active
                            ? btn.activeCls
                            : "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
                        }`}
                      >
                        {btn.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Share Hindi Daily Report anytime if marked */}
      {counts.marked > 0 && (
        <button
          type="button"
          onClick={handleOpenCurrentReport}
          className="erp-card flex w-full items-center justify-center gap-2 rounded-2xl bg-[#16A34A] py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#15803D]"
        >
          <WhatsAppIcon className="h-4 w-4" />
          Preview &amp; Share Hindi Daily Report
        </button>
      )}

      {/* Individual Absentee Parent WhatsApp Alerts */}
      {absentRows.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5 dark:border-rose-900/60 dark:bg-rose-950/25">
          <p className="text-xs font-bold text-rose-800 dark:text-rose-200">
            Absentee Parent Alerts ({absentRows.length})
          </p>
          {absentRows.map((s) => (
            <div
              key={`ab-${s.student_id}`}
              className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs dark:bg-slate-900"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                  {toTitleCase(s.full_name)}
                </p>
                {s.roll_no && (
                  <p className="truncate font-mono text-[10px] text-slate-500 dark:text-zinc-400">
                    Roll: {s.roll_no}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void handleWhatsApp(s)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#16A34A] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#15803D]"
              >
                <WhatsAppIcon className="h-3.5 w-3.5" />
                Alert
              </button>
            </div>
          ))}
        </section>
      )}

      <HindiAttendanceReportModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        classLabel={classLabel}
        total={lastReportStats.total}
        present={lastReportStats.present}
        absent={lastReportStats.absent}
        halfDay={lastReportStats.halfDay}
        leave={lastReportStats.leave}
        late={lastReportStats.late}
        reportText={lastReportText}
        isUnsaved={reportIsUnsaved}
      />
    </div>
  );
}
