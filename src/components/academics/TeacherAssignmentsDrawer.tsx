"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  Star,
  Trash2,
  X,
} from "lucide-react";
import type {
  ClassDirectoryItem,
  SubjectRecord,
  TeacherAssignmentItem,
  TeacherDirectoryItem,
} from "@/types/academics";

interface TeacherAssignmentsDrawerProps {
  teacher: TeacherDirectoryItem | null;
  activeSessionId: string | null;
  activeSessionName: string | null;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}

export function TeacherAssignmentsDrawer({
  teacher,
  activeSessionId,
  activeSessionName,
  onClose,
  onChanged,
}: TeacherAssignmentsDrawerProps) {
  const [classes, setClasses] = useState<ClassDirectoryItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignmentItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [isClassTeacher, setIsClassTeacher] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const loadDrawerData = useCallback(async () => {
    if (!teacher) return;
    setIsLoading(true);
    setError(null);
    try {
      const qs = activeSessionId
        ? `&sessionId=${encodeURIComponent(activeSessionId)}`
        : "";
      const classQs = activeSessionId
        ? `?sessionId=${encodeURIComponent(activeSessionId)}`
        : "";

      const [classesRes, subjectsRes, assignRes] = await Promise.all([
        fetch(`/api/school/classes${classQs}`, { cache: "no-store" }),
        fetch("/api/school/subjects", { cache: "no-store" }),
        fetch(
          `/api/school/teacher-assignments?teacherId=${encodeURIComponent(
            teacher.id
          )}${qs}`,
          { cache: "no-store" }
        ),
      ]);

      const [classesData, subjectsData, assignData] = await Promise.all([
        classesRes.json().catch(() => ({})),
        subjectsRes.json().catch(() => ({})),
        assignRes.json().catch(() => ({})),
      ]);

      if (!assignRes.ok) {
        setError(assignData.error || "Failed to load teacher assignments.");
        return;
      }

      const activeClasses: ClassDirectoryItem[] = (
        classesData.classes ?? []
      ).filter((c: ClassDirectoryItem) => c.is_active);
      const activeSubjects: SubjectRecord[] = (
        subjectsData.subjects ?? []
      ).filter((s: SubjectRecord) => s.is_active);

      setClasses(activeClasses);
      setSubjects(activeSubjects);
      setAssignments(assignData.assignments ?? []);
      setClassId((prev) =>
        prev && activeClasses.some((c) => c.id === prev)
          ? prev
          : activeClasses[0]?.id ?? ""
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error loading assignments."
      );
    } finally {
      setIsLoading(false);
    }
  }, [teacher, activeSessionId]);

  useEffect(() => {
    if (!teacher) return;
    setNotice(null);
    setSubjectId("");
    setIsClassTeacher(false);
    void loadDrawerData();
  }, [teacher, loadDrawerData]);

  useEffect(() => {
    if (!teacher) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [teacher, onClose]);

  if (!teacher) return null;

  async function handleAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!teacher || !classId) return;
    setError(null);
    setNotice(null);
    setIsAdding(true);

    try {
      const res = await fetch("/api/school/teacher-assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacher_id: teacher.id,
          class_id: classId,
          subject_id: subjectId || null,
          is_class_teacher: isClassTeacher,
          academic_session_id: activeSessionId ?? undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || `Failed to assign class (HTTP ${res.status}).`);
        return;
      }
      setSubjectId("");
      setIsClassTeacher(false);
      setNotice("Assignment added.");
      await loadDrawerData();
      await onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error adding assignment."
      );
    } finally {
      setIsAdding(false);
    }
  }

  async function handleRemove(assignmentId: string) {
    setError(null);
    setNotice(null);
    setRemovingId(assignmentId);
    try {
      const res = await fetch(
        `/api/school/teacher-assignments/${assignmentId}`,
        { method: "DELETE" }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(
          data.error || `Failed to remove assignment (HTTP ${res.status}).`
        );
        return;
      }
      setNotice("Assignment removed.");
      await loadDrawerData();
      await onChanged();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error removing assignment."
      );
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between bg-[#0F172A] px-6 py-4 text-white">
          <div>
            <h2 className="text-base font-semibold">Assign Classes &amp; Subjects</h2>
            <p className="mt-0.5 text-xs text-slate-300">
              {teacher.full_name} ({teacher.emp_code}) · Session{" "}
              <strong className="text-white">
                {activeSessionName ?? "Not set"}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {!activeSessionId && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p>
                No academic session selected. Create or select a session in the
                top bar before assigning classes.
              </p>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <p>{error}</p>
            </div>
          )}

          {notice && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{notice}</span>
            </div>
          )}

          {/* Add Assignment Form */}
          <form
            onSubmit={handleAdd}
            className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Add Mapping
            </p>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Class &amp; Section *
              </label>
              <select
                required
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                disabled={isAdding || classes.length === 0}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              >
                {classes.length === 0 ? (
                  <option value="">No active classes available</option>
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
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Subject (optional for Class Teacher)
              </label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                disabled={isAdding}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              >
                <option value="">— No specific subject (Class Teacher only) —</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.code ? ` (${s.code})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={isClassTeacher}
                onChange={(e) => setIsClassTeacher(e.target.checked)}
                disabled={isAdding}
                className="h-4 w-4 rounded border-slate-300 text-amber-600"
              />
              <span>Assign as Class Teacher for this section</span>
            </label>

            <button
              type="submit"
              disabled={isAdding || !classId || !activeSessionId}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {isAdding ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>Add Assignment</span>
            </button>
          </form>

          {/* Existing Assignments */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Current Session Assignments ({assignments.length})
            </p>

            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading assignments...</span>
              </div>
            ) : assignments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-500">
                No classes or subjects assigned in this session yet.
              </div>
            ) : (
              <ul className="space-y-2">
                {assignments.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900">
                          {a.class_name} - {a.class_section}
                        </span>
                        {a.is_class_teacher && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                            Class Teacher
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {a.subject_name
                          ? `${a.subject_name}${
                              a.subject_code ? ` (${a.subject_code})` : ""
                            }`
                          : "Class Teacher role"}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemove(a.id)}
                      disabled={removingId === a.id}
                      aria-label="Remove assignment"
                      className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 disabled:opacity-60"
                    >
                      {removingId === a.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
