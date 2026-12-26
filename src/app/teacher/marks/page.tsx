"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  Save,
  Search,
} from "lucide-react";
import {
  DEFAULT_CBSE_GRADING_SCALE,
  getGradeFromPercentage,
  isHalfMarkIncrement,
  type GradingScaleTier,
} from "@/lib/exams/grading";
import { toTitleCase } from "@/lib/format/text";
import type { MarksEntryGetResponse, MarksEntryRow } from "@/types/exams";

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
  include_in_total?: boolean | null;
  include_in_percentage?: boolean | null;
  include_in_result?: boolean | null;
}

interface DraftEntry {
  theory: string;
  practical: string;
  is_absent: boolean;
  remarks: string;
}

export default function TeacherMarksPage() {
  const [showPublished, setShowPublished] = useState(false);
  const [examId, setExamId] = useState("");
  const [scheduleId, setScheduleId] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [rows, setRows] = useState<MarksEntryRow[]>([]);
  const [gradingScale, setGradingScale] = useState<GradingScaleTier[]>(
    DEFAULT_CBSE_GRADING_SCALE
  );
  const [draft, setDraft] = useState<Record<string, DraftEntry>>({});
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const theoryRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const practicalRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const {
    data: examsMeta,
    isLoading: metaLoading,
    mutate: mutateExamsMeta,
  } = useSWR<{
    exams?: ExamOpt[];
    schedules?: SchedOpt[];
    classTeacherClassIds?: string[];
  }>("/api/teacher/exams");

  const allExams = useMemo(() => examsMeta?.exams ?? [], [examsMeta?.exams]);
  const visibleExams = useMemo(
    () =>
      showPublished
        ? allExams
        : allExams.filter((e) => e.status !== "published"),
    [allExams, showPublished]
  );
  const publishedCount = useMemo(
    () => allExams.filter((e) => e.status === "published").length,
    [allExams]
  );
  const schedules = useMemo(
    () => examsMeta?.schedules ?? [],
    [examsMeta?.schedules]
  );

  useEffect(() => {
    const firstExam = visibleExams[0]?.id ?? "";
    setExamId((prev) =>
      prev && visibleExams.some((e) => e.id === prev) ? prev : firstExam
    );
  }, [visibleExams]);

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

  const activeExam = allExams.find((e) => e.id === examId);
  const activeSched = examSchedules.find((s) => s.id === scheduleId);
  const isLocked = activeExam?.status === "published";

  const {
    data: marksData,
    error: marksErr,
    isLoading: marksLoading,
    mutate: mutateMarks,
  } = useSWR<MarksEntryGetResponse>(
    scheduleId
      ? `/api/school/exams/marks?examScheduleId=${encodeURIComponent(scheduleId)}`
      : null
  );

  const loading = (metaLoading && !examsMeta) || (marksLoading && !marksData);

  useEffect(() => {
    if (marksErr) {
      setError(
        marksErr instanceof Error
          ? marksErr.message
          : "Failed to load marks sheet."
      );
    }
  }, [marksErr]);

  useEffect(() => {
    if (!marksData?.students) {
      if (!scheduleId) setRows([]);
      return;
    }
    setRows(marksData.students);
    if (marksData.gradingScale?.length) {
      setGradingScale(marksData.gradingScale);
    }
    const next: Record<string, DraftEntry> = {};
    for (const s of marksData.students) {
      next[s.student_id] = {
        theory:
          s.theory_marks !== null && !s.is_absent ? String(s.theory_marks) : "",
        practical:
          s.practical_marks !== null && !s.is_absent
            ? String(s.practical_marks)
            : "",
        is_absent: s.is_absent,
        remarks: s.remarks ?? "",
      };
    }
    setDraft(next);
    setIsDirty(false);
  }, [marksData, scheduleId]);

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
      "You have unsaved marks changes. Discard changes and continue?"
    );
  }

  function handleExamChange(nextId: string) {
    if (nextId === examId) return;
    if (!confirmDiscardIfDirty()) return;
    setExamId(nextId);
    setError(null);
    setMsg(null);
    setSearchQuery("");
  }

  function handleScheduleChange(nextId: string) {
    if (nextId === scheduleId) return;
    if (!confirmDiscardIfDirty()) return;
    setScheduleId(nextId);
    setError(null);
    setMsg(null);
    setSearchQuery("");
  }

  function handleTogglePublished() {
    if (!confirmDiscardIfDirty()) return;
    setShowPublished((v) => !v);
    setError(null);
    setMsg(null);
  }

  async function handleRefreshScheme() {
    if (!confirmDiscardIfDirty()) return;
    setRefreshing(true);
    setError(null);
    setMsg(null);
    try {
      await mutateExamsMeta();
      if (scheduleId) await mutateMarks();
      setMsg("Marking scheme refreshed from Admin ERP.");
    } finally {
      setRefreshing(false);
    }
  }

  function updateEntry(studentId: string, patch: Partial<DraftEntry>) {
    if (isLocked) return;
    setDraft((prev) => ({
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
    setMsg(null);
  }

  const maxTh = Number(
    marksData?.schedule?.max_theory_marks ?? activeSched?.max_theory_marks ?? 0
  );
  const maxPr = Number(
    marksData?.schedule?.max_practical_marks ??
      activeSched?.max_practical_marks ??
      0
  );
  const maxTot = maxTh + maxPr;

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((s) =>
      `${s.full_name} ${s.roll_no ?? ""} ${s.admission_no ?? ""} ${s.scholar_no ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [rows, searchQuery]);

  // Enter Key Auto-Jump: Theory -> Practical -> Next Student's Theory (skipping absent/disabled)
  function handleEnterJump(
    e: React.KeyboardEvent<HTMLInputElement>,
    visibleIdx: number,
    field: "th" | "pr"
  ) {
    if (e.key !== "Enter") return;
    e.preventDefault();

    const focusAndScroll = (el: HTMLInputElement | null | undefined) => {
      if (!el || el.disabled) return false;
      el.focus();
      el.select();
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      return true;
    };

    const currentStudent = filteredRows[visibleIdx];
    if (field === "th" && maxPr > 0 && currentStudent) {
      if (focusAndScroll(practicalRefs.current[currentStudent.student_id])) {
        return;
      }
    }

    for (let next = visibleIdx + 1; next < filteredRows.length; next++) {
      const nextStu = filteredRows[next];
      if (!nextStu) continue;
      if (focusAndScroll(theoryRefs.current[nextStu.student_id])) return;
      if (
        maxPr > 0 &&
        focusAndScroll(practicalRefs.current[nextStu.student_id])
      ) {
        return;
      }
    }
  }

  // Live progress stats
  const progressStats = useMemo(() => {
    const total = rows.length;
    if (total === 0) return { entered: 0, total: 0, pct: 0, invalid: 0 };
    let entered = 0;
    let invalid = 0;
    for (const s of rows) {
      const d = draft[s.student_id];
      if (!d) continue;
      if (d.is_absent) {
        entered += 1;
        continue;
      }
      const hasTh = d.theory.trim() !== "";
      const hasPr = maxPr > 0 && d.practical.trim() !== "";
      if (!hasTh && !hasPr) continue;

      const thVal = hasTh ? Number(d.theory) : 0;
      const prVal = hasPr ? Number(d.practical) : 0;
      const badTh =
        hasTh &&
        (!Number.isFinite(thVal) ||
          thVal < 0 ||
          thVal > maxTh ||
          !isHalfMarkIncrement(thVal));
      const badPr =
        hasPr &&
        (!Number.isFinite(prVal) ||
          prVal < 0 ||
          prVal > maxPr ||
          !isHalfMarkIncrement(prVal));
      if (badTh || badPr) invalid += 1;
      else entered += 1;
    }
    return {
      entered,
      total,
      pct: Math.round((entered / total) * 100),
      invalid,
    };
  }, [rows, draft, maxTh, maxPr]);

  async function handleSave() {
    if (!activeSched || isLocked) return;
    setError(null);
    setMsg(null);

    if (progressStats.invalid > 0) {
      setError(
        `Please fix ${progressStats.invalid} invalid mark input(s) (0.5 increments, Theory 0–${maxTh}${maxPr > 0 ? `, Practical 0–${maxPr}` : ""}).`
      );
      return;
    }

    const records = rows
      .map((r) => {
        const d = draft[r.student_id];
        if (!d) return null;
        const hasAny =
          d.is_absent ||
          d.theory.trim() !== "" ||
          (maxPr > 0 && d.practical.trim() !== "");
        if (!hasAny) return null;
        if (d.is_absent) {
          return {
            student_id: r.student_id,
            theory_marks: 0,
            practical_marks: 0,
            is_absent: true,
            remarks: d.remarks.trim() || null,
          };
        }
        return {
          student_id: r.student_id,
          theory_marks: d.theory.trim() === "" ? 0 : Number(d.theory),
          practical_marks:
            maxPr > 0 && d.practical.trim() !== "" ? Number(d.practical) : 0,
          is_absent: false,
          remarks: d.remarks.trim() || null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (records.length === 0) {
      setError("Enter marks for at least one student before saving.");
      return;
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
      setIsDirty(false);
      setMsg(`Saved marks for ${records.length} student(s)!`);
      await mutateMarks();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Marks Entry
          </h1>
          <p className="text-xs text-slate-500">
            0.5 step · Press Enter to jump Th → Pr → Next student.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleRefreshScheme()}
          disabled={refreshing}
          className="erp-card inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:text-slate-200"
          title="Re-sync updated max marks & schedules"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
          />
          Refresh Scheme
        </button>
      </div>

      {/* Filter & Toggle Card */}
      <div className="erp-card space-y-2.5 rounded-2xl p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {showPublished
              ? `All Exams (${allExams.length})`
              : `Open Exams Only (${visibleExams.length})`}
          </span>
          {publishedCount > 0 && (
            <button
              type="button"
              onClick={handleTogglePublished}
              className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                showPublished
                  ? "bg-indigo-600 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              {showPublished
                ? "Hide Published Exams"
                : `Show Published (${publishedCount})`}
            </button>
          )}
        </div>

        <select
          value={examId}
          onChange={(e) => handleExamChange(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
        >
          {visibleExams.length === 0 ? (
            <option value="">
              {showPublished
                ? "No exams found"
                : "No open unpublished exams"}
            </option>
          ) : (
            visibleExams.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} ({e.status === "published" ? "Published · Read-Only" : e.status})
              </option>
            ))
          )}
        </select>

        <select
          value={scheduleId}
          onChange={(e) => handleScheduleChange(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
        >
          {examSchedules.length === 0 ? (
            <option value="">No assigned papers</option>
          ) : (
            examSchedules.map((s) => (
              <option key={s.id} value={s.id}>
                {s.class_label} — {s.subject_name} (Max{" "}
                {Number(s.max_theory_marks) + Number(s.max_practical_marks)})
              </option>
            ))
          )}
        </select>
      </div>

      {/* Published Read-Only Banner + Direct View Class Report Cards Link */}
      {isLocked && activeExam && activeSched && (
        <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-center gap-2 font-bold">
            <Lock className="h-4 w-4 shrink-0" />
            <span>Results are published &amp; locked (read-only).</span>
          </div>
          <Link
            href={`/teacher/report-cards?examId=${encodeURIComponent(
              activeExam.id
            )}&classId=${encodeURIComponent(activeSched.class_id)}`}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-amber-700"
          >
            <FileText className="h-3.5 w-3.5" />
            View Class Report Cards
          </Link>
        </div>
      )}

      {/* Live Entry Progress Bar */}
      {rows.length > 0 && (
        <div className="erp-card space-y-1.5 rounded-2xl p-3">
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span className="text-slate-600 dark:text-slate-300">
              Entry Progress:{" "}
              <span className="tabular-nums text-slate-900 dark:text-white">
                {progressStats.entered} / {progressStats.total} entered ·{" "}
                {progressStats.pct}%
              </span>
            </span>
            {isDirty && !isLocked && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                Unsaved
              </span>
            )}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                progressStats.pct >= 100
                  ? "bg-emerald-500"
                  : "bg-indigo-600"
              }`}
              style={{ width: `${progressStats.pct}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {msg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      {/* Student Search Bar */}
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

      {loading ? (
        <div className="flex items-center justify-center py-12 text-xs text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading marks sheet...
        </div>
      ) : rows.length === 0 ? (
        <div className="erp-card rounded-2xl py-12 text-center text-xs text-slate-500">
          Select an exam paper to enter marks.
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="erp-card rounded-2xl py-10 text-center text-xs text-slate-500">
          No students match &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredRows.map((s, visIdx) => {
            const d = draft[s.student_id] ?? {
              theory: "",
              practical: "",
              is_absent: false,
              remarks: "",
            };
            const hasInput =
              d.is_absent ||
              d.theory.trim() !== "" ||
              (maxPr > 0 && d.practical.trim() !== "");
            const thNum = d.theory.trim() === "" ? 0 : Number(d.theory);
            const prNum =
              maxPr > 0 && d.practical.trim() !== "" ? Number(d.practical) : 0;
            const tot = d.is_absent ? 0 : Math.round((thNum + prNum) * 100) / 100;
            const pct = maxTot > 0 ? (tot / maxTot) * 100 : 0;
            const grade = d.is_absent
              ? "AB"
              : hasInput
                ? getGradeFromPercentage(pct, gradingScale).code
                : "—";

            const invalidTh =
              !d.is_absent &&
              d.theory.trim() !== "" &&
              (!Number.isFinite(thNum) ||
                thNum < 0 ||
                thNum > maxTh ||
                !isHalfMarkIncrement(thNum));
            const invalidPr =
              !d.is_absent &&
              maxPr > 0 &&
              d.practical.trim() !== "" &&
              (!Number.isFinite(prNum) ||
                prNum < 0 ||
                prNum > maxPr ||
                !isHalfMarkIncrement(prNum));

            return (
              <div
                key={s.student_id}
                className={`erp-card space-y-2 rounded-2xl p-3 ${
                  d.is_absent
                    ? "border-l-4 border-l-rose-500 bg-rose-50/40 dark:bg-rose-950/20"
                    : hasInput && !invalidTh && !invalidPr
                      ? "border-l-4 border-l-emerald-500"
                      : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {s.roll_no ? `#${s.roll_no} ` : ""}
                        {toTitleCase(s.full_name)}
                      </p>
                      {s.is_moderated && (
                        <span
                          title={`Moderated by admin${s.original_marks !== null ? ` (Original: ${s.original_marks})` : ""}`}
                          className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800"
                        >
                          Mod
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[10px] text-slate-500">
                      Adm: {s.admission_no}
                      {s.scholar_no ? ` · Sch: ${s.scholar_no}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[10px] font-bold tabular-nums text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      {d.is_absent
                        ? "AB"
                        : hasInput
                          ? `${tot}/${maxTot} · ${grade}`
                          : "PENDING"}
                    </span>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        updateEntry(s.student_id, {
                          is_absent: !d.is_absent,
                          ...(!d.is_absent ? { theory: "", practical: "" } : {}),
                        })
                      }
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-bold transition ${
                        d.is_absent
                          ? "bg-rose-600 text-white"
                          : "border border-slate-200 text-slate-500 dark:border-slate-700"
                      }`}
                    >
                      AB
                    </button>
                  </div>
                </div>

                {!d.is_absent && (
                  <div
                    className={`grid gap-2 ${
                      maxPr > 0 ? "grid-cols-2" : "grid-cols-1"
                    }`}
                  >
                    <label className="text-[10px] font-semibold text-slate-500">
                      Theory (/{maxTh})
                      <input
                        ref={(el) => {
                          theoryRefs.current[s.student_id] = el;
                        }}
                        type="number"
                        step="0.5"
                        inputMode={isLocked ? "none" : "decimal"}
                        min={0}
                        max={maxTh}
                        disabled={isLocked}
                        readOnly={isLocked}
                        tabIndex={isLocked ? -1 : undefined}
                        value={d.theory}
                        onChange={(e) =>
                          updateEntry(s.student_id, { theory: e.target.value })
                        }
                        onKeyDown={(e) => handleEnterJump(e, visIdx, "th")}
                        placeholder={`0 – ${maxTh}`}
                        className={`mt-0.5 w-full rounded-xl border px-3 py-2 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 ${
                          isLocked
                            ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400"
                            : invalidTh
                              ? "border-rose-500 bg-rose-50 focus:ring-rose-200"
                              : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-100"
                        }`}
                      />
                      {invalidTh && (
                        <span className="mt-0.5 block text-[10px] font-semibold text-rose-600">
                          0–{maxTh} in 0.5 steps
                        </span>
                      )}
                    </label>
                    {maxPr > 0 && (
                      <label className="text-[10px] font-semibold text-slate-500">
                        Practical (/{maxPr})
                        <input
                          ref={(el) => {
                            practicalRefs.current[s.student_id] = el;
                          }}
                          type="number"
                          step="0.5"
                          inputMode={isLocked ? "none" : "decimal"}
                          min={0}
                          max={maxPr}
                          disabled={isLocked}
                          readOnly={isLocked}
                          tabIndex={isLocked ? -1 : undefined}
                          value={d.practical}
                          onChange={(e) =>
                            updateEntry(s.student_id, {
                              practical: e.target.value,
                            })
                          }
                          onKeyDown={(e) => handleEnterJump(e, visIdx, "pr")}
                          placeholder={`0 – ${maxPr}`}
                          className={`mt-0.5 w-full rounded-xl border px-3 py-2 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 ${
                            isLocked
                              ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400"
                              : invalidPr
                                ? "border-rose-500 bg-rose-50 focus:ring-rose-200"
                                : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-100"
                          }`}
                        />
                        {invalidPr && (
                          <span className="mt-0.5 block text-[10px] font-semibold text-rose-600">
                            0–{maxPr} in 0.5 steps
                          </span>
                        )}
                      </label>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  maxLength={250}
                  disabled={isLocked}
                  readOnly={isLocked}
                  tabIndex={isLocked ? -1 : undefined}
                  inputMode={isLocked ? "none" : "text"}
                  value={d.remarks}
                  onChange={(e) =>
                    updateEntry(s.student_id, { remarks: e.target.value })
                  }
                  placeholder={
                    isLocked
                      ? "Locked (published exam)"
                      : "Optional remark (e.g., Good, Needs practice)"
                  }
                  className={`w-full rounded-xl border px-3 py-1.5 text-[11px] placeholder:text-slate-400 focus:outline-none ${
                    isLocked
                      ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400"
                      : "border-slate-200 bg-slate-50 text-slate-700 focus:border-indigo-500 focus:bg-white"
                  }`}
                />
              </div>
            );
          })}

          {!isLocked && (
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || progressStats.invalid > 0}
              className="nz-accent-btn inline-flex w-full items-center justify-center gap-1.5 rounded-2xl py-3 text-xs font-bold shadow-sm disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save ({progressStats.entered}/{progressStats.total})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
