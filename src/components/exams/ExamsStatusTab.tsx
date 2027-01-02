"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardEdit,
  FileSpreadsheet,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Trophy,
  Undo2,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatShortDate } from "@/components/super-admin/helpers";
import { SkeletonBar } from "@/components/ui/AsyncStates";
import { ModalPortal } from "@/components/ui/ModalPortal";
import { evaluateExamPublishEligibility } from "@/lib/exams/publish-guard";
import {
  EXAM_TYPE_LABELS,
  EXAM_TYPES,
  formatExamStatusLabel,
  formatExamTypeLabel,
  type ExamDirectoryItem,
  type ExamStatus,
} from "@/types/exams";
import { ExamToppersModal } from "./ExamToppersModal";

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case "published":
      return "bg-emerald-100 text-emerald-800 ring-emerald-300";
    case "marks_entry":
      return "bg-indigo-100 text-indigo-800 ring-indigo-300";
    case "scheduled":
      return "bg-sky-100 text-sky-800 ring-sky-300";
    default:
      return "bg-slate-100 text-slate-700 ring-slate-300";
  }
}

interface ExamsStatusTabProps {
  exams: ExamDirectoryItem[];
  isLoading: boolean;
  onRefresh: () => Promise<void>;
  onJumpToSchedule: (examId: string) => void;
  onJumpToMarks: (examId: string) => void;
}

