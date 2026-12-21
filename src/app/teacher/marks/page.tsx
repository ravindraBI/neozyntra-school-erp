"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Lock, Save } from "lucide-react";
import { useTeacherContext } from "@/components/teacher/TeacherAppShell";
import { getGradeFromPercentage } from "@/lib/exams/grading";
import { toTitleCase } from "@/lib/format/text";

interface ExamOpt {
  id: string;
  name: string;
  status: string;
}

interface SchedOpt {
  id: string;
  exam_id: string;
  class_id: string;
  class_label: string;
  subject_id: string;
  subject_name: string;
  max_theory_marks: number;
  max_practical_marks: number;
  passing_marks: number;
}

interface MarksRow {
  student_id: string;
  roll_no: string | null;
  full_name: string;
  theory_marks: number | null;
  practical_marks: number | null;
  is_absent: boolean;
}

export default function TeacherMarksPage() {
  const { refreshTick } = useTeacherContext();
  const [exams, setExams] = useState<ExamOpt[]>([]);
  const [schedules, setSchedules] = useState<SchedOpt[]>([]);
  const [examId, setExamId] = useState("");
  const [scheduleId, setScheduleId] = useState("");
  const [rows, setRows] = useState<MarksRow[]>([]);
  const [draft, setDraft] = useState<
    Record<string, { theory: string; practical: string; is_absent: boolean }>
  >({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const res = await fetch("/api/teacher/exams", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        exams?: ExamOpt[];
        schedules?: SchedOpt[];
      };
      if (cancelled) return;
      const ex = json.exams ?? [];
      const sc = json.schedules ?? [];
      setExams(ex);
      setSchedules(sc);
      const firstExam = ex[0]?.id ?? "";
      setExamId((prev) => (prev && ex.some((e) => e.id === prev) ? prev : firstExam));
      setLoading(false);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  const examSchedules = useMemo(
    () => schedules.filter((s) => s.exam_id === examId),
    [schedules, examId]
  );

  useEffect(() => {
    setScheduleId((prev) =>
      prev && examSchedules.some((s) => s.id === prev)
        ? prev
        : examSchedules[0]?.id ?? ""
    );
  }, [examSchedules]);

  const activeExam = exams.find((e) => e.id === examId);
  const activeSched = examSchedules.find((s) => s.id === scheduleId);
  const isLocked = activeExam?.status === "published";

  const loadMarks = useCallback(async () => {
    if (!scheduleId) {
      setRows([]);
      return;
    }
    setLoading(true);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch(
        `/api/school/exams/marks?examScheduleId=${encodeURIComponent(scheduleId)}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as {
        students?: MarksRow[];
        error?: string;
      };
      if (!res.ok || !json.students) {
        setError(json.error || "Failed to load marks sheet.");
        return;
      }
      setRows(json.students);
      const next: Record<
        string,
        { theory: string; practical: string; is_absent: boolean }
      > = {};
      for (const s of json.students) {
        next[s.student_id] = {
          theory: s.theory_marks !== null ? String(s.theory_marks) : "",
          practical: s.practical_marks !== null ? String(s.practical_marks) : "",
          is_absent: s.is_absent,
        };
      }
      setDraft(next);
    } finally {
      setLoading(false);
    }
  }, [scheduleId]);

  useEffect(() => {
    void loadMarks();
  }, [loadMarks]);

  async function handleSave() {
    if (!activeSched || isLocked) return;
    setError(null);
    setMsg(null);
    const maxTh = Number(activeSched.max_theory_marks);
    const maxPr = Number(activeSched.max_practical_marks);
    const records = rows.map((r) => {
      const d = draft[r.student_id] ?? { theory: "", practical: "", is_absent: false };
      if (d.is_absent) {
        return { student_id: r.student_id, theory_marks: 0, practical_marks: 0, is_absent: true };
      }
      const th = d.theory === "" ? 0 : Number(d.theory);
      const pr = d.practical === "" ? 0 : Number(d.practical);
      return {
        student_id: r.student_id,
        theory_marks: th,
        practical_marks: maxPr > 0 ? pr : 0,
        is_absent: false,
      };
    });

    for (const rec of records) {
      if (!rec.is_absent) {
        if (rec.theory_marks < 0 || rec.theory_marks > maxTh) {
          setError(`Theory marks must be between 0 and ${maxTh}.`);
          return;
        }
        if (maxPr > 0 && (rec.practical_marks < 0 || rec.practical_marks > maxPr)) {
          setError(`Practical marks must be between 0 and ${maxPr}.`);
          return;
        }
      }
    }

    setSaving(true);
    try {
      const res = await fetch("/api/school/exams/marks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exam_schedule_id: activeSched.id, records }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save marks.");
        return;
      }
      setMsg("Marks saved successfully!");
      await loadMarks();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold text-slate-900">Marks Entry</h1>
        <p className="text-xs text-slate-500">
          Assigned classes &amp; subjects only.
        </p>
      </div>

      <div className="erp-card space-y-2 rounded-2xl p-3">
        <select
          value={examId}
          onChange={(e) => setExamId(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
        >
          {exams.length === 0 ? (
            <option value="">No active exams</option>
          ) : (
            exams.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} ({e.status})
              </option>
            ))
          )}
        </select>
        <select
          value={scheduleId}
          onChange={(e) => setScheduleId(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
        >
          {examSchedules.length === 0 ? (
            <option value="">No assigned papers</option>
          ) : (
            examSchedules.map((s) => (
              <option key={s.id} value={s.id}>
                {s.class_label} — {s.subject_name} (Max {Number(s.max_theory_marks) + Number(s.max_practical_marks)})
              </option>
            ))
          )}
        </select>
      </div>

      {isLocked && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          <Lock className="h-4 w-4 shrink-0" />
          Results are published &amp; locked (read-only).
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      {msg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {msg}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12 text-xs text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading marks sheet...
        </div>
      ) : rows.length === 0 ? (
        <div className="erp-card rounded-2xl py-12 text-center text-xs text-slate-500">
          Select an exam paper to enter marks.
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((s) => {
            const d = draft[s.student_id] ?? { theory: "", practical: "", is_absent: false };
            const maxTh = Number(activeSched?.max_theory_marks ?? 0);
            const maxPr = Number(activeSched?.max_practical_marks ?? 0);
            const maxTot = maxTh + maxPr;
            const tot = d.is_absent
              ? 0
              : (Number(d.theory) || 0) + (maxPr > 0 ? Number(d.practical) || 0 : 0);
            const pct = maxTot > 0 ? (tot / maxTot) * 100 : 0;
            const grade = d.is_absent ? "AB" : getGradeFromPercentage(pct).code;
            const invalidTh = !d.is_absent && d.theory !== "" && (Number(d.theory) < 0 || Number(d.theory) > maxTh);
            const invalidPr = !d.is_absent && maxPr > 0 && d.practical !== "" && (Number(d.practical) < 0 || Number(d.practical) > maxPr);

            return (
              <div key={s.student_id} className="erp-card rounded-2xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="truncate text-xs font-bold text-slate-900">
                    {s.roll_no ? `#${s.roll_no} ` : ""}
                    {toTitleCase(s.full_name)}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-indigo-700">
                      {d.is_absent ? "AB" : `${tot}/${maxTot} · ${grade}`}
                    </span>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          [s.student_id]: { ...d, is_absent: !d.is_absent },
                        }))
                      }
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                        d.is_absent
                          ? "bg-rose-600 text-white"
                          : "border border-slate-200 text-slate-500"
                      }`}
                    >
                      AB
                    </button>
                  </div>
                </div>
                {!d.is_absent && (
                  <div className={`grid gap-2 ${maxPr > 0 ? "grid-cols-2" : "grid-cols-1"}`}>
                    <label className="text-[10px] font-semibold text-slate-500">
                      Theory (/{maxTh})
                      <input
                        type="number"
                        min={0}
                        max={maxTh}
                        disabled={isLocked}
                        value={d.theory}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            [s.student_id]: { ...d, theory: e.target.value },
                          }))
                        }
                        className={`mt-0.5 w-full rounded-xl border px-3 py-2 text-sm font-bold tabular-nums ${
                          invalidTh ? "border-rose-500 bg-rose-50" : "border-slate-200"
                        }`}
                      />
                    </label>
                    {maxPr > 0 && (
                      <label className="text-[10px] font-semibold text-slate-500">
                        Practical (/{maxPr})
                        <input
                          type="number"
                          min={0}
                          max={maxPr}
                          disabled={isLocked}
                          value={d.practical}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              [s.student_id]: { ...d, practical: e.target.value },
                            }))
                          }
                          className={`mt-0.5 w-full rounded-xl border px-3 py-2 text-sm font-bold tabular-nums ${
                            invalidPr ? "border-rose-500 bg-rose-50" : "border-slate-200"
                          }`}
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {!isLocked && (
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="nz-accent-btn inline-flex w-full items-center justify-center gap-1.5 rounded-2xl py-3 text-xs font-bold shadow-sm disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save All Marks
            </button>
          )}
        </div>
      )}
    </div>
  );
}
