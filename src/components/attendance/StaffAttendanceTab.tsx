"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCheck,
  CheckCircle2,
  Loader2,
  MapPin,
  Save,
  Users,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { getTodayIstString } from "@/lib/attendance/format";
import type {
  StaffAttendanceGetResponse,
  StaffAttendanceRow,
  StaffAttendanceStatus,
} from "@/types/attendance";

const STAFF_STATUS_OPTIONS: {
  value: StaffAttendanceStatus;
  label: string;
  activeClass: string;
}[] = [
  {
    value: "present",
    label: "Present",
    activeClass: "bg-emerald-600 text-white ring-emerald-600 shadow-xs",
  },
  {
    value: "absent",
    label: "Absent",
    activeClass: "bg-rose-600 text-white ring-rose-600 shadow-xs",
  },
  {
    value: "late",
    label: "Late",
    activeClass: "bg-amber-500 text-white ring-amber-500 shadow-xs",
  },
  {
    value: "half_day",
    label: "Half Day",
    activeClass: "bg-orange-500 text-white ring-orange-500 shadow-xs",
  },
  {
    value: "on_leave",
    label: "On Leave",
    activeClass: "bg-sky-600 text-white ring-sky-600 shadow-xs",
  },
];

interface StaffDraftState {
  status: StaffAttendanceStatus | null;
  check_in_time: string;
  remarks: string;
}

function formatIstTime(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
      .format(new Date(iso))
      .toUpperCase();
  } catch {
    return "";
  }
}