export function ExamsStatusTab({
  exams,
  isLoading,
  onRefresh,
  onJumpToSchedule,
  onJumpToMarks,
}: ExamsStatusTabProps) {
  const { activeSessionId, profile } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [publishConfirmExam, setPublishConfirmExam] =
    useState<ExamDirectoryItem | null>(null);
  const [toppersExam, setToppersExam] = useState<ExamDirectoryItem | null>(null);
  const [editing, setEditing] = useState<ExamDirectoryItem | null>(null);
  const [form, setForm] = useState({
    name: "",
    exam_type: "term",
    start_date: "",
    end_date: "",
    status: "draft" as ExamStatus,
    passing_percentage: "33",
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const totalPapers = exams.reduce((acc, e) => acc + e.scheduleCount, 0);
  const activeCount = exams.filter(
    (e) => e.status === "scheduled" || e.status === "marks_entry"
  ).length;
  const publishedCount = exams.filter((e) => e.status === "published").length;

  function openCreate() {
    setEditing(null);
    setForm({
      name: "",
      exam_type: "term",
      start_date: "",
      end_date: "",
      status: "draft",
      passing_percentage: "33",
    });
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(exam: ExamDirectoryItem) {
    setEditing(exam);
    setForm({
      name: exam.name,
      exam_type: exam.exam_type,
      start_date: exam.start_date ?? "",
      end_date: exam.end_date ?? "",
      status: (exam.status as ExamStatus) || "draft",
      passing_percentage: String(exam.passing_percentage ?? 33),
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setIsSaving(true);
    try {
      const payload = {
        ...(editing ? {} : { academic_session_id: activeSessionId }),
        name: form.name.trim(),
        exam_type: form.exam_type,
        start_date: form.start_date || null,
        end_date: form.end_date || null,
        status: form.status,
        passing_percentage: Number(form.passing_percentage) || 33,
      };
      const res = await fetch(
        editing ? `/api/school/exams/${editing.id}` : "/api/school/exams",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFormError(json.error || `Failed to save exam (HTTP ${res.status}).`);
        return;
      }
      setModalOpen(false);
      setNotice(editing ? "Exam updated." : "Exam created successfully.");
      await onRefresh();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleStatusChange(
    exam: ExamDirectoryItem,
    status: ExamStatus,
    confirmPartial = false
  ) {
    if (!isAdmin) return;
    if (status === "published" && !confirmPartial) {
      const eligibility = evaluateExamPublishEligibility({
        scheduleCount: exam.scheduleCount,
        marksSubmittedPapersCount: exam.marksSubmittedPapersCount,
      });
      if (!eligibility.canPublish) {
        setError(eligibility.reason);
        return;
      }
      if (eligibility.requiresConfirmation) {
        setPublishConfirmExam(exam);
        return;
      }
    }
    setBusyId(exam.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/school/exams/${exam.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          ...(confirmPartial ? { confirm_partial: true } : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        requiresConfirmation?: boolean;
      };
      if (!res.ok) {
        if (json.requiresConfirmation) {
          setPublishConfirmExam(exam);
          return;
        }
        setError(json.error || "Failed to update exam status.");
        return;
      }
      setPublishConfirmExam(null);
      setNotice(
        `"${exam.name}" status updated to ${formatExamStatusLabel(status)}.`
      );
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnpublish(exam: ExamDirectoryItem) {
    if (!isAdmin) return;
    if (
      !window.confirm(
        `Unpublish "${exam.name}" and revert it back to Marks Entry for urgent corrections? This action is logged in Audit Logs.`
      )
    ) {
      return;
    }
    setBusyId(exam.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/school/exams/${exam.id}/unpublish`, {
        method: "POST",
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to unpublish exam.");
        return;
      }
      setNotice(`"${exam.name}" unpublished and reverted to Marks Entry.`);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(exam: ExamDirectoryItem) {
    if (!isAdmin) return;
    const isDraft = exam.status === "draft";
    const msg = isDraft
      ? `Delete draft exam "${exam.name}"?`
      : `WARNING: "${exam.name}" is ${formatExamStatusLabel(
          exam.status
        )}. Deleting it will permanently remove ALL its schedules and entered marks. Continue?`;
    if (!window.confirm(msg)) return;

    setBusyId(exam.id);
    setError(null);
    setNotice(null);
    try {
      const qs = isDraft ? "" : "?confirm=true";
      const res = await fetch(`/api/school/exams/${exam.id}${qs}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to delete exam.");
        return;
      }
      setNotice(`Deleted exam "${exam.name}".`);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total Exams
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {isLoading ? <SkeletonBar className="h-7 w-12" /> : exams.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Scheduled / Marks Entry
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-indigo-700">
            {isLoading ? <SkeletonBar className="h-7 w-12" /> : activeCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Published Results
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {isLoading ? <SkeletonBar className="h-7 w-12" /> : publishedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Scheduled Subject Papers
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {isLoading ? <SkeletonBar className="h-7 w-12" /> : totalPapers}
          </p>
        </div>
      </div>

      {/* Header bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Exams &amp; Result Workflow
          </h2>
          <p className="text-xs text-slate-500">
            Create exams, move through Draft → Scheduled → Marks Entry →
            Published. Published exams lock teacher edits.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>+ Create Exam</span>
          </button>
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

      {/* Exams list */}
      {isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
          <span>Loading exams...</span>
        </div>
      ) : exams.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <CalendarDays className="mx-auto h-9 w-9 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-700">
            No exams created in this session yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Create your first Unit Test, Half Yearly, or Annual Exam to start
            scheduling papers.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {exams.map((exam) => {
            const busy = busyId === exam.id;
            const isPublished = exam.status === "published";
            return (
              <div
                key={exam.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">
                          {exam.name}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ring-inset ${getStatusBadgeClass(
                            exam.status
                          )}`}
                        >
                          {isPublished && <Lock className="h-3 w-3" />}
                          {formatExamStatusLabel(exam.status)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatExamTypeLabel(exam.exam_type)}
                        {exam.start_date
                          ? ` · ${formatShortDate(exam.start_date)}${
                              exam.end_date
                                ? ` to ${formatShortDate(exam.end_date)}`
                                : ""
                            }`
                          : " · Dates not set"}
                      </p>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(exam)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          title="Edit exam"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(exam)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                          title="Delete exam"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-4 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
                    <span className="text-slate-500">
                      Scheduled Papers:{" "}
                      <strong className="font-mono text-slate-900">
                        {exam.scheduleCount}
                      </strong>
                    </span>
                    <span className="h-4 w-px bg-slate-200" />
                    <span className="text-slate-500">
                      Papers with Marks:{" "}
                      <strong className="font-mono text-indigo-700">
                        {exam.marksSubmittedPapersCount} / {exam.scheduleCount}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onJumpToSchedule(exam.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <CalendarDays className="h-3.5 w-3.5" />
                      <span>Date Sheet</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToMarks(exam.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                    >
                      <ClipboardEdit className="h-3.5 w-3.5" />
                      <span>Marks</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setToppersExam(exam)}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                    >
                      <Trophy className="h-3.5 w-3.5" />
                      <span>Toppers</span>
                    </button>
                    {exam.scheduleCount > 0 && (
                      <Link
                        href={`/dashboard/exams/marksheet-print?examId=${encodeURIComponent(
                          exam.id
                        )}&allClasses=true`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        title="Print combined all-classes landscape marksheet PDF"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        <span>All Marksheets</span>
                      </Link>
                    )}
                  </div>

                  {isAdmin && (
                    <div className="flex flex-wrap gap-1.5">
                      {exam.status === "draft" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleStatusChange(exam, "scheduled")
                          }
                          className="rounded-lg bg-sky-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                        >
                          Mark Scheduled
                        </button>
                      )}
                      {exam.status === "scheduled" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleStatusChange(exam, "marks_entry")
                          }
                          className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          Open Marks Entry
                        </button>
                      )}
                      {exam.status === "marks_entry" && (() => {
                        const eligibility = evaluateExamPublishEligibility({
                          scheduleCount: exam.scheduleCount,
                          marksSubmittedPapersCount:
                            exam.marksSubmittedPapersCount,
                        });
                        return (
                          <button
                            type="button"
                            disabled={busy || !eligibility.canPublish}
                            title={eligibility.reason}
                            onClick={() =>
                              void handleStatusChange(exam, "published")
                            }
                            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                              eligibility.level === "warn"
                                ? "bg-amber-600 text-white hover:bg-amber-700"
                                : "bg-emerald-600 text-white hover:bg-emerald-700"
                            }`}
                          >
                            {eligibility.level === "warn"
                              ? `Publish (${exam.marksSubmittedPapersCount}/${exam.scheduleCount})`
                              : "Publish Results"}
                          </button>
                        );
                      })()}
                      {exam.status === "published" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUnpublish(exam)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                          <span>Unpublish</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Exam Modal */}
      <ModalPortal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        ariaLabel={editing ? "Edit Exam" : "Create New Exam"}
        maxWidthClass="max-w-md"
      >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-[#262626]">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? "Edit Exam" : "Create New Exam"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close exam dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="sidebar-scroll flex-1 space-y-4 overflow-y-auto p-5"
            >
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                  {formError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Exam Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={form.name}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, name: e.target.value }))
                  }
                  placeholder="e.g. Half Yearly Examination 2026-27"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Exam Type
                  </label>
                  <select
                    value={form.exam_type}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, exam_type: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  >
                    {EXAM_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {EXAM_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        status: e.target.value as ExamStatus,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  >
                    <option value="draft">Draft</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="marks_entry">Marks Entry</option>
                    <option
                      value="published"
                      disabled={
                        !editing ||
                        !evaluateExamPublishEligibility({
                          scheduleCount: editing.scheduleCount,
                          marksSubmittedPapersCount:
                            editing.marksSubmittedPapersCount,
                        }).canPublish
                      }
                    >
                      Published
                      {!editing
                        ? " (Enter marks first)"
                        : !evaluateExamPublishEligibility({
                              scheduleCount: editing.scheduleCount,
                              marksSubmittedPapersCount:
                                editing.marksSubmittedPapersCount,
                            }).canPublish
                          ? " (0 marks entered)"
                          : ""}
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Start Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={form.start_date}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, start_date: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    End Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={form.end_date}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, end_date: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Overall Passing Percentage (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={form.passing_percentage}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      passing_percentage: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Students must also pass every result-required subject paper.
                </p>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{editing ? "Save Changes" : "Create Exam"}</span>
                </button>
              </div>
            </form>
      </ModalPortal>

      {/* Partial Publish Confirmation Modal */}
      <ModalPortal
        open={Boolean(publishConfirmExam)}
        onClose={() => setPublishConfirmExam(null)}
        ariaLabel="Confirm Partial Exam Publish"
        maxWidthClass="max-w-md"
      >
        {publishConfirmExam && (() => {
          const info = evaluateExamPublishEligibility({
            scheduleCount: publishConfirmExam.scheduleCount,
            marksSubmittedPapersCount:
              publishConfirmExam.marksSubmittedPapersCount,
          });
          return (
            <>
              <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-[#262626]">
                <h3 className="text-base font-bold text-slate-900">
                  Publish Partial Results?
                </h3>
                <button
                  type="button"
                  onClick={() => setPublishConfirmExam(null)}
                  aria-label="Close publish confirmation"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="space-y-3 p-5 text-xs text-slate-700">
                <p>
                  <strong>{publishConfirmExam.name}</strong> has marks entered for{" "}
                  <strong className="font-mono text-indigo-700">
                    {info.marksSubmittedPapersCount} of {info.scheduleCount}
                  </strong>{" "}
                  scheduled papers.
                </p>
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-amber-900">
                  {info.missingPapersCount} paper(s) still have no marks entered.
                  Publishing now will lock teacher edits and show incomplete
                  subjects as blank until unpublished or corrected.
                </div>
              </div>
              <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 px-5 py-3 dark:border-[#262626]">
                <button
                  type="button"
                  onClick={() => setPublishConfirmExam(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyId === publishConfirmExam.id}
                  onClick={() =>
                    void handleStatusChange(
                      publishConfirmExam,
                      "published",
                      true
                    )
                  }
                  className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {busyId === publishConfirmExam.id
                    ? "Publishing..."
                    : `Publish (${info.marksSubmittedPapersCount}/${info.scheduleCount} Entered)`}
                </button>
              </div>
            </>
          );
        })()}
      </ModalPortal>
      <ExamToppersModal
        exam={toppersExam}
        open={Boolean(toppersExam)}
        onClose={() => setToppersExam(null)}
      />
    </div>
  );
}
