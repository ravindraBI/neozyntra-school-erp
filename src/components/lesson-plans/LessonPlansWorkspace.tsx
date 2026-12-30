"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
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
  LessonPlanItem,
  LessonPlanReviewStatus,
  LessonPlanStatus,
  LessonPlanType,
} from "@/types/sprint4c";

interface OptionItem {
  id: string;
  full_name?: string;
  name?: string;
  section?: string;
}

const NEXT_STATUS: Record<string, LessonPlanStatus> = {
  planned: "in_progress",
  in_progress: "completed",
  completed: "planned",
};

const STATUS_STYLE: Record<string, string> = {
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  in_progress: "bg-amber-50 text-amber-700 border-amber-200",
  planned: "bg-slate-100 text-slate-600 border-slate-200",
};

const STATUS_LABEL: Record<string, string> = {
  completed: "Completed",
  in_progress: "In Progress",
  planned: "Planned",
};

const REVIEW_STYLE: Record<string, string> = {
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  needs_revision: "bg-rose-50 text-rose-700 border-rose-200",
  pending: "bg-slate-100 text-slate-600 border-slate-200",
};

const REVIEW_LABEL: Record<string, string> = {
  approved: "Approved",
  needs_revision: "Needs Revision",
  pending: "Pending Review",
};

