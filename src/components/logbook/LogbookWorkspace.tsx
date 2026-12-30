"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { SkeletonBar } from "@/components/ui/AsyncStates";
import { formatShortDate } from "@/components/super-admin/helpers";
import { getTodayIstString } from "@/lib/attendance/format";
import { toTitleCase } from "@/lib/format/text";
import type {
  LogbookCompletionStatus,
  LogbookEntryItem,
  TeacherLogCompliance,
} from "@/types/sprint4c";

interface OptionItem {
  id: string;
  full_name?: string;
  name?: string;
  section?: string;
}

const COMPLETION_STYLE: Record<string, string> = {
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  partial: "bg-amber-50 text-amber-700 border-amber-200",
  pending: "bg-rose-50 text-rose-700 border-rose-200",
};

export function LogbookWorkspace() {
  const { activeSessionId, profile, school } = useSchoolContext();
  const canEdit =
    profile.role === "school_admin" || profile.role === "teacher";

  const [date, setDate] = useState(getTodayIstString());
  const [classFilter, setClassFilter] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("");

  const [entries, setEntries] = useState<LogbookEntryItem[]>([]);
  const [compliance, setCompliance] = useState<TeacherLogCompliance[]>([]);
  const [teachers, setTeachers] = useState<OptionItem[]>([]);
  const [classes, setClasses] = useState<OptionItem[]>([]);
  const [subjects, setSubjects] = useState<OptionItem[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    teacher_id: "",
    class_id: "",
    subject_id: "",
    period_no: "1",
    topic_taught: "",
    classwork: "",
    homework: "",
    completion_status: "completed" as LogbookCompletionStatus,
  });
  const [isSaving, setIsSaving] = useState(false);

  const loadLogbook = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("date", date);
      if (activeSessionId) params.set("sessionId", activeSessionId);
      if (classFilter) params.set("classId", classFilter);
      if (teacherFilter) params.set("teacherId", teacherFilter);

      const res = await fetch(`/api/school/logbook?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        entries?: LogbookEntryItem[];
        teacherLogStatus?: TeacherLogCompliance[];
        teachers?: OptionItem[];
        classes?: OptionItem[];
        subjects?: OptionItem[];
        error?: string;
      };
      if (!res.ok || !json.entries) {
        setError(json.error || "Failed to load teaching logbook.");
        return;
      }
      setEntries(json.entries);
      setCompliance(json.teacherLogStatus ?? []);
      if (json.teachers) setTeachers(json.teachers);
      if (json.classes) setClasses(json.classes);
      if (json.subjects) setSubjects(json.subjects);
    } finally {
      setIsLoading(false);
    }
  }, [date, activeSessionId, classFilter, teacherFilter]);

  useEffect(() => {
    void loadLogbook();
  }, [loadLogbook]);

  function openCreate() {
    setForm({
      teacher_id: teacherFilter || teachers[0]?.id || "",
      class_id: classFilter || classes[0]?.id || "",
      subject_id: subjects[0]?.id || "",
      period_no: "1",
      topic_taught: "",
      classwork: "",
      homework: "",
      completion_status: "completed",
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/school/logbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          log_date: date,
          period_no: form.period_no ? Number(form.period_no) : null,
          academic_session_id: activeSessionId,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save log entry.");
        return;
      }
      setNoticeMsg("Teaching log entry saved.");
      setModalOpen(false);
      await loadLogbook();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(entry: LogbookEntryItem) {
    if (!window.confirm(`Delete log entry "${entry.topic_taught}"?`)) return;
    const res = await fetch(`/api/school/logbook/${entry.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNoticeMsg("Entry deleted.");
      await loadLogbook();
    }
  }

  async function handleCopyDailyHomework() {
    if (entries.length === 0) return;
    const classLabel = classFilter
      ? classes
          .filter((c) => c.id === classFilter)
          .map((c) => `${c.name} - ${c.section}`)[0] ?? "Selected Class"
      : "All Filtered Classes";

    const lines = entries.map((e, i) => {
      const pfx = e.period_no ? `P${e.period_no} · ` : "";
      const hw = e.homework?.trim() || "No homework assigned";
      const cw = e.classwork?.trim() ? `\n   CW: ${e.classwork.trim()}` : "";
      return `${i + 1}. [${pfx}${e.class_label}] *${e.subject_name}* — ${e.topic_taught}${cw}\n   HW: ${hw}`;
    });

    const text = `📚 *${toTitleCase(school.name)} — Daily CW & Homework*\nClass: ${classLabel} | Date: ${formatShortDate(date)}\n\n${lines.join("\n\n")}\n\n— Thank you, School Office`;
    try {
      await navigator.clipboard.writeText(text);
      setNoticeMsg("Daily CW/HW summary copied — paste directly into WhatsApp group!");
    } catch {
      setError("Could not access clipboard.");
    }
  }

  async function handleExport() {
    if (entries.length === 0) return;
    const XLSX = await import("xlsx");
    const rows = entries.map((e) => ({
      Date: e.log_date,
      Period: e.period_no ?? "",
      Class: e.class_label,
      Subject: e.subject_name,
      Teacher: toTitleCase(e.teacher_name),
      "Topic Taught": e.topic_taught,
      Classwork: e.classwork ?? "",
      Homework: e.homework ?? "",
      Status: e.completion_status,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Teaching Logbook");
    XLSX.writeFile(wb, `teaching-logbook-${date}.xlsx`);
  }

  const loggedCount = compliance.filter((c) => c.has_logged).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Teaching Logbook (CW &amp; HW)
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Daily period-wise topics, classwork, homework &amp; teacher compliance tracker.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleCopyDailyHomework()}
            disabled={entries.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Daily Class Homework (WhatsApp)
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={entries.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export (.xlsx)
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Add Log Entry
            </button>
          )}
        </div>
      </div>

      {/* Feedback */}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {noticeMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* Teacher Compliance Strip */}
      {compliance.length > 0 && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="mb-2.5 flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Teacher Log Compliance · {formatShortDate(date)}
            </p>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold tabular-nums text-indigo-700">
              {loggedCount} / {compliance.length} Logged
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {compliance.map((t) => (
              <button
                key={t.teacher_id}
                type="button"
                onClick={() =>
                  setTeacherFilter((prev) =>
                    prev === t.teacher_id ? "" : t.teacher_id
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  teacherFilter === t.teacher_id
                    ? "ring-2 ring-indigo-400"
                    : ""
                } ${
                  t.has_logged
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    t.has_logged ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                {toTitleCase(t.full_name)}
                {t.has_logged && (
                  <span className="font-bold tabular-nums">({t.logged_count})</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:grid-cols-3">
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
        />
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="">All Classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} - {c.section}
            </option>
          ))}
        </select>
        <select
          value={teacherFilter}
          onChange={(e) => setTeacherFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="">All Teachers</option>
          {teachers.map((t) => (
            <option key={t.id} value={t.id}>
              {toTitleCase(t.full_name)}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        {isLoading ? (
          <div className="divide-y divide-[var(--border)] p-4" aria-busy="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-4 py-3">
                <SkeletonBar className="h-3.5 w-24" />
                <SkeletonBar className="h-3.5 w-36" />
                <SkeletonBar className="h-3.5 w-48" />
                <SkeletonBar className="h-6 w-20 rounded-full" />
              </div>
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            No logbook entries for {formatShortDate(date)}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Period / Class</th>
                  <th className="px-4 py-3">Subject / Teacher</th>
                  <th className="px-4 py-3">Topic Taught</th>
                  <th className="px-4 py-3">Classwork &amp; Homework</th>
                  <th className="px-4 py-3">Status</th>
                  {canEdit && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 align-top text-xs">
                      <span className="inline-flex rounded bg-slate-100 px-1.5 py-0.5 font-bold tabular-nums text-slate-700">
                        {e.period_no ? `Period ${e.period_no}` : "General"}
                      </span>
                      <p className="mt-1 font-semibold text-slate-900">
                        {e.class_label}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top text-xs">
                      <p className="font-semibold text-slate-900">
                        {e.subject_name}
                      </p>
                      <p className="text-slate-500">{toTitleCase(e.teacher_name)}</p>
                    </td>
                    <td className="px-4 py-3 align-top text-xs font-medium text-slate-800">
                      {e.topic_taught}
                    </td>
                    <td className="px-4 py-3 align-top text-xs space-y-1 max-w-sm">
                      {e.classwork && (
                        <p className="text-slate-600">
                          <span className="font-semibold text-slate-800">CW:</span>{" "}
                          {e.classwork}
                        </p>
                      )}
                      {e.homework && (
                        <p className="text-indigo-700">
                          <span className="font-semibold">HW:</span> {e.homework}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          COMPLETION_STYLE[e.completion_status] ??
                          COMPLETION_STYLE.completed
                        }`}
                      >
                        {e.completion_status}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 align-top text-right">
                        <button
                          type="button"
                          onClick={() => void handleDelete(e)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                Add Daily Log Entry ({formatShortDate(date)})
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Period No
                  <select
                    value={form.period_no}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, period_no: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>
                        Period {n}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Completion
                  <select
                    value={form.completion_status}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        completion_status: e.target.value as LogbookCompletionStatus,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  >
                    <option value="completed">Completed</option>
                    <option value="partial">Partial</option>
                    <option value="pending">Pending</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Teacher *
                  <select
                    required
                    value={form.teacher_id}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, teacher_id: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-normal"
                  >
                    <option value="">Select...</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {toTitleCase(t.full_name)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Class *
                  <select
                    required
                    value={form.class_id}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, class_id: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-normal"
                  >
                    <option value="">Select...</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} - {c.section}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Subject *
                  <select
                    required
                    value={form.subject_id}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, subject_id: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-normal"
                  >
                    <option value="">Select...</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Topic Taught *
                <input
                  required
                  value={form.topic_taught}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, topic_taught: e.target.value }))
                  }
                  placeholder="e.g., Fractions — Addition & Subtraction"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Classwork (CW)
                <textarea
                  rows={2}
                  value={form.classwork}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, classwork: e.target.value }))
                  }
                  placeholder="Exercise 3.1 Q1–Q5 solved on board"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Homework (HW)
                <textarea
                  rows={2}
                  value={form.homework}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, homework: e.target.value }))
                  }
                  placeholder="Complete Exercise 3.1 Q6–Q10 in notebook"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Log Entry
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
