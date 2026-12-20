"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  Save,
  Users,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import {
  evaluateStudentMarks,
  getGradeBadgeClass,
  roundMarks,
} from "@/lib/exams/grading";
import type {
  ExamDirectoryItem,
  ExamScheduleItem,
  ExamSchedulesResponse,
  MarksEntryGetResponse,
} from "@/types/exams";

interface DraftMarkRow {
  theory: string;
  practical: string;
  is_absent: boolean;
  remarks: string;
}

interface MarksEntryTabProps {
  exams: ExamDirectoryItem[];
  selectedExamId: string;
  onSelectExamId: (examId: string) => void;
  initialClassId?: string;
  initialScheduleId?: string;
  refreshToken: number;
  onMarksSaved: () => void;
}

export function MarksEntryTab({
  exams,
  selectedExamId,
  onSelectExamId,
  initialClassId = "",
  initialScheduleId = "",
  refreshToken,
  onMarksSaved,
}: MarksEntryTabProps) {
  const { profile } = useSchoolContext();
  const canAccessMarks =
    profile.role === "school_admin" || profile.role === "teacher";

  const [classes, setClasses] = useState<
    { id: string; name: string; section: string }[]
  >([]);
  const [schedules, setSchedules] = useState<ExamScheduleItem[]>([]);
  const [classId, setClassId] = useState(initialClassId);
  const [scheduleId, setScheduleId] = useState(initialScheduleId);

  const [marksData, setMarksData] = useState<MarksEntryGetResponse | null>(null);
  const [drafts, setDrafts] = useState<Record<string, DraftMarkRow>>({});
  const [isDirty, setIsDirty] = useState(false);

  const [isLoadingMeta, setIsLoadingMeta] = useState(false);
  const [isLoadingMarks, setIsLoadingMarks] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const theoryRefs = useRef<(HTMLInputElement | null)[]>([]);
  const practicalRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Apply external jumps from Date Sheet tab
  useEffect(() => {
    if (initialClassId) setClassId(initialClassId);
  }, [initialClassId]);
  useEffect(() => {
    if (initialScheduleId) setScheduleId(initialScheduleId);
  }, [initialScheduleId]);

  const loadSchedulesMeta = useCallback(async () => {
    if (!selectedExamId || !canAccessMarks) {
      setSchedules([]);
      setClasses([]);
      return;
    }
    setIsLoadingMeta(true);
    try {
      const res = await fetch(
        `/api/school/exams/schedules?examId=${encodeURIComponent(selectedExamId)}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as Partial<
        ExamSchedulesResponse & { error?: string }
      >;
      if (!res.ok || !json.schedules) {
        setError(json.error || "Failed to load exam subjects.");
        return;
      }
      setSchedules(json.schedules);
      setClasses(json.classes ?? []);
      setClassId((prev) =>
        prev && (json.classes ?? []).some((c) => c.id === prev)
          ? prev
          : json.classes?.[0]?.id ?? ""
      );
    } finally {
      setIsLoadingMeta(false);
    }
  }, [selectedExamId, canAccessMarks]);

  useEffect(() => {
    void loadSchedulesMeta();
  }, [loadSchedulesMeta, refreshToken]);

  const classSchedules = useMemo(
    () => schedules.filter((s) => s.class_id === classId),
    [schedules, classId]
  );

  useEffect(() => {
    setScheduleId((prev) =>
      prev && classSchedules.some((s) => s.id === prev)
        ? prev
        : classSchedules[0]?.id ?? ""
    );
  }, [classSchedules]);

  const loadMarks = useCallback(async () => {
    if (!scheduleId || !canAccessMarks) {
      setMarksData(null);
      setDrafts({});
      return;
    }
    setIsLoadingMarks(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/school/exams/marks?examScheduleId=${encodeURIComponent(scheduleId)}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as Partial<
        MarksEntryGetResponse & { error?: string }
      >;
      if (!res.ok || !json.schedule || !json.students) {
        setError(json.error || "Failed to load marks sheet.");
        return;
      }
      setMarksData(json as MarksEntryGetResponse);
      const nextDrafts: Record<string, DraftMarkRow> = {};
      for (const st of json.students) {
        nextDrafts[st.student_id] = {
          theory:
            st.theory_marks !== null && !st.is_absent
              ? String(st.theory_marks)
              : "",
          practical:
            st.practical_marks !== null && !st.is_absent
              ? String(st.practical_marks)
              : "",
          is_absent: st.is_absent,
          remarks: st.remarks ?? "",
        };
      }
      setDrafts(nextDrafts);
      setIsDirty(false);
    } finally {
      setIsLoadingMarks(false);
    }
  }, [scheduleId, canAccessMarks]);

  useEffect(() => {
    void loadMarks();
  }, [loadMarks]);

  const sched = marksData?.schedule ?? null;
  const hasPractical = (sched?.max_practical_marks ?? 0) > 0;
  const isTeacherLocked =
    sched?.exam_status === "published" && profile.role === "teacher";

  const validationErrors = useMemo(() => {
    const map: Record<string, { theory?: string; practical?: string }> = {};
    if (!sched || !marksData) return map;

    for (const st of marksData.students) {
      const d = drafts[st.student_id];
      if (!d || d.is_absent) continue;
      const err: { theory?: string; practical?: string } = {};
      if (d.theory.trim() !== "") {
        const val = Number(d.theory);
        if (!Number.isFinite(val) || val < 0 || val > sched.max_theory_marks) {
          err.theory = `0–${sched.max_theory_marks}`;
        }
      }
      if (hasPractical && d.practical.trim() !== "") {
        const val = Number(d.practical);
        if (
          !Number.isFinite(val) ||
          val < 0 ||
          val > sched.max_practical_marks
        ) {
          err.practical = `0–${sched.max_practical_marks}`;
        }
      }
      if (err.theory || err.practical) {
        map[st.student_id] = err;
      }
    }
    return map;
  }, [sched, marksData, drafts, hasPractical]);

  const hasValidationErrors = Object.keys(validationErrors).length > 0;

  const liveStats = useMemo(() => {
    if (!sched || !marksData) {
      return {
        entered: 0,
        total: 0,
        passed: 0,
        passPct: null as number | null,
        highest: null as number | null,
        avgPct: null as number | null,
      };
    }
    let entered = 0;
    let passed = 0;
    let highest: number | null = null;
    let pctSum = 0;
    let pctCount = 0;

    for (const st of marksData.students) {
      const d = drafts[st.student_id];
      if (!d) continue;
      const hasInput =
        d.is_absent || d.theory.trim() !== "" || d.practical.trim() !== "";
      if (!hasInput) continue;
      entered += 1;
      if (d.is_absent) continue;

      const tVal = Number(d.theory) || 0;
      const pVal = hasPractical ? Number(d.practical) || 0 : 0;
      const total = roundMarks(tVal + pVal);
      if (highest === null || total > highest) highest = total;
      const evalRes = evaluateStudentMarks({
        totalMarks: total,
        maxTotalMarks: sched.max_total_marks,
        passingMarks: sched.passing_marks,
        isAbsent: false,
      });
      if (evalRes.passed) passed += 1;
      pctSum += evalRes.percentage;
      pctCount += 1;
    }

    return {
      entered,
      total: marksData.students.length,
      passed,
      passPct: entered > 0 ? Math.round((passed / entered) * 100) : null,
      highest,
      avgPct: pctCount > 0 ? Math.round((pctSum / pctCount) * 10) / 10 : null,
    };
  }, [sched, marksData, drafts, hasPractical]);

  function updateDraft(studentId: string, patch: Partial<DraftMarkRow>) {
    if (isTeacherLocked) return;
    setDrafts((prev) => ({
      ...prev,
      [studentId]: {
        theory: prev[studentId]?.theory ?? "",
        practical: prev[studentId]?.practical ?? "",
        is_absent: prev[studentId]?.is_absent ?? false,
        remarks: prev[studentId]?.remarks ?? "",
        ...patch,
      },
    }));
    setIsDirty(true);
    setNotice(null);
  }

  function handleEnterKey(
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    col: "theory" | "practical"
  ) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const refs = col === "theory" ? theoryRefs.current : practicalRefs.current;
    for (let next = rowIdx + 1; next < refs.length; next++) {
      const el = refs[next];
      if (el && !el.disabled) {
        el.focus();
        el.select();
        break;
      }
    }
  }

  async function handleSave() {
    if (!sched || !marksData || isTeacherLocked || hasValidationErrors) return;

    const records = marksData.students
      .map((st) => {
        const d = drafts[st.student_id];
        if (!d) return null;
        const hasAny =
          d.is_absent ||
          d.theory.trim() !== "" ||
          (hasPractical && d.practical.trim() !== "");
        if (!hasAny) return null;
        return {
          student_id: st.student_id,
          theory_marks: d.is_absent
            ? 0
            : d.theory.trim() === ""
              ? 0
              : Number(d.theory),
          practical_marks: d.is_absent
            ? 0
            : hasPractical && d.practical.trim() !== ""
              ? Number(d.practical)
              : 0,
          is_absent: d.is_absent,
          remarks: d.remarks.trim() || null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (records.length === 0) {
      setError("Enter marks (or mark AB) for at least one student before saving.");
      return;
    }

    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/school/exams/marks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exam_schedule_id: sched.id,
          records,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        savedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || `Failed to save marks (HTTP ${res.status}).`);
        return;
      }
      setIsDirty(false);
      setNotice(
        `Saved marks for ${json.savedCount ?? records.length} student(s) in ${sched.subject_name}.`
      );
      onMarksSaved();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleExportXlsx() {
    if (!sched || !marksData || marksData.students.length === 0) return;
    setIsExporting(true);
    try {
      const XLSX = await import("xlsx");
      const rows = marksData.students.map((st) => {
        const d = drafts[st.student_id];
        const isAb = d?.is_absent ?? false;
        const hasAny =
          isAb ||
          (d?.theory.trim() ?? "") !== "" ||
          (hasPractical && (d?.practical.trim() ?? "") !== "");
        const tVal = isAb ? 0 : Number(d?.theory) || 0;
        const pVal = isAb ? 0 : hasPractical ? Number(d?.practical) || 0 : 0;
        const total = roundMarks(tVal + pVal);
        const evalRes = hasAny
          ? evaluateStudentMarks({
              totalMarks: total,
              maxTotalMarks: sched.max_total_marks,
              passingMarks: sched.passing_marks,
              isAbsent: isAb,
            })
          : null;

        const out: Record<string, string | number> = {
          "Roll No": st.roll_no ?? "",
          "Admission No": st.admission_no,
          "Student Name": st.full_name,
          Status: isAb ? "AB" : hasAny ? "Present" : "Pending",
          [`Theory (${sched.max_theory_marks})`]: isAb ? "AB" : d?.theory ?? "",
        };
        if (hasPractical) {
          out[`Practical (${sched.max_practical_marks})`] = isAb
            ? "AB"
            : d?.practical ?? "";
        }
        out[`Total (${sched.max_total_marks})`] = isAb ? "AB" : hasAny ? total : "";
        out["Grade"] = evalRes ? evalRes.label : "";
        out["Result"] = evalRes ? (evalRes.passed ? "Pass" : "Fail") : "";
        out["Remarks"] = d?.remarks ?? "";
        return out;
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Marks Sheet");
      const safe = `${sched.exam_name}_${sched.class_name}-${sched.class_section}_${sched.subject_name}`
        .replace(/[^A-Za-z0-9-_]/g, "_");
      XLSX.writeFile(wb, `Marks_${safe}.xlsx`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export Excel.");
    } finally {
      setIsExporting(false);
    }
  }

  if (!canAccessMarks) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div>
          <p className="text-sm font-semibold">Marks Entry Restricted</p>
          <p className="mt-1 text-xs text-amber-800">
            Only School Admin and Teacher accounts can view or enter exam marks.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Selector Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Exam
            </label>
            <select
              value={selectedExamId}
              onChange={(e) => onSelectExamId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              {exams.length === 0 ? (
                <option value="">No exams</option>
              ) : (
                exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Class
            </label>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              disabled={isLoadingMeta || classes.length === 0}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none disabled:opacity-60"
            >
              {classes.length === 0 ? (
                <option value="">No classes</option>
              ) : (
                classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} - {c.section}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Subject Paper
            </label>
            <select
              value={scheduleId}
              onChange={(e) => setScheduleId(e.target.value)}
              disabled={isLoadingMeta || classSchedules.length === 0}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none disabled:opacity-60"
            >
              {classSchedules.length === 0 ? (
                <option value="">No papers scheduled</option>
              ) : (
                classSchedules.map((cs) => (
                  <option key={cs.id} value={cs.id}>
                    {cs.subject_name} (Max {cs.max_total_marks})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {/* Paper Metadata & Actions */}
        {sched && (
          <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-800">
                Max Theory: <strong className="font-mono">{sched.max_theory_marks}</strong>
              </span>
              {hasPractical && (
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-800">
                  Max Practical:{" "}
                  <strong className="font-mono">{sched.max_practical_marks}</strong>
                </span>
              )}
              <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                Passing: <strong className="font-mono">{sched.passing_marks}</strong>
              </span>
              <span className="h-4 w-px bg-slate-200" />
              <span className="text-slate-600">
                Entered:{" "}
                <strong className="font-mono text-slate-900">
                  {liveStats.entered}/{liveStats.total}
                </strong>
              </span>
              <span className="text-slate-600">
                Pass %:{" "}
                <strong className="font-mono text-emerald-700">
                  {liveStats.passPct !== null ? `${liveStats.passPct}%` : "—"}
                </strong>
              </span>
              <span className="text-slate-600">
                Highest:{" "}
                <strong className="font-mono text-indigo-700">
                  {liveStats.highest !== null ? liveStats.highest : "—"}
                </strong>
              </span>
              <span className="text-slate-600">
                Avg %:{" "}
                <strong className="font-mono text-slate-900">
                  {liveStats.avgPct !== null ? `${liveStats.avgPct}%` : "—"}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isDirty && !isTeacherLocked && (
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                  Unsaved changes
                </span>
              )}
              <button
                type="button"
                disabled={isExporting || !marksData || marksData.students.length === 0}
                onClick={() => void handleExportXlsx()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {isExporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>Export Marks Sheet (.xlsx)</span>
              </button>
              <button
                type="button"
                disabled={
                  isSaving ||
                  isTeacherLocked ||
                  hasValidationErrors ||
                  !marksData ||
                  marksData.students.length === 0
                }
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 sm:text-sm"
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>{isSaving ? "Saving..." : "Save All Marks"}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {isTeacherLocked && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 sm:text-sm">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            Results are published and locked. Contact School Admin to re-open
            marks entry.
          </span>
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

      {/* Spreadsheet Grid */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {isLoadingMarks || isLoadingMeta ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            <span>Loading marks grid...</span>
          </div>
        ) : !sched ? (
          <div className="py-16 text-center text-sm text-slate-500">
            Schedule subject papers for this exam and class first.
          </div>
        ) : !marksData || marksData.students.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Users className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              No active students enrolled in this class
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-3">Roll</th>
                  <th className="px-3 py-3">Student</th>
                  <th className="px-3 py-3 text-center">Absent</th>
                  <th className="px-3 py-3">
                    Theory (/{sched.max_theory_marks})
                  </th>
                  {hasPractical && (
                    <th className="px-3 py-3">
                      Practical (/{sched.max_practical_marks})
                    </th>
                  )}
                  <th className="px-3 py-3 text-center">
                    Total (/{sched.max_total_marks})
                  </th>
                  <th className="px-3 py-3 text-center">Grade</th>
                  <th className="px-3 py-3 text-center">Result</th>
                  <th className="px-3 py-3">Remark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {marksData.students.map((st, idx) => {
                  const d = drafts[st.student_id] ?? {
                    theory: "",
                    practical: "",
                    is_absent: false,
                    remarks: "",
                  };
                  const vErr = validationErrors[st.student_id];
                  const hasInput =
                    d.is_absent ||
                    d.theory.trim() !== "" ||
                    (hasPractical && d.practical.trim() !== "");
                  const tNum = Number(d.theory) || 0;
                  const pNum = hasPractical ? Number(d.practical) || 0 : 0;
                  const total = roundMarks(tNum + pNum);
                  const evalRes =
                    hasInput && !vErr
                      ? evaluateStudentMarks({
                          totalMarks: total,
                          maxTotalMarks: sched.max_total_marks,
                          passingMarks: sched.passing_marks,
                          isAbsent: d.is_absent,
                        })
                      : null;

                  return (
                    <tr
                      key={st.student_id}
                      className={
                        d.is_absent
                          ? "bg-rose-50/40"
                          : vErr
                            ? "bg-amber-50/40"
                            : "hover:bg-slate-50/70"
                      }
                    >
                      <td className="px-3 py-2.5 font-mono text-xs font-semibold text-slate-600">
                        {st.roll_no || "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-slate-900">
                          {st.full_name}
                        </p>
                        <p className="font-mono text-[11px] text-slate-400">
                          {st.admission_no}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          disabled={isTeacherLocked}
                          onClick={() =>
                            updateDraft(st.student_id, {
                              is_absent: !d.is_absent,
                              ...(!d.is_absent
                                ? { theory: "", practical: "" }
                                : {}),
                            })
                          }
                          className={`rounded-lg px-2.5 py-1 text-xs font-bold ring-1 ring-inset transition ${
                            d.is_absent
                              ? "bg-rose-600 text-white ring-rose-600"
                              : "bg-slate-50 text-slate-500 ring-slate-200 hover:bg-slate-100"
                          } disabled:opacity-60`}
                        >
                          AB
                        </button>
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          ref={(el) => {
                            theoryRefs.current[idx] = el;
                          }}
                          type="number"
                          step="0.5"
                          min={0}
                          max={sched.max_theory_marks}
                          disabled={isTeacherLocked || d.is_absent}
                          value={d.theory}
                          onChange={(e) =>
                            updateDraft(st.student_id, {
                              theory: e.target.value,
                            })
                          }
                          onKeyDown={(e) => handleEnterKey(e, idx, "theory")}
                          placeholder="—"
                          className={`w-24 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-semibold focus:outline-none focus:ring-2 disabled:bg-slate-100 disabled:text-slate-400 ${
                            vErr?.theory
                              ? "border-rose-500 bg-rose-50 text-rose-800 focus:ring-rose-200"
                              : "border-slate-300 bg-white text-slate-900 focus:border-indigo-500 focus:ring-indigo-100"
                          }`}
                        />
                        {vErr?.theory && (
                          <p className="mt-0.5 text-[10px] font-semibold text-rose-600">
                            Max {vErr.theory}
                          </p>
                        )}
                      </td>
                      {hasPractical && (
                        <td className="px-3 py-2.5">
                          <input
                            ref={(el) => {
                              practicalRefs.current[idx] = el;
                            }}
                            type="number"
                            step="0.5"
                            min={0}
                            max={sched.max_practical_marks}
                            disabled={isTeacherLocked || d.is_absent}
                            value={d.practical}
                            onChange={(e) =>
                              updateDraft(st.student_id, {
                                practical: e.target.value,
                              })
                            }
                            onKeyDown={(e) =>
                              handleEnterKey(e, idx, "practical")
                            }
                            placeholder="—"
                            className={`w-24 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-semibold focus:outline-none focus:ring-2 disabled:bg-slate-100 disabled:text-slate-400 ${
                              vErr?.practical
                                ? "border-rose-500 bg-rose-50 text-rose-800 focus:ring-rose-200"
                                : "border-slate-300 bg-white text-slate-900 focus:border-indigo-500 focus:ring-indigo-100"
                            }`}
                          />
                          {vErr?.practical && (
                            <p className="mt-0.5 text-[10px] font-semibold text-rose-600">
                              Max {vErr.practical}
                            </p>
                          )}
                        </td>
                      )}
                      <td className="px-3 py-2.5 text-center font-mono text-xs font-bold text-slate-900">
                        {d.is_absent ? (
                          <span className="text-rose-600">AB</span>
                        ) : hasInput && !vErr ? (
                          total
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {evalRes ? (
                          <span
                            title={evalRes.label}
                            className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ring-1 ring-inset ${getGradeBadgeClass(
                              evalRes.code
                            )}`}
                          >
                            {d.is_absent ? "AB" : evalRes.code}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {evalRes ? (
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              evalRes.passed
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-rose-100 text-rose-700"
                            }`}
                          >
                            {d.is_absent
                              ? "Absent"
                              : evalRes.passed
                                ? "Pass"
                                : "Fail"}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="text"
                          disabled={isTeacherLocked}
                          maxLength={250}
                          value={d.remarks}
                          onChange={(e) =>
                            updateDraft(st.student_id, {
                              remarks: e.target.value,
                            })
                          }
                          placeholder="—"
                          className="w-full min-w-[120px] max-w-[180px] rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs focus:border-slate-900 focus:bg-white focus:outline-none disabled:opacity-60"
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

      {hasValidationErrors && (
        <p className="text-xs font-semibold text-rose-700">
          Fix highlighted out-of-range marks above before saving.
        </p>
      )}
    </div>
  );
}
