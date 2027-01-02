"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Lock,
  Save,
  Search,
  Share2,
  Unlock,
  Users,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { HindiAttendanceReportModal } from "@/components/attendance/HindiAttendanceReportModal";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { submitWithOfflineQueue } from "@/lib/syncEngine";
import {
  buildAbsenteeWhatsAppUrl,
  buildHindiDailyAttendanceReport,
  formatNotifiedTimeIst,
  formatTenDigitIndianPhone,
  getTodayIstString,
} from "@/lib/attendance/format";
import {
  getWeekdayShortFromIsoDate,
  isWorkingDay,
} from "@/lib/school/working-days";
import type {
  AttendanceHolidayInfo,
  AttendanceSummaryResponse,
  ClassAttendanceSummaryItem,
  StudentAttendanceGetResponse,
  StudentAttendanceRow,
  StudentAttendanceStatus,
} from "@/types/attendance";

const STATUS_OPTIONS: {
  value: StudentAttendanceStatus;
  short: string;
  label: string;
  activeClass: string;
}[] = [
  {
    value: "present",
    short: "P",
    label: "Present",
    activeClass: "bg-emerald-600 text-white ring-emerald-600 shadow-xs",
  },
  {
    value: "absent",
    short: "A",
    label: "Absent",
    activeClass: "bg-rose-600 text-white ring-rose-600 shadow-xs",
  },
  {
    value: "late",
    short: "L",
    label: "Late",
    activeClass: "bg-amber-500 text-white ring-amber-500 shadow-xs",
  },
  {
    value: "half_day",
    short: "HD",
    label: "Half Day",
    activeClass: "bg-orange-500 text-white ring-orange-500 shadow-xs",
  },
  {
    value: "leave",
    short: "LV",
    label: "Leave",
    activeClass: "bg-sky-600 text-white ring-sky-600 shadow-xs",
  },
];

interface DraftRowState {
  status: StudentAttendanceStatus | null;
  remarks: string;
}

interface StudentAttendanceTabProps {
  initialClassId?: string | null;
  initialDate?: string | null;
  onSummaryUpdated?: (summary: AttendanceSummaryResponse) => void;
}

