"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { SkeletonBar, TableSkeletonRows } from "@/components/ui/AsyncStates";
import { ModalPortal } from "@/components/ui/ModalPortal";
import type { ClassDirectoryItem } from "@/types/academics";

export function ClassesView() {
  const { activeSessionId, activeSession, profile } = useSchoolContext();
  const isSchoolAdmin = profile.role === "school_admin";

  const [classes, setClasses] = useState<ClassDirectoryItem[]>([]);
  const [sessionLabel, setSessionLabel] = useState<string | null>(
    activeSession?.name ?? null
  );
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [wingFilter, setWingFilter] = useState("all");

  // Single add/edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ClassDirectoryItem | null>(null);
  const [formName, setFormName] = useState("");
  const [formSection, setFormSection] = useState("A");
  const [formWing, setFormWing] = useState("General");
  const [formRoomNo, setFormRoomNo] = useState("");
  const [formOrder, setFormOrder] = useState("0");
  const [formActive, setFormActive] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Bulk add sections modal state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkName, setBulkName] = useState("");
  const [bulkSections, setBulkSections] = useState("A, B, C");
  const [bulkWing, setBulkWing] = useState("Middle");
  const [bulkOrder, setBulkOrder] = useState("0");
  const [isBulkSaving, setIsBulkSaving] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchClasses = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const qs = activeSessionId
        ? `?sessionId=${encodeURIComponent(activeSessionId)}`
        : "";
      const res = await fetch(`/api/school/classes${qs}`, { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as {
        classes?: ClassDirectoryItem[];
        activeSessionName?: string | null;
        error?: string;
      };
      if (!res.ok || !data.classes) {
        setError(data.error || `Failed to load classes (HTTP ${res.status}).`);
        return;
      }
      setClasses(data.classes);
      setSessionLabel(data.activeSessionName ?? activeSession?.name ?? null);
      setHasLoaded(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error loading classes."
      );
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId, activeSession?.name]);

  useEffect(() => {
    void fetchClasses();
  }, [fetchClasses]);

  const wings = useMemo(() => {
    const set = new Set<string>();
    for (const c of classes) {
      if (c.wing) set.add(c.wing);
    }
    return Array.from(set).sort();
  }, [classes]);

  const filteredClasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classes.filter((c) => {
      if (wingFilter !== "all" && (c.wing || "General") !== wingFilter) {
        return false;
      }
      if (!q) return true;
      return `${c.name} ${c.section} ${c.wing ?? ""} ${c.room_no ?? ""} ${
        c.class_teacher_name ?? ""
      }`
        .toLowerCase()
        .includes(q);
    });
  }, [classes, searchQuery, wingFilter]);

  const stats = useMemo(() => {
    const totalStudents = classes.reduce((sum, c) => sum + c.enrolled_count, 0);
    const activeCount = classes.filter((c) => c.is_active).length;
    const mappedTeachers = classes.filter((c) => c.class_teacher_name).length;
    return { total: classes.length, activeCount, totalStudents, mappedTeachers };
  }, [classes]);

  function openCreateModal() {
    setEditing(null);
    setFormName("");
    setFormSection("A");
    setFormWing("General");
    setFormRoomNo("");
    setFormOrder(String(classes.length + 1));
    setFormActive(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(item: ClassDirectoryItem) {
    setEditing(item);
    setFormName(item.name);
    setFormSection(item.section);
    setFormWing(item.wing ?? "General");
    setFormRoomNo(item.room_no ?? "");
    setFormOrder(String(item.display_order));
    setFormActive(item.is_active);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSaveSingle(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setIsSaving(true);
    try {
      const url = editing
        ? `/api/school/classes/${editing.id}`
        : "/api/school/classes";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName.trim(),
          section: formSection.trim().toUpperCase(),
          wing: formWing.trim() || "General",
          room_no: formRoomNo.trim() || null,
          display_order: Number(formOrder || 0),
          is_active: formActive,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFormError(data.error || `Failed to save class (HTTP ${res.status}).`);
        return;
      }
      setModalOpen(false);
      setNotice(
        editing
          ? `Updated ${formName.trim()} - ${formSection.trim().toUpperCase()}.`
          : `Added ${formName.trim()} - ${formSection.trim().toUpperCase()}.`
      );
      await fetchClasses();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Network error saving class."
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleBulkSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBulkError(null);
    setIsBulkSaving(true);
    try {
      const res = await fetch("/api/school/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "bulk_sections",
          name: bulkName.trim(),
          sections: bulkSections,
          wing: bulkWing.trim() || "General",
          display_order: Number(bulkOrder || 0),
          is_active: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        created?: number;
        skipped?: string[];
        error?: string;
      };
      if (!res.ok) {
        setBulkError(
          data.error || `Failed to create sections (HTTP ${res.status}).`
        );
        return;
      }
      setBulkOpen(false);
      setBulkName("");
      const skippedMsg =
        data.skipped && data.skipped.length > 0
          ? ` (skipped existing: ${data.skipped.join(", ")})`
          : "";
      setNotice(`Created ${data.created ?? 0} section(s)${skippedMsg}.`);
      await fetchClasses();
    } catch (err) {
      setBulkError(
        err instanceof Error ? err.message : "Network error creating sections."
      );
    } finally {
      setIsBulkSaving(false);
    }
  }

  async function handleDelete(item: ClassDirectoryItem) {
    if (!window.confirm(`Delete class "${item.name} - ${item.section}"?`)) {
      return;
    }
    setNotice(null);
    setError(null);
    setDeletingId(item.id);
    try {
      const res = await fetch(`/api/school/classes/${item.id}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || `Failed to delete class (HTTP ${res.status}).`);
        return;
      }
      setNotice(`Deleted ${item.name} - ${item.section}.`);
      await fetchClasses();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error deleting class."
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Classes &amp; Sections
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Academic structure sorted by display order. Counts &amp; class
            teachers reflect session{" "}
            <span className="font-semibold text-slate-700">
              {sessionLabel ?? "Not set"}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fetchClasses}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>

          {isSchoolAdmin && (
            <>
              <button
                type="button"
                onClick={() => {
                  setBulkError(null);
                  setBulkOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Layers className="h-4 w-4" />
                <span>Bulk Add Sections</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                <span>Add Class</span>
              </button>
            </>
          )}
        </div>
      </div>

      {!isSchoolAdmin && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          <Lock className="h-4 w-4 shrink-0 text-amber-600" />
          <span>Read-only view. Only School Admin can modify classes.</span>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Total Sections",
            value: stats.total,
            icon: Layers,
            cls: "bg-slate-100 text-slate-700 ring-slate-200",
          },
          {
            label: "Active Sections",
            value: stats.activeCount,
            icon: CheckCircle2,
            cls: "bg-emerald-50 text-emerald-600 ring-emerald-200",
          },
          {
            label: "Enrolled Students",
            value: stats.totalStudents,
            icon: GraduationCap,
            cls: "bg-indigo-50 text-indigo-600 ring-indigo-200",
          },
          {
            label: "Class Teachers Mapped",
            value: stats.mappedTeachers,
            icon: UserCheck,
            cls: "bg-sky-50 text-sky-600 ring-sky-200",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {card.label}
                </span>
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-lg ring-1 ring-inset ${card.cls}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2.5 text-2xl font-bold tabular-nums text-slate-900">
                {!hasLoaded && isLoading ? (
                  <SkeletonBar className="h-7 w-14" />
                ) : !hasLoaded && error ? (
                  "—"
                ) : (
                  card.value.toLocaleString("en-IN")
                )}
              </p>
            </div>
          );
        })}
      </section>

      {/* Table Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={wingFilter}
              onChange={(e) => setWingFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Wings ({classes.length})</option>
              {wings.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search class, section, room, teacher..."
              className="block w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>
        </div>

        <div className="sidebar-scroll overflow-auto">
          <table className="min-w-full divide-y divide-[var(--border)] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-[0.05em] text-[#52525B] shadow-[0_1px_0_var(--border)] dark:bg-[#171717] dark:text-[#A1A1AA]">
              <tr className="lg:divide-x lg:divide-[var(--border)]/60">
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Class &amp; Section</th>
                <th className="px-4 py-3">Wing</th>
                <th className="px-4 py-3">Room</th>
                <th className="px-4 py-3">Students</th>
                <th className="px-4 py-3">Class Teacher</th>
                <th className="px-4 py-3">Status</th>
                {isSchoolAdmin && (
                  <th className="px-4 py-3 text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
              {isLoading ? (
                <TableSkeletonRows rows={7} cols={isSchoolAdmin ? 8 : 7} />
              ) : filteredClasses.length === 0 ? (
                <tr>
                  <td
                    colSpan={isSchoolAdmin ? 8 : 7}
                    className="px-6 py-12 text-center text-sm text-slate-500"
                  >
                    {classes.length === 0
                      ? "No classes added yet. Use Add Class or Bulk Add Sections to get started."
                      : "No classes match your search or filter."}
                  </td>
                </tr>
              ) : (
                filteredClasses.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                      {item.display_order}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="font-semibold text-slate-900">
                        {item.name}
                      </span>
                      <span className="ml-2 inline-flex rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                        {item.section}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {item.wing || "General"}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                      {item.room_no || "—"}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                        {item.enrolled_count}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700">
                      {item.class_teacher_name ? (
                        <span className="font-medium text-slate-900">
                          {item.class_teacher_name}
                        </span>
                      ) : (
                        <span className="italic text-slate-400">
                          Unassigned
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          item.is_active
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-slate-100 text-slate-500"
                        }`}
                      >
                        {item.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    {isSchoolAdmin && (
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            disabled={deletingId === item.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                          >
                            {deletingId === item.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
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

      {/* Single Add / Edit Modal */}
      <ModalPortal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        ariaLabel={editing ? "Edit Class and Section" : "Add New Class"}
        maxWidthClass="max-w-md"
      >
            <div className="flex shrink-0 items-center justify-between bg-[#0F172A] px-6 py-4 text-white">
              <h2 className="text-base font-semibold">
                {editing ? "Edit Class & Section" : "Add New Class"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close class dialog"
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveSingle} className="sidebar-scroll flex-1 space-y-4 overflow-y-auto p-6">
              {formError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Class Name *
                  </label>
                  <input
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="6TH"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Section *
                  </label>
                  <input
                    required
                    value={formSection}
                    onChange={(e) =>
                      setFormSection(e.target.value.toUpperCase())
                    }
                    placeholder="A"
                    maxLength={10}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Wing
                  </label>
                  <input
                    value={formWing}
                    onChange={(e) => setFormWing(e.target.value)}
                    placeholder="Middle"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Room No
                  </label>
                  <input
                    value={formRoomNo}
                    onChange={(e) => setFormRoomNo(e.target.value)}
                    placeholder="201"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Display Order
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={formOrder}
                    onChange={(e) => setFormOrder(e.target.value)}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={formActive}
                      onChange={(e) => setFormActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-slate-900"
                    />
                    <span>Active</span>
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
                  <span>{editing ? "Save Changes" : "Create Class"}</span>
                </button>
              </div>
            </form>
      </ModalPortal>

      {/* Bulk Add Sections Modal */}
      <ModalPortal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        ariaLabel="Bulk Add Sections"
        maxWidthClass="max-w-md"
      >
            <div className="flex shrink-0 items-center justify-between bg-[#0F172A] px-6 py-4 text-white">
              <div>
                <h2 className="text-base font-semibold">Bulk Add Sections</h2>
                <p className="text-xs text-slate-300">
                  Create multiple sections for one class in one click.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                aria-label="Close bulk sections dialog"
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleBulkSubmit} className="sidebar-scroll flex-1 space-y-4 overflow-y-auto p-6">
              {bulkError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{bulkError}</span>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Class Name *
                </label>
                <input
                  required
                  value={bulkName}
                  onChange={(e) => setBulkName(e.target.value)}
                  placeholder="6TH"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Sections (comma-separated) *
                </label>
                <input
                  required
                  value={bulkSections}
                  onChange={(e) => setBulkSections(e.target.value)}
                  placeholder="A, B, C"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Wing
                  </label>
                  <input
                    value={bulkWing}
                    onChange={(e) => setBulkWing(e.target.value)}
                    placeholder="Middle"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Display Order
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={bulkOrder}
                    onChange={(e) => setBulkOrder(e.target.value)}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setBulkOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isBulkSaving}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-70"
                >
                  {isBulkSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Create Sections</span>
                </button>
              </div>
            </form>
      </ModalPortal>
    </div>
  );
}