export function StaffAttendanceTab() {
  const { activeSessionId, profile } = useSchoolContext();
  const canWrite = profile.role === "school_admin";

  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getTodayIstString()
  );
  const [rows, setRows] = useState<StaffAttendanceRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, StaffDraftState>>({});
  const [isDirty, setIsDirty] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStaff = useCallback(
    async (dateStr: string) => {
      setIsLoading(true);
      setError(null);
      setNotice(null);
      try {
        const params = new URLSearchParams({ date: dateStr });
        if (activeSessionId) params.set("sessionId", activeSessionId);
        const res = await fetch(
          `/api/school/attendance/staff?${params.toString()}`,
          { cache: "no-store" }
        );
        const data = (await res.json().catch(() => ({}))) as Partial<
          StaffAttendanceGetResponse & { error?: string }
        >;
        if (!res.ok || !data.staff) {
          setError(data.error || "Failed to load staff attendance.");
          return;
        }
        setRows(data.staff);
        const next: Record<string, StaffDraftState> = {};
        for (const t of data.staff) {
          next[t.teacher_id] = {
            status: t.status,
            check_in_time: t.check_in_time ?? "",
            remarks: t.remarks ?? "",
          };
        }
        setDrafts(next);
        setIsDirty(false);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Network error loading staff attendance."
        );
      } finally {
        setIsLoading(false);
      }
    },
    [activeSessionId]
  );

  useEffect(() => {
    void loadStaff(selectedDate);
  }, [selectedDate, loadStaff]);

  const counts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let half_day = 0;
    let on_leave = 0;
    let unmarked = 0;
    for (const r of rows) {
      const st = drafts[r.teacher_id]?.status ?? null;
      if (st === "present") present += 1;
      else if (st === "absent") absent += 1;
      else if (st === "late") late += 1;
      else if (st === "half_day") half_day += 1;
      else if (st === "on_leave") on_leave += 1;
      else unmarked += 1;
    }
    return {
      total: rows.length,
      present,
      absent,
      late,
      half_day,
      on_leave,
      unmarked,
    };
  }, [rows, drafts]);

  function updateDraft(
    teacherId: string,
    patch: Partial<StaffDraftState>
  ) {
    if (!canWrite) return;
    setDrafts((prev) => ({
      ...prev,
      [teacherId]: {
        status: prev[teacherId]?.status ?? null,
        check_in_time: prev[teacherId]?.check_in_time ?? "",
        remarks: prev[teacherId]?.remarks ?? "",
        ...patch,
      },
    }));
    setIsDirty(true);
    setNotice(null);
  }

  function handleMarkAllPresent() {
    if (!canWrite || rows.length === 0) return;
    setDrafts((prev) => {
      const next: Record<string, StaffDraftState> = {};
      for (const r of rows) {
        next[r.teacher_id] = {
          status: "present",
          check_in_time: prev[r.teacher_id]?.check_in_time ?? "",
          remarks: prev[r.teacher_id]?.remarks ?? "",
        };
      }
      return next;
    });
    setIsDirty(true);
    setNotice(null);
  }

  async function handleSave() {
    if (!canWrite) return;
    const records = rows
      .map((r) => {
        const d = drafts[r.teacher_id];
        if (!d?.status) return null;
        return {
          teacher_id: r.teacher_id,
          status: d.status,
          check_in_time: d.check_in_time.trim() || null,
          remarks: d.remarks.trim() || null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (records.length === 0) {
      setError(
        "Mark at least one staff member (or click Mark All Present) before saving."
      );
      return;
    }

    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/school/attendance/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          attendance_date: selectedDate,
          records,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        savedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(
          data.error || `Failed to save staff attendance (HTTP ${res.status}).`
        );
        return;
      }
      setIsDirty(false);
      setNotice(
        `Saved attendance for ${data.savedCount ?? records.length} staff member(s).`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error saving staff attendance."
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full sm:max-w-xs">
            <label
              htmlFor="staff-att-date"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Attendance Date
            </label>
            <input
              id="staff-att-date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canWrite ? (
              <>
                <button
                  type="button"
                  onClick={handleMarkAllPresent}
                  disabled={isLoading || rows.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50 sm:text-sm"
                >
                  <CheckCheck className="h-4 w-4" />
                  <span>Mark All Present</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={isSaving || isLoading || rows.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50 sm:text-sm"
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>{isSaving ? "Saving..." : "Save Staff Attendance"}</span>
                </button>
              </>
            ) : (
              <span className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                Read-only view (Only School Admin can save staff attendance)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Live Summary Pills */}
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800">
            Present: {counts.present} / {counts.total}
          </span>
          <span className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-800">
            Absent: {counts.absent}
          </span>
          <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800">
            Late: {counts.late}
          </span>
          <span className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 font-semibold text-orange-800">
            Half Day: {counts.half_day}
          </span>
          <span className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 font-semibold text-sky-800">
            On Leave: {counts.on_leave}
          </span>
          {counts.unmarked > 0 && (
            <span className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 font-semibold text-slate-600">
              Unmarked: {counts.unmarked}
            </span>
          )}
          {isDirty && (
            <span className="ml-auto rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
              Unsaved changes
            </span>
          )}
        </div>
      )}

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

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            <span>Loading teachers &amp; staff...</span>
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Users className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              No active teachers or staff found
            </p>
            <p className="text-xs text-slate-500">
              Add staff records in Teachers &amp; Staff first.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Staff Member</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Check-In</th>
                  <th className="px-4 py-3">Remark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {rows.map((member) => {
                  const draft = drafts[member.teacher_id] ?? {
                    status: null,
                    check_in_time: "",
                    remarks: "",
                  };
                  return (
                    <tr
                      key={member.teacher_id}
                      className={
                        draft.status === "absent" || draft.status === "on_leave"
                          ? "bg-amber-50/40"
                          : "hover:bg-slate-50/80"
                      }
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {member.full_name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {member.emp_code ? (
                            <span className="mr-1.5 font-mono text-slate-600">
                              {member.emp_code}
                            </span>
                          ) : null}
                          {member.designation || "Faculty"}
                        </p>
                        {member.self_check_in_at && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                              <MapPin className="h-2.5 w-2.5" />
                              GPS Verified • {member.self_check_in_distance_m ?? 0}m
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              IN {formatIstTime(member.self_check_in_at)}
                              {member.self_check_out_at
                                ? ` · OUT ${formatIstTime(member.self_check_out_at)}`
                                : ""}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {STAFF_STATUS_OPTIONS.map((opt) => {
                            const active = draft.status === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={!canWrite}
                                onClick={() =>
                                  updateDraft(member.teacher_id, {
                                    status: opt.value,
                                  })
                                }
                                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 ring-inset transition ${
                                  active
                                    ? opt.activeClass
                                    : "bg-slate-50 text-slate-600 ring-slate-200 hover:bg-slate-100 hover:text-slate-900"
                                } disabled:cursor-default disabled:opacity-80`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="time"
                          disabled={!canWrite}
                          value={draft.check_in_time}
                          onChange={(e) =>
                            updateDraft(member.teacher_id, {
                              check_in_time: e.target.value,
                            })
                          }
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:opacity-70"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          disabled={!canWrite}
                          maxLength={250}
                          placeholder={canWrite ? "Optional note..." : "—"}
                          value={draft.remarks}
                          onChange={(e) =>
                            updateDraft(member.teacher_id, {
                              remarks: e.target.value,
                            })
                          }
                          className="w-full min-w-[140px] max-w-[220px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:opacity-70"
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
    </div>
  );
}
