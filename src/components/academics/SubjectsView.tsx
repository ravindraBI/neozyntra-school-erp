"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import {
  InlineErrorState,
  SkeletonBar,
  TableSkeletonRows,
} from "@/components/ui/AsyncStates";
import type { SubjectRecord } from "@/types/academics";

export function SubjectsView() {
  const { profile } = useSchoolContext();
  const isSchoolAdmin = profile.role === "school_admin";

  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SubjectRecord | null>(null);
  const [formName, setFormName] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formPractical, setFormPractical] = useState(false);
  const [formActive, setFormActive] = useState(true);
  const [formIncludeTotal, setFormIncludeTotal] = useState(true);
  const [formIncludePct, setFormIncludePct] = useState(true);
  const [formIncludeResult, setFormIncludeResult] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchSubjects = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/school/subjects", { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as {
        subjects?: SubjectRecord[];
        error?: string;
      };
      if (!res.ok || !data.subjects) {
        setError(data.error || `Failed to load subjects (HTTP ${res.status}).`);
        return;
      }
      setSubjects(data.subjects);
      setHasLoaded(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error loading subjects."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSubjects();
  }, [fetchSubjects]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter((s) =>
      `${s.name} ${s.code ?? ""}`.toLowerCase().includes(q)
    );
  }, [subjects, searchQuery]);

  function openCreate() {
    setEditing(null);
    setFormName("");
    setFormCode("");
    setFormPractical(false);
    setFormActive(true);
    setFormIncludeTotal(true);
    setFormIncludePct(true);
    setFormIncludeResult(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(item: SubjectRecord) {
    setEditing(item);
    setFormName(item.name);
    setFormCode(item.code ?? "");
    setFormPractical(item.has_practical);
    setFormActive(item.is_active);
    setFormIncludeTotal(item.include_in_total !== false);
    setFormIncludePct(item.include_in_percentage !== false);
    setFormIncludeResult(item.include_in_result !== false);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setIsSaving(true);
    try {
      const url = editing
        ? `/api/school/subjects/${editing.id}`
        : "/api/school/subjects";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName.trim(),
          code: formCode.trim().toUpperCase() || null,
          has_practical: formPractical,
          is_active: formActive,
          include_in_total: formIncludeTotal,
          include_in_percentage: formIncludePct,
          include_in_result: formIncludeResult,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFormError(
          data.error || `Failed to save subject (HTTP ${res.status}).`
        );
        return;
      }
      setModalOpen(false);
      setNotice(
        editing
          ? `Updated subject "${formName.trim()}".`
          : `Added subject "${formName.trim()}".`
      );
      await fetchSubjects();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Network error saving subject."
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(item: SubjectRecord) {
    if (!window.confirm(`Delete subject "${item.name}"?`)) return;
    setError(null);
    setNotice(null);
    setDeletingId(item.id);
    try {
      const res = await fetch(`/api/school/subjects/${item.id}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(
          data.error || `Failed to delete subject (HTTP ${res.status}).`
        );
        return;
      }
      setNotice(`Deleted subject "${item.name}".`);
      await fetchSubjects();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error deleting subject."
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-3.5 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Top Pinned Zone */}
      <div className="shrink-0 space-y-3 border-b border-[var(--border)] pb-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#171717] dark:text-[#F5F5F5] sm:text-2xl">
              Subjects
            </h1>
            <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A1A1AA] sm:text-sm">
              Manage curriculum subjects and theory/practical classification.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={fetchSubjects}
              disabled={isLoading}
              className="ui-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[#171717] shadow-[var(--shadow-card)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-muted)] disabled:opacity-60 dark:text-[#F5F5F5]"
            >
              <RefreshCw className={`h-3.5 w-3.5 stroke-[1.75] ${isLoading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            {isSchoolAdmin && (
              <button
                type="button"
                onClick={openCreate}
                className="nz-accent-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold shadow-[var(--shadow-card)]"
              >
                <Plus className="h-3.5 w-3.5 stroke-[1.75]" />
                <span>Add Subject</span>
              </button>
            )}
          </div>
        </div>

        {!isSchoolAdmin && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/25 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>Read-only view. Only School Admin can modify subjects.</span>
          </div>
        )}

        {notice && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-500/25 dark:text-emerald-300">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{notice}</span>
            </div>
            <button type="button" onClick={() => setNotice(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {error && (
          <InlineErrorState
            message={error}
            onRetry={() => void fetchSubjects()}
            retrying={isLoading}
            compact
          />
        )}

        <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] tabular-nums text-[#737373] dark:text-[#A1A1AA]">
            {!hasLoaded && isLoading ? (
              <SkeletonBar className="h-3.5 w-24 align-middle" />
            ) : (
              `${filtered.length} subject${filtered.length === 1 ? "" : "s"}`
            )}
          </p>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#737373]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search subject name or code..."
              className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] py-1.5 pl-8 pr-3 text-xs text-[#171717] placeholder-[#737373] focus:border-[#171717] focus:bg-[var(--surface)] focus:outline-none dark:text-[#F5F5F5]"
            />
          </div>
        </div>
      </div>

      {/* Scrollable Table Card (zero dark-mode white leaks) */}
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
        <div className="sidebar-scroll h-full flex-1 overflow-auto">
          <table className="min-w-full divide-y divide-[var(--border)] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-[0.05em] text-[#52525B] shadow-[0_1px_0_var(--border)] dark:bg-[#171717] dark:text-[#A1A1AA]">
              <tr className="lg:divide-x lg:divide-[var(--border)]/60">
                <th className="min-w-[180px] px-4 py-3">Subject</th>
                <th className="w-[110px] whitespace-nowrap px-4 py-3">Code</th>
                <th className="w-[180px] whitespace-nowrap px-4 py-3">Type</th>
                <th className="w-[190px] whitespace-nowrap px-4 py-3">Result Flags</th>
                <th className="w-[100px] whitespace-nowrap px-4 py-3">Status</th>
                {isSchoolAdmin && (
                  <th className="w-[175px] whitespace-nowrap px-4 py-3 text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
              {!hasLoaded && isLoading ? (
                <TableSkeletonRows rows={7} cols={isSchoolAdmin ? 6 : 5} />
              ) : !hasLoaded && error ? (
                <tr>
                  <td
                    colSpan={isSchoolAdmin ? 6 : 5}
                    className="px-6 py-12 text-center text-sm text-[#737373] dark:text-[#A1A1AA]"
                  >
                    Unable to load subjects. Use Retry above to try again.
                  </td>
                </tr>
              ) : hasLoaded && filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={isSchoolAdmin ? 6 : 5}
                    className="px-6 py-12 text-center text-sm text-[#737373] dark:text-[#A1A1AA]"
                  >
                    {subjects.length === 0
                      ? "No subjects added yet. Click Add Subject to build your catalog."
                      : "No subjects match your search."}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-[var(--surface-muted)] lg:divide-x lg:divide-[var(--border)]/60"
                  >
                    <td className="px-4 py-3 font-semibold text-[#171717] dark:text-[#F5F5F5]">
                      {item.name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {item.code ? (
                        <span className="inline-flex rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#171717] dark:bg-[#1F1F1F] dark:text-[#F5F5F5]">
                          {item.code}
                        </span>
                      ) : (
                        <span className="text-xs text-[#737373] dark:text-[#71717A]">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {item.has_practical ? (
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-0.5 text-[11px] font-medium text-[#171717] dark:bg-[#1A1A1A] dark:text-[#E5E5E5]">
                          <FlaskConical className="h-3 w-3 stroke-[1.75] text-[#52525B] dark:text-[#A1A1AA]" />
                          <span>Theory + Practical</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-0.5 text-[11px] font-medium text-[#52525B] dark:bg-[#1A1A1A] dark:text-[#A1A1AA]">
                          <BookOpen className="h-3 w-3 stroke-[1.75]" />
                          <span>Theory Only</span>
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex flex-wrap gap-1 text-[10px] font-semibold">
                        <span
                          className={`rounded-md border px-1.5 py-0.5 ${
                            item.include_in_total !== false
                              ? "border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/25 dark:text-emerald-400"
                              : "border-[var(--border)] bg-[var(--surface-muted)] text-[#737373] line-through dark:text-[#71717A]"
                          }`}
                        >
                          Total
                        </span>
                        <span
                          className={`rounded-md border px-1.5 py-0.5 ${
                            item.include_in_percentage !== false
                              ? "border-[var(--border)] bg-[var(--surface-muted)] text-[#171717] dark:text-[#E5E5E5]"
                              : "border-[var(--border)] bg-[var(--surface-muted)] text-[#737373] line-through dark:text-[#71717A]"
                          }`}
                        >
                          %
                        </span>
                        <span
                          className={`rounded-md border px-1.5 py-0.5 ${
                            item.include_in_result !== false
                              ? "border-[var(--border)] bg-[var(--surface-muted)] text-[#171717] dark:text-[#E5E5E5]"
                              : "border-[var(--border)] bg-[var(--surface-muted)] text-[#737373] line-through dark:text-[#71717A]"
                          }`}
                        >
                          Result
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                          item.is_active
                            ? "border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/25 dark:text-emerald-400"
                            : "border-[var(--border)] bg-[var(--surface-muted)] text-[#737373] dark:text-[#A1A1AA]"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            item.is_active ? "bg-emerald-500" : "bg-zinc-400 dark:bg-zinc-600"
                          }`}
                        />
                        {item.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    {isSchoolAdmin && (
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[#171717] hover:bg-[var(--surface-muted)] dark:text-[#F5F5F5]"
                          >
                            <Pencil className="h-3 w-3 stroke-[1.75]" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            disabled={deletingId === item.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-500/20 disabled:opacity-60 dark:border-rose-500/25 dark:text-rose-400"
                          >
                            {deletingId === item.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3 stroke-[1.75]" />
                            )}
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#0F172A] px-6 py-4 text-white">
              <h2 className="text-base font-semibold">
                {editing ? "Edit Subject" : "Add Subject"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 p-6">
              {formError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Subject Name *
                </label>
                <input
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Physics"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Subject Code
                </label>
                <input
                  value={formCode}
                  onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                  placeholder="PHY"
                  maxLength={20}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={formPractical}
                    onChange={(e) => setFormPractical(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  <span>Includes Practical Component (Theory + Practical)</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={formActive}
                    onChange={(e) => setFormActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-slate-900"
                  />
                  <span>Active</span>
                </label>

                <div className="mt-1 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Marksheet Defaults (Co-scholastic / Optional Control)
                  </p>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={formIncludeTotal}
                      onChange={(e) => setFormIncludeTotal(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                    />
                    <span>Include in Grand Total</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={formIncludePct}
                      onChange={(e) => setFormIncludePct(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
                    />
                    <span>Include in Percentage (%)</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={formIncludeResult}
                      onChange={(e) => setFormIncludeResult(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                    />
                    <span>Include in Pass / Fail Result</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-70"
                >
                  {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{editing ? "Save Changes" : "Add Subject"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
