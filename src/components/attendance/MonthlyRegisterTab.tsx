"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Download,
  Loader2,
  Users,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import {
  formatStudentStatusCode,
  getCurrentIstMonth,
} from "@/lib/attendance/format";
import type {
  AttendanceRegisterResponse,
  AttendanceSummaryResponse,
  ClassAttendanceSummaryItem,
  StudentAttendanceStatus,
} from "@/types/attendance";

function getChipClass(status: StudentAttendanceStatus | undefined): string {
  switch (status) {
    case "present":
      return "bg-emerald-100 text-emerald-800";
    case "absent":
      return "bg-rose-100 text-rose-800 font-bold";
    case "late":
      return "bg-amber-100 text-amber-800";
    case "half_day":
      return "bg-orange-100 text-orange-800";
    case "leave":
      return "bg-sky-100 text-sky-800";
    default:
      return "text-slate-300";
  }
}

export function MonthlyRegisterTab() {
  const { activeSessionId } = useSchoolContext();
  const [classes, setClasses] = useState<ClassAttendanceSummaryItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [month, setMonth] = useState(() => getCurrentIstMonth());

  const [registerData, setRegisterData] =
    useState<AttendanceRegisterResponse | null>(null);
  const [isLoadingClasses, setIsLoadingClasses] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadClasses = useCallback(async () => {
    setIsLoadingClasses(true);
    try {
      const qs = activeSessionId
        ? `?sessionId=${encodeURIComponent(activeSessionId)}`
        : "";
      const res = await fetch(`/api/school/attendance/summary${qs}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as Partial<
        AttendanceSummaryResponse & { error?: string }
      >;
      if (!res.ok || !data.classes) {
        setError(data.error || "Failed to load classes.");
        return;
      }
      setClasses(data.classes);
      setSelectedClassId((prev) =>
        prev && data.classes!.some((c) => c.class_id === prev)
          ? prev
          : data.classes![0]?.class_id ?? ""
      );
    } finally {
      setIsLoadingClasses(false);
    }
  }, [activeSessionId]);

  const loadRegister = useCallback(
    async (classId: string, monthVal: string) => {
      if (!classId || !monthVal) return;
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ classId, month: monthVal });
        if (activeSessionId) params.set("sessionId", activeSessionId);
        const res = await fetch(
          `/api/school/attendance/register?${params.toString()}`,
          { cache: "no-store" }
        );
        const data = (await res.json().catch(() => ({}))) as Partial<
          AttendanceRegisterResponse & { error?: string }
        >;
        if (!res.ok || !data.students) {
          setError(data.error || "Failed to load monthly register.");
          return;
        }
        setRegisterData(data as AttendanceRegisterResponse);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Network error loading monthly register."
        );
      } finally {
        setIsLoading(false);
      }
    },
    [activeSessionId]
  );

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    if (selectedClassId && month) {
      void loadRegister(selectedClassId, month);
    }
  }, [selectedClassId, month, loadRegister]);

  const dayNumbers = useMemo(() => {
    const count = registerData?.daysInMonth ?? 31;
    return Array.from({ length: count }, (_, idx) => idx + 1);
  }, [registerData?.daysInMonth]);

  const recordedSet = useMemo(
    () => new Set(registerData?.recordedDates ?? []),
    [registerData?.recordedDates]
  );

  const lowAttendanceCount = useMemo(
    () =>
      (registerData?.students ?? []).filter(
        (s) => s.attendance_pct !== null && s.attendance_pct < 75
      ).length,
    [registerData?.students]
  );

  async function handleExportXlsx() {
    if (!registerData || registerData.students.length === 0) return;
    setIsExporting(true);
    setError(null);
    try {
      const XLSX = await import("xlsx");
      const exportRows = registerData.students.map((st) => {
        const row: Record<string, string | number> = {
          "Roll No": st.roll_no ?? "",
          "Admission No": st.admission_no,
          "Student Name": st.full_name,
        };
        for (const day of dayNumbers) {
          const dd = String(day).padStart(2, "0");
          const dateKey = `${registerData.month}-${dd}`;
          const status = st.records[dateKey];
          row[String(day)] = status ? formatStudentStatusCode(status) : "";
        }
        row["Present"] = st.present;
        row["Absent"] = st.absent;
        row["Late"] = st.late;
        row["Half Day"] = st.half_day;
        row["Leave"] = st.leave;
        row["Marked Days"] = st.marked_days;
        row["Attendance %"] =
          st.attendance_pct !== null ? `${st.attendance_pct}%` : "N/A";
        return row;
      });

      const ws = XLSX.utils.json_to_sheet(exportRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Attendance Register");
      const safeLabel = `${registerData.classItem.name}-${registerData.classItem.section}`
        .replace(/[^A-Za-z0-9-_]/g, "_");
      XLSX.writeFile(wb, `Attendance_${safeLabel}_${registerData.month}.xlsx`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export Excel.");
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-4">
            <label
              htmlFor="reg-class"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Class &amp; Section
            </label>
            <select
              id="reg-class"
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
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="reg-month"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Month
            </label>
            <input
              id="reg-month"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-5 lg:justify-end">
            {lowAttendanceCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-semibold text-rose-700">
                <AlertTriangle className="h-3.5 w-3.5" />
                {lowAttendanceCount} below 75%
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleExportXlsx()}
              disabled={
                isExporting ||
                isLoading ||
                !registerData ||
                registerData.students.length === 0
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50 sm:text-sm"
            >
              {isExporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Export Register (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-[11px] font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-emerald-100 text-emerald-800">
              P
            </span>
            Present
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-rose-100 text-rose-800">
              A
            </span>
            Absent
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-amber-100 text-amber-800">
              L
            </span>
            Late
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-5 w-6 items-center justify-center rounded bg-orange-100 text-orange-800">
              HD
            </span>
            Half Day (0.5)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-5 w-6 items-center justify-center rounded bg-sky-100 text-sky-800">
              LV
            </span>
            Leave
          </span>
          {registerData && (
            <span className="ml-auto font-medium text-slate-500">
              {registerData.recordedDates.length} day(s) recorded in{" "}
              {registerData.month}
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 sm:text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {isLoading || isLoadingClasses ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            <span>Loading monthly register...</span>
          </div>
        ) : !registerData || registerData.students.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Users className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              No active students for this class
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-max divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="sticky left-0 z-10 w-[52px] min-w-[52px] border-r border-slate-200 bg-slate-50 px-2.5 py-2.5 text-center">
                    Roll
                  </th>
                  <th className="sticky left-[52px] z-10 min-w-[160px] border-r border-slate-200 bg-slate-50 px-3 py-2.5">
                    Student
                  </th>
                  {dayNumbers.map((day) => {
                    const dateKey = `${registerData.month}-${String(day).padStart(
                      2,
                      "0"
                    )}`;
                    const recorded = recordedSet.has(dateKey);
                    return (
                      <th
                        key={day}
                        className={`px-1 py-2.5 text-center font-mono ${
                          recorded ? "text-slate-900" : "text-slate-300"
                        }`}
                      >
                        {day}
                      </th>
                    );
                  })}
                  <th className="border-l border-slate-200 px-2 py-2.5 text-center text-emerald-700">
                    P
                  </th>
                  <th className="px-2 py-2.5 text-center text-rose-700">A</th>
                  <th className="px-2 py-2.5 text-center text-amber-700">L</th>
                  <th className="px-2 py-2.5 text-center text-sky-700">LV</th>
                  <th className="px-3 py-2.5 text-center">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {registerData.students.map((st) => {
                  const isLow =
                    st.attendance_pct !== null && st.attendance_pct < 75;
                  return (
                    <tr
                      key={st.student_id}
                      className={isLow ? "bg-rose-50/40" : "hover:bg-slate-50"}
                    >
                      <td className="sticky left-0 z-10 w-[52px] min-w-[52px] border-r border-slate-200 bg-inherit px-2.5 py-2 text-center font-mono font-semibold text-slate-600">
                        {st.roll_no || "—"}
                      </td>
                      <td className="sticky left-[52px] z-10 max-w-[190px] truncate border-r border-slate-200 bg-inherit px-3 py-2 font-semibold text-slate-900">
                        {st.full_name}
                      </td>
                      {dayNumbers.map((day) => {
                        const dateKey = `${registerData.month}-${String(
                          day
                        ).padStart(2, "0")}`;
                        const status = st.records[dateKey];
                        return (
                          <td key={day} className="px-0.5 py-1.5 text-center">
                            <span
                              className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded px-0.5 text-[10px] ${getChipClass(
                                status
                              )}`}
                            >
                              {status ? formatStudentStatusCode(status) : "·"}
                            </span>
                          </td>
                        );
                      })}
                      <td className="border-l border-slate-200 px-2 py-2 text-center font-mono font-semibold text-emerald-700">
                        {st.present}
                      </td>
                      <td className="px-2 py-2 text-center font-mono font-semibold text-rose-700">
                        {st.absent}
                      </td>
                      <td className="px-2 py-2 text-center font-mono font-semibold text-amber-700">
                        {st.late}
                      </td>
                      <td className="px-2 py-2 text-center font-mono font-semibold text-sky-700">
                        {st.leave}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {st.attendance_pct === null ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                              st.attendance_pct < 75
                                ? "bg-rose-100 text-rose-700 ring-1 ring-inset ring-rose-300"
                                : st.attendance_pct < 85
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {st.attendance_pct}%
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