export function LessonPlansWorkspace() {
  const { activeSessionId, profile } = useSchoolContext();
  const canReview =
    profile.role === "school_admin" || profile.role === "supervisor";
  const canEdit =
    profile.role === "school_admin" ||
    profile.role === "supervisor" ||
    profile.role === "teacher";

  const [plans, setPlans] = useState<LessonPlanItem[]>([]);
  const [kpis, setKpis] = useState({
    total: 0,
    completed: 0,
    in_progress: 0,
    planned: 0,
    approved: 0,
    needs_revision: 0,
  });
  const [teachers, setTeachers] = useState<OptionItem[]>([]);
  const [classes, setClasses] = useState<OptionItem[]>([]);
  const [subjects, setSubjects] = useState<OptionItem[]>([]);

  const [teacherFilter, setTeacherFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [reviewFilter, setReviewFilter] = useState("all");

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    teacher_id: "",
    class_id: "",
    subject_id: "",
    plan_type: "weekly" as LessonPlanType,
    start_date: getTodayIstString(),
    end_date: "",
    title: "",
    objectives: "",
  });
  const [isSaving, setIsSaving] = useState(false);

  // Review Modal state (school_admin / supervisor only)
  const [reviewingPlan, setReviewingPlan] = useState<LessonPlanItem | null>(null);
  const [reviewStatus, setReviewStatus] =
    useState<LessonPlanReviewStatus>("approved");
  const [reviewerRemarks, setReviewerRemarks] = useState("");
  const [isReviewSaving, setIsReviewSaving] = useState(false);

  const loadPlans = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (activeSessionId) params.set("sessionId", activeSessionId);
      if (teacherFilter) params.set("teacherId", teacherFilter);
      if (classFilter) params.set("classId", classFilter);
      if (subjectFilter) params.set("subjectId", subjectFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);

      const res = await fetch(`/api/school/lesson-plans?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        plans?: LessonPlanItem[];
        kpis?: {
          total: number;
          completed: number;
          in_progress: number;
          planned: number;
          approved?: number;
          needs_revision?: number;
        };
        teachers?: OptionItem[];
        classes?: OptionItem[];
        subjects?: OptionItem[];
        error?: string;
      };
      if (!res.ok || !json.plans) {
        setError(json.error || "Failed to load lesson plans.");
        return;
      }
      setPlans(json.plans);
      if (json.kpis) {
        setKpis({
          total: json.kpis.total,
          completed: json.kpis.completed,
          in_progress: json.kpis.in_progress,
          planned: json.kpis.planned,
          approved: json.kpis.approved ?? 0,
          needs_revision: json.kpis.needs_revision ?? 0,
        });
      }
      if (json.teachers) setTeachers(json.teachers);
      if (json.classes) setClasses(json.classes);
      if (json.subjects) setSubjects(json.subjects);
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId, teacherFilter, classFilter, subjectFilter, statusFilter]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  function openCreate() {
    setForm({
      teacher_id: teachers[0]?.id ?? "",
      class_id: classes[0]?.id ?? "",
      subject_id: subjects[0]?.id ?? "",
      plan_type: "weekly",
      start_date: getTodayIstString(),
      end_date: "",
      title: "",
      objectives: "",
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/school/lesson-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          academic_session_id: activeSessionId,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to create lesson plan.");
        return;
      }
      setNoticeMsg("Lesson plan saved.");
      setModalOpen(false);
      await loadPlans();
    } finally {
      setIsSaving(false);
    }
  }

  async function cycleStatus(plan: LessonPlanItem) {
    if (!canEdit) return;
    const next = NEXT_STATUS[plan.status] ?? "in_progress";
    const res = await fetch(`/api/school/lesson-plans/${plan.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (res.ok) {
      await loadPlans();
    }
  }

  async function handleDelete(plan: LessonPlanItem) {
    if (!window.confirm(`Delete lesson plan "${plan.title}"?`)) return;
    const res = await fetch(`/api/school/lesson-plans/${plan.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNoticeMsg("Lesson plan removed.");
      await loadPlans();
    }
  }

  async function handleSaveReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewingPlan) return;
    setIsReviewSaving(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const res = await fetch(`/api/school/lesson-plans/${reviewingPlan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          review_status: reviewStatus,
          reviewer_remarks: reviewerRemarks.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to submit review.");
        return;
      }
      setNoticeMsg(
        `Lesson plan marked as ${REVIEW_LABEL[reviewStatus] ?? reviewStatus}.`
      );
      setReviewingPlan(null);
      await loadPlans();
    } finally {
      setIsReviewSaving(false);
    }
  }

  async function handleExport() {
    if (plans.length === 0) return;
    const XLSX = await import("xlsx");
    const rows = plans.map((p) => ({
      Title: p.title,
      Type: p.plan_type,
      Teacher: toTitleCase(p.teacher_name),
      Class: p.class_label,
      Subject: p.subject_name,
      "Start Date": p.start_date,
      "End Date": p.end_date ?? "",
      Status: STATUS_LABEL[p.status] ?? p.status,
      "Review Status":
        REVIEW_LABEL[p.review_status ?? "pending"] ?? p.review_status ?? "Pending",
      "Reviewer Remarks": p.reviewer_remarks ?? "",
      Objectives: p.objectives ?? "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Lesson Plans");
    XLSX.writeFile(wb, `lesson-plans-${getTodayIstString()}.xlsx`);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Lesson Plans
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Track daily &amp; weekly syllabus planning across classes and teachers.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={plans.length === 0}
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
              Add Lesson Plan
            </button>
          )}
        </div>
      </div>

      {/* 4 KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Plans</span>
            <BookOpenCheck className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
            {kpis.total}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500">
            {kpis.approved} approved · {kpis.needs_revision} needs revision
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Completed</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-700">
            {kpis.completed}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">In Progress</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-amber-700">
            {kpis.in_progress}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Planned</span>
            <Clock className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-700">
            {kpis.planned}
          </p>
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

      {/* Filters */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm lg:grid-cols-5">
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
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="">All Subjects</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="all">All Statuses</option>
          <option value="planned">Planned</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
        </select>
        <select
          value={reviewFilter}
          onChange={(e) => setReviewFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="all">All Reviews</option>
          <option value="pending">Pending Review</option>
          <option value="approved">Approved</option>
          <option value="needs_revision">Needs Revision</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        {isLoading ? (
          <div className="divide-y divide-[var(--border)] p-4" aria-busy="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-4 py-3">
                <SkeletonBar className="h-3.5 w-36" />
                <SkeletonBar className="h-3.5 w-48" />
                <SkeletonBar className="h-3.5 w-24" />
                <SkeletonBar className="h-6 w-20 rounded-full" />
              </div>
            ))}
          </div>
        ) : plans.filter((p) =>
            reviewFilter === "all"
              ? true
              : (p.review_status || "pending") === reviewFilter
          ).length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            No lesson plans found. Click &ldquo;Add Lesson Plan&rdquo; to start planning.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Plan &amp; Objectives</th>
                  <th className="px-4 py-3">Class / Subject</th>
                  <th className="px-4 py-3">Teacher</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3">Review Status</th>
                  {canEdit && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {plans
                  .filter((p) =>
                    reviewFilter === "all"
                      ? true
                      : (p.review_status || "pending") === reviewFilter
                  )
                  .map((p) => {
                    const rKey = p.review_status || "pending";
                    return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 align-top">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-700">
                          {p.plan_type}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {p.title}
                        </span>
                      </div>
                      {p.objectives && (
                        <p className="mt-1 max-w-md text-xs text-slate-500 line-clamp-2">
                          {p.objectives}
                        </p>
                      )}
                      {p.reviewer_remarks && (
                        <p className="mt-1.5 max-w-md rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-[11px] text-amber-900">
                          <strong>Remark:</strong> {p.reviewer_remarks}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-xs">
                      <p className="font-semibold text-slate-800">{p.class_label}</p>
                      <p className="text-slate-500">{p.subject_name}</p>
                    </td>
                    <td className="px-4 py-3 align-top text-xs font-medium text-slate-700">
                      {toTitleCase(p.teacher_name)}
                    </td>
                    <td className="px-4 py-3 align-top text-xs tabular-nums text-slate-600">
                      {formatShortDate(p.start_date)}
                      {p.end_date && p.end_date !== p.start_date
                        ? ` – ${formatShortDate(p.end_date)}`
                        : ""}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => void cycleStatus(p)}
                        title="Click to progress status"
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition hover:brightness-95 ${
                          STATUS_STYLE[p.status] ?? STATUS_STYLE.planned
                        }`}
                      >
                        {STATUS_LABEL[p.status] ?? p.status}
                      </button>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          REVIEW_STYLE[rKey] ?? REVIEW_STYLE.pending
                        }`}
                      >
                        {REVIEW_LABEL[rKey] ?? rKey}
                      </span>
                      {p.reviewed_by_name && (
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          by {p.reviewed_by_name}
                        </p>
                      )}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 align-top text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canReview && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewingPlan(p);
                                setReviewStatus(
                                  p.review_status === "needs_revision"
                                    ? "needs_revision"
                                    : "approved"
                                );
                                setReviewerRemarks(p.reviewer_remarks ?? "");
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              Review
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDelete(p)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                    );
                  })}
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
                Add Lesson Plan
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Teacher *
                  <select
                    required
                    value={form.teacher_id}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, teacher_id: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  >
                    <option value="">Select teacher...</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {toTitleCase(t.full_name)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Plan Type
                  <select
                    value={form.plan_type}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        plan_type: e.target.value as LessonPlanType,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  >
                    <option value="weekly">Weekly Plan</option>
                    <option value="daily">Daily Plan</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Class *
                  <select
                    required
                    value={form.class_id}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, class_id: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  >
                    <option value="">Select class...</option>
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
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  >
                    <option value="">Select subject...</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Start Date *
                  <input
                    required
                    type="date"
                    value={form.start_date}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, start_date: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  End Date
                  <input
                    type="date"
                    value={form.end_date}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, end_date: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Chapter / Plan Title *
                <input
                  required
                  value={form.title}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, title: e.target.value }))
                  }
                  placeholder="e.g., Chapter 4: Quadratic Equations"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Learning Objectives &amp; Activities
                <textarea
                  rows={3}
                  value={form.objectives}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, objectives: e.target.value }))
                  }
                  placeholder="Key outcomes, lab demo, practice questions..."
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
                Save Plan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Review Modal (school_admin / supervisor) */}
      {reviewingPlan && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setReviewingPlan(null)}
        >
          <form
            onSubmit={handleSaveReview}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Review Lesson Plan
                </h2>
                <p className="text-[11px] text-slate-500">
                  {reviewingPlan.title} · {toTitleCase(reviewingPlan.teacher_name)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewingPlan(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setReviewStatus("approved")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                    reviewStatus === "approved"
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-xs"
                      : "border-emerald-200 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:border-emerald-500/25 dark:text-emerald-400"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 stroke-[2]" />
                  <span>Approved</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReviewStatus("needs_revision")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                    reviewStatus === "needs_revision"
                      ? "border-rose-600 bg-rose-600 text-white shadow-xs"
                      : "border-rose-200 bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:border-rose-500/25 dark:text-rose-400"
                  }`}
                >
                  <X className="h-3.5 w-3.5 stroke-[2]" />
                  <span>Needs Revision</span>
                </button>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Reviewer Remarks (Optional — visible to teacher)
                <textarea
                  rows={3}
                  maxLength={600}
                  value={reviewerRemarks}
                  onChange={(e) => setReviewerRemarks(e.target.value)}
                  placeholder="Add feedback, suggestions, or approval note..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setReviewingPlan(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isReviewSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {isReviewSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Review
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
