"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Loader2, Users } from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { DAY_OPTIONS, formatTime12h } from "@/lib/timetable/helpers";
import type {
  TimetableEntryItem,
  TimetableGetResponse,
} from "@/types/timetable";

interface TeacherWorkloadTabProps {
  refreshToken: number;
}

export function TeacherWorkloadTab({ refreshToken }: TeacherWorkloadTabProps) {
  const { activeSessionId } = useSchoolContext();
  const [data, setData] = useState<TimetableGetResponse | null>(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
      if (!res.ok || !json.teachers) {
        setError(json.error || "Failed to load teacher workload.");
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

  const teachingPeriods = useMemo(
    () => (data?.periods ?? []).filter((p) => !p.is_break && p.is_active),
    [data?.periods]
  );

  const workloadSummary = useMemo(() => {
    const counts = new Map<string, number>();
    const perDay = new Map<string, Map<number, number>>();
    for (const e of data?.entries ?? []) {
      counts.set(e.teacher_id, (counts.get(e.teacher_id) ?? 0) + 1);
      const dm = perDay.get(e.teacher_id) ?? new Map<number, number>();
      dm.set(e.day_of_week, (dm.get(e.day_of_week) ?? 0) + 1);
      perDay.set(e.teacher_id, dm);
    }
    return (data?.teachers ?? [])
      .map((t) => ({
        ...t,
        weeklyPeriods: counts.get(t.id) ?? 0,
        byDay: perDay.get(t.id) ?? new Map<number, number>(),
      }))
      .sort((a, b) => b.weeklyPeriods - a.weeklyPeriods);
  }, [data]);

  const selectedTeacherSchedule = useMemo(() => {
    if (selectedTeacherId === "all") return new Map<string, TimetableEntryItem>();
    const map = new Map<string, TimetableEntryItem>();
    for (const e of data?.entries ?? []) {
      if (e.teacher_id === selectedTeacherId) {
        map.set(`${e.day_of_week}||${e.period_id}`, e);
      }
    }
    return map;
  }, [data?.entries, selectedTeacherId]);

  const selectedTeacher = data?.teachers.find((t) => t.id === selectedTeacherId);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Teacher Workload &amp; Weekly Schedule
          </h2>
          <p className="text-xs text-slate-500">
            Inspect weekly lecture load across Mon–Sat or view one teacher&apos;s
            complete schedule.
          </p>
        </div>

        <select
          value={selectedTeacherId}
          onChange={(e) => setSelectedTeacherId(e.target.value)}
          className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
        >
          <option value="all">All Teachers Summary</option>
          {(data?.teachers ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {t.full_name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            <span>Loading workload...</span>
          </div>
        ) : !data || data.teachers.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Users className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              No active teachers found
            </p>
          </div>
        ) : selectedTeacherId === "all" ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Teacher</th>
                  {DAY_OPTIONS.map((d) => (
                    <th key={d.value} className="px-3 py-3 text-center">
                      {d.short}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-center">Total / Week</th>
                  <th className="px-4 py-3 text-right">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {workloadSummary.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {row.full_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {row.specialization || "Faculty"}
                      </p>
                    </td>
                    {DAY_OPTIONS.map((d) => (
                      <td
                        key={d.value}
                        className="px-3 py-3 text-center font-mono text-xs text-slate-600"
                      >
                        {row.byDay.get(d.value) ?? 0}
                      </td>
                    ))}
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${
                          row.weeklyPeriods >= 30
                            ? "bg-rose-100 text-rose-700"
                            : row.weeklyPeriods >= 20
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {row.weeklyPeriods}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedTeacherId(row.id)}
                        className="text-xs font-semibold text-indigo-700 hover:underline"
                      >
                        Schedule
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedTeacher?.full_name}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedTeacher?.specialization || "Faculty"} ·{" "}
                  {selectedTeacherSchedule.size} period(s) / week
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTeacherId("all")}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                ← Back to All Teachers
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-max divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="border-r border-slate-200 px-3 py-2.5 uppercase">
                      Day
                    </th>
                    {teachingPeriods.map((p) => (
                      <th
                        key={p.id}
                        className="min-w-[130px] border-r border-slate-200 px-3 py-2.5 text-center last:border-r-0"
                      >
                        <div className="font-bold text-slate-900">{p.name}</div>
                        <div className="font-mono text-[10px] font-medium text-slate-500">
                          {formatTime12h(p.start_time)}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {DAY_OPTIONS.map((d) => (
                    <tr key={d.value}>
                      <td className="border-r border-slate-200 bg-slate-50/60 px-3 py-3 font-semibold text-slate-800">
                        {d.label}
                      </td>
                      {teachingPeriods.map((p) => {
                        const entry = selectedTeacherSchedule.get(
                          `${d.value}||${p.id}`
                        );
                        return (
                          <td
                            key={p.id}
                            className="border-r border-slate-100 p-2 last:border-r-0"
                          >
                            {entry ? (
                              <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-2">
                                <p className="font-bold text-indigo-950">
                                  {entry.class_name} - {entry.class_section}
                                </p>
                                <p className="text-[11px] font-medium text-slate-600">
                                  {entry.subject_name}
                                </p>
                              </div>
                            ) : (
                              <div className="py-2 text-center text-[11px] text-slate-300">
                                Free
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
