"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Copy,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatTime12h } from "@/lib/timetable/helpers";
import type {
  ExamDirectoryItem,
  ExamScheduleItem,
  ExamSchedulesResponse,
} from "@/types/exams";

interface ExamScheduleTabProps {
  exams: ExamDirectoryItem[];
  selectedExamId: string;
  onSelectExamId: (examId: string) => void;
  onEnterMarks: (examId: string, classId: string, scheduleId: string) => void;
  onScheduleChanged: () => void;
}

export function ExamScheduleTab({
  exams,
  selectedExamId,
  onSelectExamId,
  onEnterMarks,
  onScheduleChanged,
}: ExamScheduleTabProps) {
  const { profile } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const [classFilter, setClassFilter] = useState("");
  const [data, setData] = useState<ExamSchedulesResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add paper form
  const [showAddForm, setShowAddForm] = useState(false);
  const [paperForm, setPaperForm] = useState({
    subject_id: "",
    exam_date: "",
    start_time: "09:00",
    end_time: "12:00",
    room_no: "",
    max_theory_marks: "80",
    max_practical_marks: "20",
    passing_marks: "33",
    include_in_total: true,
    include_in_percentage: true,
    include_in_result: true,
  });
  const [isSaving, setIsSaving] = useState(false);

  // Copy modal
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyTargets, setCopyTargets] = useState<string[]>([]);
  const [isCopying, setIsCopying] = useState(false);

  const loadSchedules = useCallback(async () => {
    if (!selectedExamId) {
      setData(null);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ examId: selectedExamId });
      if (classFilter) params.set("classId", classFilter);
      const res = await fetch(
        `/api/school/exams/schedules?${params.toString()}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as Partial<
        ExamSchedulesResponse & { error?: string }
      >;
      if (!res.ok || !json.schedules) {
        setError(json.error || "Failed to load exam schedule.");
        return;
      }
      setData(json as ExamSchedulesResponse);
      setClassFilter((prev) =>
        prev && json.classes!.some((c) => c.id === prev)
          ? prev
          : json.classes?.[0]?.id ?? ""
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsLoading(false);
    }
  }, [selectedExamId, classFilter]);

  useEffect(() => {
    void loadSchedules();
  }, [loadSchedules]);

  function applySubjectDefaults(subjectId: string) {
    const subj = data?.subjects.find((s) => s.id === subjectId);
    const hasPractical = subj?.has_practical ?? false;
    setPaperForm((f) => ({
      ...f,
      subject_id: subjectId,
      max_theory_marks: hasPractical ? "80" : "100",
      max_practical_marks: hasPractical ? "20" : "0",
      passing_marks: "33",
      include_in_total: subj?.include_in_total !== false,
      include_in_percentage: subj?.include_in_percentage !== false,
      include_in_result: subj?.include_in_result !== false,
    }));
  }

  function handleEditPaper(item: ExamScheduleItem) {
    setPaperForm({
      subject_id: item.subject_id,
      exam_date: item.exam_date ?? "",
      start_time: item.start_time ? item.start_time.slice(0, 5) : "",
      end_time: item.end_time ? item.end_time.slice(0, 5) : "",
      room_no: item.room_no ?? "",
      max_theory_marks: String(item.max_theory_marks),
      max_practical_marks: String(item.max_practical_marks),
      passing_marks: String(item.passing_marks),
      include_in_total: item.include_in_total !== false,
      include_in_percentage: item.include_in_percentage !== false,
      include_in_result: item.include_in_result !== false,
    });
    setShowAddForm(true);
  }

  async function handleSavePaper(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedExamId || !classFilter) return;
    setError(null);
    setNotice(null);
    setIsSaving(true);
    try {
      const res = await fetch("/api/school/exams/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exam_id: selectedExamId,
          class_id: classFilter,
          subject_id: paperForm.subject_id,
          exam_date: paperForm.exam_date || null,
          start_time: paperForm.start_time || null,
          end_time: paperForm.end_time || null,
          room_no: paperForm.room_no.trim() || null,
          max_theory_marks: Number(paperForm.max_theory_marks),
          max_practical_marks: Number(paperForm.max_practical_marks),
          passing_marks: Number(paperForm.passing_marks),
          include_in_total: paperForm.include_in_total,
          include_in_percentage: paperForm.include_in_percentage,
          include_in_result: paperForm.include_in_result,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || `Failed to save paper (HTTP ${res.status}).`);
        return;
      }
      setShowAddForm(false);
      setNotice("Subject paper saved to date sheet.");
      await loadSchedules();
      onScheduleChanged();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeletePaper(item: ExamScheduleItem) {
    if (!isAdmin) return;
    if (
      !window.confirm(
        `Remove "${item.subject_name}" from ${item.class_name} - ${item.class_section}? Any marks entered for this paper will be deleted.`
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/school/exams/schedules/${item.id}`, {
      method: "DELETE",
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(json.error || "Failed to remove subject paper.");
      return;
    }
    setNotice(`Removed ${item.subject_name}.`);
    await loadSchedules();
    onScheduleChanged();
  }

  function openCopyModal() {
    setCopyTargets(
      (data?.classes ?? [])
        .map((c) => c.id)
        .filter((id) => id !== classFilter)
    );
    setCopyOpen(true);
    setError(null);
  }

  async function handleCopy() {
    if (!selectedExamId || !classFilter || copyTargets.length === 0) return;
    setIsCopying(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/school/exams/schedules/copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exam_id: selectedExamId,
          source_class_id: classFilter,
          targetClassIds: copyTargets,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        copiedToClasses?: number;
        subjectsPerClass?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || "Failed to copy schedule.");
        return;
      }
      setCopyOpen(false);
      setNotice(
        `Copied ${json.subjectsPerClass ?? 0} subject paper(s) to ${
          json.copiedToClasses ?? 0
        } class(es).`
      );
      await loadSchedules();
      onScheduleChanged();
    } finally {
      setIsCopying(false);
    }
  }

  const classLabel = (() => {
    const c = data?.classes.find((x) => x.id === classFilter);
    return c ? `${c.name} - ${c.section}` : "Class";
  })();

  return (
    <div className="space-y-5">
      {/* Selector Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-4">
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Select Exam
            </label>
            <select
              value={selectedExamId}
              onChange={(e) => onSelectExamId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              {exams.length === 0 ? (
                <option value="">No exams available</option>
              ) : (
                exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Class &amp; Section
            </label>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              disabled={!data || data.classes.length === 0}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none disabled:opacity-60"
            >
              {(data?.classes ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - {c.section}
                </option>
              ))}
            </select>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-5 lg:justify-end">
              <button
                type="button"
                disabled={!data || data.schedules.length === 0}
                onClick={openCopyModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Schedule to Other Classes</span>
              </button>
              <button
                type="button"
                disabled={!selectedExamId || !classFilter || !data?.subjects.length}
                onClick={() => {
                  const firstSubj = data?.subjects[0]?.id ?? "";
                  applySubjectDefaults(firstSubj);
                  setShowAddForm((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>+ Add Subject Paper</span>
              </button>
            </div>
          )}
        </div>

        {/* Inline Add Subject Paper Form */}
        {showAddForm && isAdmin && data && (
          <form
            onSubmit={(e) => void handleSavePaper(e)}
            className="mt-4 space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wide text-indigo-900">
                Add / Update Paper for {classLabel}
              </p>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Subject
                </label>
                <select
                  required
                  value={paperForm.subject_id}
                  onChange={(e) => applySubjectDefaults(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium"
                >
                  {data.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.has_practical ? " (T+P)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Exam Date
                </label>
                <input
                  type="date"
                  value={paperForm.exam_date}
                  onChange={(e) =>
                    setPaperForm((f) => ({ ...f, exam_date: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Start
                  </label>
                  <input
                    type="time"
                    value={paperForm.start_time}
                    onChange={(e) =>
                      setPaperForm((f) => ({ ...f, start_time: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    End
                  </label>
                  <input
                    type="time"
                    value={paperForm.end_time}
                    onChange={(e) =>
                      setPaperForm((f) => ({ ...f, end_time: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Room (Optional)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={paperForm.room_no}
                  onChange={(e) =>
                    setPaperForm((f) => ({ ...f, room_no: e.target.value }))
                  }
                  placeholder="Hall A"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4 lg:items-end">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Max Theory Marks
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step="0.5"
                  required
                  value={paperForm.max_theory_marks}
                  onChange={(e) =>
                    setPaperForm((f) => ({
                      ...f,
                      max_theory_marks: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Max Practical Marks
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step="0.5"
                  required
                  value={paperForm.max_practical_marks}
                  onChange={(e) =>
                    setPaperForm((f) => ({
                      ...f,
                      max_practical_marks: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Passing Marks (of{" "}
                  {(Number(paperForm.max_theory_marks) || 0) +
                    (Number(paperForm.max_practical_marks) || 0)}
                  )
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  step="0.5"
                  required
                  value={paperForm.passing_marks}
                  onChange={(e) =>
                    setPaperForm((f) => ({
                      ...f,
                      passing_marks: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Paper</span>
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-indigo-100 bg-white/80 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={paperForm.include_in_total}
                    onChange={(e) =>
                      setPaperForm((f) => ({
                        ...f,
                        include_in_total: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                  />
                  <span>Include in Total</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={paperForm.include_in_percentage}
                    onChange={(e) =>
                      setPaperForm((f) => ({
                        ...f,
                        include_in_percentage: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
                  />
                  <span>Include in %</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={paperForm.include_in_result}
                    onChange={(e) =>
                      setPaperForm((f) => ({
                        ...f,
                        include_in_result: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                  />
                  <span>Include in Result</span>
                </label>
              </div>
              <span className="text-[11px] text-slate-400">
                Uncheck for co-scholastic / optional subjects
              </span>
            </div>
          </form>
        )}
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

      {/* Date Sheet Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {!selectedExamId ? (
          <div className="py-16 text-center text-sm text-slate-500">
            Create an exam in Tab 1 first.
          </div>
        ) : isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            <span>Loading date sheet...</span>
          </div>
        ) : !data || data.schedules.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <CalendarDays className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              No subject papers scheduled for {classLabel}
            </p>
            <p className="text-xs text-slate-500">
              Click &ldquo;+ Add Subject Paper&rdquo; to build this class&apos;s
              date sheet.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date &amp; Time</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Max Marks</th>
                  <th className="px-4 py-3">Passing</th>
                  <th className="px-4 py-3">Marks Progress</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {data.schedules.map((item) => {
                  const pct =
                    item.active_students_count > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (item.marks_entered_count /
                              item.active_students_count) *
                              100
                          )
                        )
                      : 0;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {item.exam_date
                            ? formatShortDate(item.exam_date)
                            : "Date TBD"}
                        </p>
                        <p className="font-mono text-xs text-slate-500">
                          {item.start_time
                            ? `${formatTime12h(item.start_time)}${
                                item.end_time
                                  ? ` – ${formatTime12h(item.end_time)}`
                                  : ""
                              }`
                            : "Time TBD"}
                          {item.room_no ? ` · Rm ${item.room_no}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        <div>
                          {item.subject_name}
                          {item.subject_code ? (
                            <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                              {item.subject_code}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1 text-[9px] font-bold">
                          {!item.include_in_total && (
                            <span className="rounded bg-slate-100 px-1 py-0.5 text-slate-500">
                              Excl. Total
                            </span>
                          )}
                          {!item.include_in_percentage && (
                            <span className="rounded bg-slate-100 px-1 py-0.5 text-slate-500">
                              Excl. %
                            </span>
                          )}
                          {!item.include_in_result && (
                            <span className="rounded bg-amber-50 px-1 py-0.5 text-amber-700">
                              Co-Scholastic
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                        {item.max_practical_marks > 0 ? (
                          <span>
                            {item.max_theory_marks} + {item.max_practical_marks}{" "}
                            = <strong>{item.max_total_marks}</strong>
                          </span>
                        ) : (
                          <strong>{item.max_total_marks}</strong>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {item.passing_marks}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full ${
                                pct >= 100
                                  ? "bg-emerald-500"
                                  : pct > 0
                                    ? "bg-indigo-500"
                                    : "bg-slate-300"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs font-medium text-slate-700">
                            {item.marks_entered_count} /{" "}
                            {item.active_students_count}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onEnterMarks(
                                item.exam_id,
                                item.class_id,
                                item.id
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                          >
                            <span>Enter Marks</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleEditPaper(item)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                title="Edit paper & flags"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeletePaper(item)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                title="Remove paper"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Copy Schedule Modal */}
      {copyOpen && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Copy {classLabel} Schedule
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
                Select target classes to copy all{" "}
                <strong>{data.schedules.length}</strong> subject paper(s) and
                their marks configuration.
              </p>
              <div className="grid max-h-60 grid-cols-2 gap-2 overflow-y-auto">
                {data.classes
                  .filter((c) => c.id !== classFilter)
                  .map((c) => {
                    const checked = copyTargets.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
                          checked
                            ? "border-indigo-500 bg-indigo-50 text-indigo-900"
                            : "border-slate-200 bg-white text-slate-700"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setCopyTargets((prev) =>
                              e.target.checked
                                ? [...prev, c.id]
                                : prev.filter((id) => id !== c.id)
                            )
                          }
                          className="h-3.5 w-3.5"
                        />
                        <span>
                          {c.name} - {c.section}
                        </span>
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
                  onClick={() => void handleCopy()}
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
    </div>
  );
}