export function StudentAttendanceTab({
  initialClassId = null,
  initialDate = null,
  onSummaryUpdated,
}: StudentAttendanceTabProps) {
  const { school, settings, activeSessionId, profile } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";
  const canWrite =
    profile.role === "school_admin" || profile.role === "teacher";

  const [selectedDate, setSelectedDate] = useState<string>(
    () => initialDate || getTodayIstString()
  );
  const [classes, setClasses] = useState<ClassAttendanceSummaryItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>(
    initialClassId ?? ""
  );
  const [summaryTotals, setSummaryTotals] = useState<
    AttendanceSummaryResponse["totals"] | null
  >(null);
  const [stripOpen, setStripOpen] = useState(true);

  const [rows, setRows] = useState<StudentAttendanceRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftRowState>>({});
  const [isDirty, setIsDirty] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLocked, setIsLocked] = useState(false);
  const [holiday, setHoliday] = useState<AttendanceHolidayInfo | null>(null);
  const [isLocking, setIsLocking] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportText, setReportText] = useState("");

  const [isLoadingClasses, setIsLoadingClasses] = useState(true);
  const [isLoadingRoster, setIsLoadingRoster] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [notifyingIds, setNotifyingIds] = useState<Set<string>>(new Set());

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadClassSummary = useCallback(
    async (dateStr: string) => {
      setIsLoadingClasses(true);
      try {
        const params = new URLSearchParams({ date: dateStr });
        if (activeSessionId) params.set("sessionId", activeSessionId);
        const res = await fetch(
          `/api/school/attendance/summary?${params.toString()}`,
          { cache: "no-store" }
        );
        const data = (await res.json().catch(() => ({}))) as Partial<
          AttendanceSummaryResponse & { error?: string }
        >;
        if (!res.ok || !data.classes) {
          setError(data.error || "Failed to load class attendance status.");
          return;
        }
        setClasses(data.classes);
        if (data.totals) setSummaryTotals(data.totals);
        if (data.classes && data.totals && onSummaryUpdated) {
          onSummaryUpdated(data as AttendanceSummaryResponse);
        }
        setSelectedClassId((prev) => {
          if (prev && data.classes!.some((c) => c.class_id === prev)) {
            return prev;
          }
          if (
            initialClassId &&
            data.classes!.some((c) => c.class_id === initialClassId)
          ) {
            return initialClassId;
          }
          return data.classes![0]?.class_id ?? "";
        });
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Network error loading attendance summary."
        );
      } finally {
        setIsLoadingClasses(false);
      }
    },
    [activeSessionId, initialClassId, onSummaryUpdated]
  );

  const loadRoster = useCallback(
    async (classId: string, dateStr: string) => {
      if (!classId) {
        setRows([]);
        setDrafts({});
        return;
      }
      setIsLoadingRoster(true);
      setError(null);
      setNotice(null);
      try {
        const params = new URLSearchParams({ classId, date: dateStr });
        if (activeSessionId) params.set("sessionId", activeSessionId);
        const res = await fetch(
          `/api/school/attendance/students?${params.toString()}`,
          { cache: "no-store" }
        );
        const data = (await res.json().catch(() => ({}))) as Partial<
          StudentAttendanceGetResponse & { error?: string }
        >;
        if (!res.ok || !data.students) {
          setError(data.error || "Failed to load student attendance roster.");
          return;
        }
        setRows(data.students);
        setIsLocked(Boolean(data.isLocked));
        setHoliday(data.holiday ?? null);
        const nextDrafts: Record<string, DraftRowState> = {};
        for (const s of data.students) {
          nextDrafts[s.student_id] = {
            status: s.status,
            remarks: s.remarks ?? "",
          };
        }
        setDrafts(nextDrafts);
        setIsDirty(false);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Network error loading roster."
        );
      } finally {
        setIsLoadingRoster(false);
      }
    },
    [activeSessionId]
  );

  useEffect(() => {
    void loadClassSummary(selectedDate);
  }, [selectedDate, loadClassSummary]);

  useEffect(() => {
    if (selectedClassId) {
      void loadRoster(selectedClassId, selectedDate);
    }
  }, [selectedClassId, selectedDate, loadRoster]);

  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      `${r.full_name} ${r.roll_no ?? ""} ${r.admission_no} ${r.scholar_no ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [rows, searchQuery]);

  async function handleToggleLock(locked: boolean, allClassesForDate = false) {
    if (!isAdmin) return;
    if (!allClassesForDate && !selectedClassId) return;
    const scopeText = allClassesForDate
      ? `ALL classes on ${selectedDate}`
      : `${selectedClass ? `${selectedClass.name} - ${selectedClass.section}` : "this class"} on ${selectedDate}`;
    if (
      locked &&
      !window.confirm(
        `Freeze attendance for ${scopeText}? Teachers will not be able to modify it.`
      )
    ) {
      return;
    }
    setIsLocking(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/school/attendance/lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          attendance_date: selectedDate,
          class_id: allClassesForDate ? null : selectedClassId,
          locked,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        updatedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || "Failed to update lock status.");
        return;
      }
      if (!allClassesForDate) setIsLocked(locked);
      else setIsLocked(locked);
      setNotice(
        `${locked ? "Locked" : "Unlocked"} ${json.updatedCount ?? 0} attendance record(s) for ${scopeText}.`
      );
      void loadClassSummary(selectedDate);
      if (selectedClassId) void loadRoster(selectedClassId, selectedDate);
    } finally {
      setIsLocking(false);
    }
  }

  function handleOpenHindiReport() {
    if (!selectedClass) return;
    const absentees = rows
      .filter((r) => drafts[r.student_id]?.status === "absent")
      .map((r) => ({ full_name: r.full_name, roll_no: r.roll_no }));
    setReportText(
      buildHindiDailyAttendanceReport({
        schoolName: school.name,
        classLabel: `${selectedClass.name} - ${selectedClass.section}`,
        date: selectedDate,
        total: liveCounts.total,
        present: liveCounts.present,
        absent: liveCounts.absent,
        halfDay: liveCounts.half_day,
        leave: liveCounts.leave,
        late: liveCounts.late,
        absentees,
      })
    );
    setReportModalOpen(true);
  }

  const selectedClass = useMemo(
    () => classes.find((c) => c.class_id === selectedClassId) ?? null,
    [classes, selectedClassId]
  );

  const liveCounts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let half_day = 0;
    let leave = 0;
    let unmarked = 0;

    for (const r of rows) {
      const st = drafts[r.student_id]?.status ?? null;
      if (st === "present") present += 1;
      else if (st === "absent") absent += 1;
      else if (st === "late") late += 1;
      else if (st === "half_day") half_day += 1;
      else if (st === "leave") leave += 1;
      else unmarked += 1;
    }

    return {
      total: rows.length,
      present,
      absent,
      late,
      half_day,
      leave,
      unmarked,
    };
  }, [rows, drafts]);

  const savedAbsentees = useMemo(
    () => rows.filter((r) => r.status === "absent" && r.attendance_id),
    [rows]
  );

  const hasUnsavedAbsent = useMemo(
    () =>
      rows.some(
        (r) =>
          drafts[r.student_id]?.status === "absent" && r.status !== "absent"
      ),
    [rows, drafts]
  );

  function setRowStatus(studentId: string, status: StudentAttendanceStatus) {
    if (!canWrite) return;
    setDrafts((prev) => ({
      ...prev,
      [studentId]: {
        status,
        remarks: prev[studentId]?.remarks ?? "",
      },
    }));
    setIsDirty(true);
    setNotice(null);
  }

  function setRowRemarks(studentId: string, remarks: string) {
    if (!canWrite) return;
    setDrafts((prev) => ({
      ...prev,
      [studentId]: {
        status: prev[studentId]?.status ?? null,
        remarks,
      },
    }));
    setIsDirty(true);
    setNotice(null);
  }

  function handleMarkAllPresent() {
    if (!canWrite || rows.length === 0) return;
    setDrafts((prev) => {
      const next: Record<string, DraftRowState> = {};
      for (const r of rows) {
        next[r.student_id] = {
          status: "present",
          remarks: prev[r.student_id]?.remarks ?? "",
        };
      }
      return next;
    });
    setIsDirty(true);
    setNotice(null);
  }

  async function handleSave() {
    if (!canWrite || !selectedClassId) return;

    const payloadRecords = rows
      .map((r) => {
        const d = drafts[r.student_id];
        if (!d?.status) return null;
        return {
          student_id: r.student_id,
          status: d.status,
          remarks: d.remarks.trim() || null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (payloadRecords.length === 0) {
      setError(
        "Mark at least one student (or click Mark All Present) before saving."
      );
      return;
    }

    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const outcome = await submitWithOfflineQueue<{
        savedCount?: number;
        records?: {
          id: string;
          student_id: string;
          status: StudentAttendanceStatus;
          remarks: string | null;
          whatsapp_notified_at: string | null;
        }[];
      }>({
        schoolId: school.id,
        role: profile.role,
        module: "attendance",
        tableName: "student_attendance",
        action: "upsert",
        endpoint: "/api/school/attendance/students",
        method: "POST",
        body: {
          academic_session_id: activeSessionId,
          class_id: selectedClassId,
          attendance_date: selectedDate,
          records: payloadRecords,
        },
        optimisticAttendance: activeSessionId
          ? payloadRecords.map((rec) => ({
              id: `${activeSessionId}:${selectedDate}:${rec.student_id}`,
              school_id: school.id,
              academic_session_id: activeSessionId,
              class_id: selectedClassId,
              student_id: rec.student_id,
              attendance_date: selectedDate,
              status: rec.status,
              remarks: rec.remarks,
              is_locked: false,
              updated_at: new Date().toISOString(),
            }))
          : undefined,
      });

      if (outcome.mode === "error") {
        setError(outcome.error);
        return;
      }

      if (outcome.mode === "queued") {
        const draftMap = new Map(payloadRecords.map((r) => [r.student_id, r]));
        setRows((prev) =>
          prev.map((row) => {
            const rec = draftMap.get(row.student_id);
            if (!rec) return row;
            return { ...row, status: rec.status, remarks: rec.remarks };
          })
        );
        setIsDirty(false);
        setNotice(
          `Saved offline - will sync automatically (${payloadRecords.length} student(s)).`
        );
        return;
      }

      const data = outcome.data;
      const savedMap = new Map(
        (data.records ?? []).map((rec) => [rec.student_id, rec])
      );
      setRows((prev) =>
        prev.map((row) => {
          const rec = savedMap.get(row.student_id);
          if (!rec) return row;
          return {
            ...row,
            attendance_id: rec.id,
            status: rec.status,
            remarks: rec.remarks,
            whatsapp_notified_at: rec.whatsapp_notified_at,
          };
        })
      );
      setIsDirty(false);
      setNotice(
        `Saved attendance for ${data.savedCount ?? payloadRecords.length} student(s) in ${
          selectedClass ? `${selectedClass.name} - ${selectedClass.section}` : "class"
        }.`
      );
      // Refresh school-wide class marking strip quietly.
      void loadClassSummary(selectedDate);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error saving attendance."
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSendWhatsAppAlert(student: StudentAttendanceRow) {
    if (!student.attendance_id || !selectedClass) return;
    const url = buildAbsenteeWhatsAppUrl({
      phone: student.phone,
      schoolName: school.name,
      studentName: student.full_name,
      classLabel: `${selectedClass.name} - ${selectedClass.section}`,
      attendanceDate: selectedDate,
    });
    if (!url) {
      setError(`No valid 10-digit mobile number found for ${student.full_name}.`);
      return;
    }

    window.open(url, "_blank", "noopener,noreferrer");

    setNotifyingIds((prev) => {
      const next = new Set(prev);
      next.add(student.attendance_id!);
      return next;
    });
    try {
      const res = await fetch("/api/school/attendance/students/mark-notified", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attendance_ids: [student.attendance_id] }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        notifiedAt?: string;
        error?: string;
      };
      if (res.ok && data.notifiedAt) {
        setRows((prev) =>
          prev.map((r) =>
            r.attendance_id === student.attendance_id
              ? { ...r, whatsapp_notified_at: data.notifiedAt! }
              : r
          )
        );
      } else if (!res.ok) {
        setError(data.error || "Failed to record WhatsApp alert status.");
      }
    } finally {
      setNotifyingIds((prev) => {
        const next = new Set(prev);
        next.delete(student.attendance_id!);
        return next;
      });
    }
  }

  return (
    <div className="space-y-5">
      {/* Top Controls Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-3">
            <label
              htmlFor="att-date"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Attendance Date
            </label>
            <input
              id="att-date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>

          <div className="lg:col-span-4">
            <label
              htmlFor="att-class"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Class &amp; Section
            </label>
            <select
              id="att-class"
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              disabled={isLoadingClasses || classes.length === 0}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:opacity-60"
            >
              {isLoadingClasses ? (
                <option value="">Loading classes...</option>
              ) : classes.length === 0 ? (
                <option value="">No active classes</option>
              ) : (
                classes.map((c) => (
                  <option key={c.class_id} value={c.class_id}>
                    {c.name} - {c.section} ({c.total_students})
                    {c.is_marked ? " · Marked" : " · Pending"}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-5 lg:justify-end">
            {isAdmin && (
              <>
                <button
                  type="button"
                  disabled={isLocking || isLoadingRoster || !selectedClassId}
                  onClick={() => void handleToggleLock(!isLocked, false)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                    isLocked
                      ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {isLocking ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : isLocked ? (
                    <Unlock className="h-3.5 w-3.5" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" />
                  )}
                  <span>{isLocked ? "Unlock Class" : "Lock Class"}</span>
                </button>
                <button
                  type="button"
                  disabled={isLocking}
                  onClick={() => void handleToggleLock(!isLocked, true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  title="Freeze or unlock all classes for this date"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>{isLocked ? "Unlock All" : "Lock Date"}</span>
                </button>
              </>
            )}
            {canWrite ? (
              <>
                <button
                  type="button"
                  onClick={handleMarkAllPresent}
                  disabled={
                    isLoadingRoster ||
                    rows.length === 0 ||
                    (isLocked && !isAdmin)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50 sm:text-sm"
                >
                  <CheckCheck className="h-4 w-4" />
                  <span>Mark All Present</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={
                    isSaving ||
                    isLoadingRoster ||
                    rows.length === 0 ||
                    (isLocked && !isAdmin)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50 sm:text-sm"
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>{isSaving ? "Saving..." : "Save Attendance"}</span>
                </button>
              </>
            ) : (
              <span className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                Read-only view (School Admin / Teacher can mark &amp; notify)
              </span>
            )}
          </div>
        </div>

        {/* Collapsible Class Marking Status Strip */}
        {classes.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setStripOpen((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <span>
                Class Marking Status Strip{" "}
                {summaryTotals && (
                  <span className="ml-1 font-normal text-slate-500">
                    ({summaryTotals.classesMarked} / {summaryTotals.totalClasses}{" "}
                    marked · {summaryTotals.presentCount} P ·{" "}
                    {summaryTotals.absentCount} A)
                  </span>
                )}
              </span>
              {stripOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {stripOpen && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {classes.map((cls) => {
                  const active = cls.class_id === selectedClassId;
                  return (
                    <button
                      key={cls.class_id}
                      type="button"
                      onClick={() => setSelectedClassId(cls.class_id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition ring-1 ring-inset ${
                        active
                          ? "bg-[#0F172A] text-white ring-[#0F172A]"
                          : cls.is_marked
                            ? "bg-emerald-50 text-emerald-800 ring-emerald-200 hover:bg-emerald-100"
                            : "bg-amber-50 text-amber-800 ring-amber-200 hover:bg-amber-100"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          active
                            ? "bg-white"
                            : cls.is_marked
                              ? "bg-emerald-500"
                              : "bg-amber-500"
                        }`}
                      />
                      <span>
                        {cls.name}-{cls.section}
                      </span>
                      {cls.is_locked ? (
                        <Lock
                          className={`h-3 w-3 ${
                            active ? "text-amber-300" : "text-amber-600"
                          }`}
                        />
                      ) : cls.is_marked ? (
                        <CheckCircle2
                          className={`h-3 w-3 ${
                            active ? "text-emerald-300" : "text-emerald-600"
                          }`}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Off-Day, Holiday & EOD Lock Banners */}
      {!isWorkingDay(selectedDate, settings?.working_days) && (
        <div className="flex items-start gap-2 rounded-xl border border-slate-300 bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          <span>
            Weekly Off-Day ({getWeekdayShortFromIsoDate(selectedDate)}) as configured in School Settings → Working Days.
          </span>
        </div>
      )}
      {holiday && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 sm:text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            School Holiday: <strong>{holiday.title}</strong> ({selectedDate}).{" "}
            {isAdmin
              ? "Admin override is enabled — you may still save attendance if needed."
              : "Teachers must confirm override to submit attendance."}
          </span>
        </div>
      )}
      {isLocked && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
          <span className="inline-flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-amber-600" />
            Attendance Frozen by Admin for this class &amp; date.
          </span>
          {isAdmin && (
            <button
              type="button"
              onClick={() => void handleToggleLock(false, false)}
              className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
            >
              Unlock
            </button>
          )}
        </div>
      )}

      {/* Live Counters Strip + Search + Hindi Report */}
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700">
            Total: {liveCounts.total}
          </span>
          <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800">
            Present: {liveCounts.present}
          </span>
          <span className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-800">
            Absent: {liveCounts.absent}
          </span>
          <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800">
            Late: {liveCounts.late}
          </span>
          <span className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 font-semibold text-orange-800">
            Half Day: {liveCounts.half_day}
          </span>
          <span className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 font-semibold text-sky-800">
            Leave: {liveCounts.leave}
          </span>
          {liveCounts.unmarked > 0 && (
            <span className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 font-semibold text-slate-600">
              Unmarked: {liveCounts.unmarked}
            </span>
          )}
          {isDirty && (
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
              Unsaved changes
            </span>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student / roll..."
                className="w-48 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs focus:border-slate-900 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleOpenHindiReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Hindi Report</span>
            </button>
          </div>
        </div>
      )}

      {/* Feedback banners */}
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

      {/* Absentee WhatsApp Panel */}
      {(savedAbsentees.length > 0 || hasUnsavedAbsent) && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 sm:p-5">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <WhatsAppIcon className="h-4 w-4 text-[#16A34A] dark:text-[#25D366]" />
              <h2 className="text-sm font-semibold text-rose-900">
                Absentee WhatsApp Alerts ({savedAbsentees.length} saved)
              </h2>
            </div>
            {hasUnsavedAbsent && (
              <span className="text-xs font-medium text-rose-700">
                Save attendance to unlock WhatsApp alerts for newly marked
                absentees.
              </span>
            )}
          </div>

          {savedAbsentees.length > 0 && (
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {savedAbsentees.map((st) => {
                const validPhone = formatTenDigitIndianPhone(st.phone);
                const isNotifying =
                  st.attendance_id !== null &&
                  notifyingIds.has(st.attendance_id);

                return (
                  <div
                    key={st.student_id}
                    className="flex flex-col justify-between gap-2.5 rounded-xl border border-rose-200 bg-white p-3 shadow-xs"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          {st.full_name}
                        </p>
                        {st.whatsapp_notified_at ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                            <CheckCircle2 className="h-3 w-3" />
                            Notified {formatNotifiedTimeIst(st.whatsapp_notified_at)}
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                            Pending
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        S/D of {st.father_name} ·{" "}
                        {validPhone ? `+91 ${validPhone}` : "No valid phone"}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={!canWrite || !validPhone || isNotifying}
                      onClick={() => void handleSendWhatsAppAlert(st)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#15803D] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isNotifying ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {st.whatsapp_notified_at
                          ? "Resend WhatsApp Alert"
                          : "Send WhatsApp Alert"}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Attendance Roster Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {isLoadingRoster || isLoadingClasses ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            <span>Loading student roster...</span>
          </div>
        ) : classes.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Users className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              No active classes found
            </p>
            <p className="text-xs text-slate-500">
              Add classes and enroll students first to mark attendance.
            </p>
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Users className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              No active students enrolled in this class
            </p>
            <p className="text-xs text-slate-500">
              Select another class or admit students into this section.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Roll</th>
                  <th className="px-4 py-3">Student &amp; Parent</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Remark (Optional)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredRows.map((student) => {
                  const draft = drafts[student.student_id] ?? {
                    status: null,
                    remarks: "",
                  };
                  return (
                    <tr
                      key={student.student_id}
                      className={
                        draft.status === "absent"
                          ? "bg-rose-50/40"
                          : "hover:bg-slate-50/80"
                      }
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-600">
                        {student.roll_no || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {student.full_name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {student.father_name} ·{" "}
                          <span className="font-mono">
                            {student.admission_no}
                          </span>
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div
                          className="flex flex-wrap gap-1.5"
                          role="group"
                          aria-label={`Attendance status for ${student.full_name}`}
                        >
                          {STATUS_OPTIONS.map((opt) => {
                            const active = draft.status === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={!canWrite}
                                title={opt.label}
                                onClick={() =>
                                  setRowStatus(student.student_id, opt.value)
                                }
                                className={`h-9 min-w-[40px] rounded-lg px-2.5 text-xs font-bold ring-1 ring-inset transition ${
                                  active
                                    ? opt.activeClass
                                    : "bg-slate-50 text-slate-600 ring-slate-200 hover:bg-slate-100 hover:text-slate-900"
                                } disabled:cursor-default disabled:opacity-80`}
                              >
                                {opt.short}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          disabled={!canWrite}
                          maxLength={250}
                          placeholder={
                            canWrite ? "Optional note..." : "—"
                          }
                          value={draft.remarks}
                          onChange={(e) =>
                            setRowRemarks(student.student_id, e.target.value)
                          }
                          className="w-full min-w-[150px] max-w-[240px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:opacity-70"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <HindiAttendanceReportModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        classLabel={
          selectedClass
            ? `${selectedClass.name} - ${selectedClass.section}`
            : "Class"
        }
        total={liveCounts.total}
        present={liveCounts.present}
        absent={liveCounts.absent}
        halfDay={liveCounts.half_day}
        leave={liveCounts.leave}
        late={liveCounts.late}
        reportText={reportText}
      />
    </div>
  );
}
