"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatFrequencyLabel, formatINR } from "@/lib/fees/calc";
import {
  FEE_FREQUENCIES,
  type FeeFrequency,
  type FeeHeadRecord,
  type FeeStructureItem,
} from "@/types/fees";

interface ClassOption {
  id: string;
  name: string;
  section: string;
  display_order: number;
  is_active: boolean;
}

export function FeeHeadsStructureTab({
  onDataChanged,
}: {
  onDataChanged: () => void;
}) {
  const { activeSessionId, activeSession } = useSchoolContext();

  const [heads, setHeads] = useState<FeeHeadRecord[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [structures, setStructures] = useState<FeeStructureItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Fee Head modal
  const [headModalOpen, setHeadModalOpen] = useState(false);
  const [editingHead, setEditingHead] = useState<FeeHeadRecord | null>(null);
  const [headName, setHeadName] = useState("");
  const [headCode, setHeadCode] = useState("");
  const [headOptional, setHeadOptional] = useState(false);
  const [headActive, setHeadActive] = useState(true);
  const [isSavingHead, setIsSavingHead] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);

  // Fee Structure rule modal
  const [structModalOpen, setStructModalOpen] = useState(false);
  const [structClassId, setStructClassId] = useState("");
  const [structHeadId, setStructHeadId] = useState("");
  const [structAmount, setStructAmount] = useState("");
  const [structFreq, setStructFreq] = useState<FeeFrequency>("monthly");
  const [structDueDay, setStructDueDay] = useState("10");
  const [isSavingStruct, setIsSavingStruct] = useState(false);

  // Copy structure modal
  const [copyModalOpen, setCopyModalOpen] = useState(false);
  const [sourceClassId, setSourceClassId] = useState("");
  const [targetClassIds, setTargetClassIds] = useState<string[]>([]);
  const [isCopying, setIsCopying] = useState(false);

  const [selectedClassFilter, setSelectedClassFilter] = useState("all");

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const qs = activeSessionId
        ? `?sessionId=${encodeURIComponent(activeSessionId)}`
        : "";
      const res = await fetch(`/api/school/fees/structures${qs}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as {
        heads?: FeeHeadRecord[];
        classes?: ClassOption[];
        structures?: FeeStructureItem[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || `Failed to load fee setup (HTTP ${res.status}).`);
        return;
      }
      setHeads(data.heads ?? []);
      setClasses(data.classes ?? []);
      setStructures(data.structures ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error loading fee setup."
      );
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeClasses = useMemo(
    () => classes.filter((c) => c.is_active),
    [classes]
  );

  const classesWithRules = useMemo(() => {
    const ids = new Set(structures.map((s) => s.class_id));
    return activeClasses.filter((c) => ids.has(c.id));
  }, [activeClasses, structures]);

  const filteredStructures = useMemo(() => {
    if (selectedClassFilter === "all") return structures;
    return structures.filter((s) => s.class_id === selectedClassFilter);
  }, [structures, selectedClassFilter]);

  async function handleSeedCommonHeads() {
    setError(null);
    setNotice(null);
    setIsSeeding(true);
    try {
      const res = await fetch("/api/school/fees/heads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "seed_defaults" }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        inserted?: number;
        skipped?: number;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to seed default fee heads.");
        return;
      }
      setNotice(
        data.message ??
          `Added ${data.inserted ?? 0} common Indian school fee heads (${data.skipped ?? 0} already existed).`
      );
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setIsSeeding(false);
    }
  }

  function openCreateHead() {
    setEditingHead(null);
    setHeadName("");
    setHeadCode("");
    setHeadOptional(false);
    setHeadActive(true);
    setHeadModalOpen(true);
  }

  function openEditHead(head: FeeHeadRecord) {
    setEditingHead(head);
    setHeadName(head.name);
    setHeadCode(head.code ?? "");
    setHeadOptional(head.is_optional);
    setHeadActive(head.is_active);
    setHeadModalOpen(true);
  }

  async function handleSaveHead(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setIsSavingHead(true);
    try {
      const url = editingHead
        ? `/api/school/fees/heads/${editingHead.id}`
        : "/api/school/fees/heads";
      const method = editingHead ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: headName.trim(),
          code: headCode.trim().toUpperCase() || null,
          is_optional: headOptional,
          is_active: headActive,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to save fee head.");
        return;
      }
      setHeadModalOpen(false);
      setNotice(editingHead ? "Fee head updated." : "Fee head created.");
      await loadData();
      onDataChanged();
    } finally {
      setIsSavingHead(false);
    }
  }

  async function handleDeleteHead(head: FeeHeadRecord) {
    if (!window.confirm(`Delete fee head "${head.name}"?`)) return;
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/school/fees/heads/${head.id}`, {
      method: "DELETE",
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Failed to delete fee head.");
      return;
    }
    setNotice(`Deleted fee head "${head.name}".`);
    await loadData();
  }

  function openAddStructure(preset?: FeeStructureItem) {
    setStructClassId(preset?.class_id ?? activeClasses[0]?.id ?? "");
    setStructHeadId(preset?.fee_head_id ?? heads[0]?.id ?? "");
    setStructAmount(preset ? String(preset.amount) : "");
    setStructFreq((preset?.frequency as FeeFrequency) ?? "monthly");
    setStructDueDay(preset ? String(preset.due_day) : "10");
    setStructModalOpen(true);
  }

  async function handleSaveStructure(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setIsSavingStruct(true);
    try {
      const res = await fetch("/api/school/fees/structures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          class_id: structClassId,
          fee_head_id: structHeadId,
          amount: Number(structAmount),
          frequency: structFreq,
          due_day: Number(structDueDay || 10),
          is_active: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to save fee structure rule.");
        return;
      }
      setStructModalOpen(false);
      setNotice("Fee structure rule saved.");
      await loadData();
    } finally {
      setIsSavingStruct(false);
    }
  }

  async function handleDeleteStructure(rule: FeeStructureItem) {
    if (
      !window.confirm(
        `Remove ${rule.fee_head_name} rule for ${rule.class_name} - ${rule.class_section}?`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/school/fees/structures/${rule.id}`, {
      method: "DELETE",
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Failed to remove rule.");
      return;
    }
    setNotice("Fee structure rule removed.");
    await loadData();
  }

  async function handleCopyStructure(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setIsCopying(true);
    try {
      const res = await fetch("/api/school/fees/structures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "copy",
          academic_session_id: activeSessionId,
          source_class_id: sourceClassId,
          target_class_ids: targetClassIds,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        copiedToClasses?: number;
        created?: number;
        updated?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to copy fee structure.");
        return;
      }
      setCopyModalOpen(false);
      setTargetClassIds([]);
      setNotice(
        `Copied structure to ${data.copiedToClasses ?? 0} class(es) (${data.created ?? 0} added, ${data.updated ?? 0} updated).`
      );
      await loadData();
    } finally {
      setIsCopying(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading fee heads &amp; structure...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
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
          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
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

      {/* Fee Heads Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Fee Heads</h2>
            <p className="text-xs text-slate-500">
              Define mandatory &amp; optional billing categories for your school.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSeedCommonHeads}
              disabled={isSeeding}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
            >
              {isSeeding ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>Seed Common Indian School Heads</span>
            </button>
            <button
              type="button"
              onClick={openCreateHead}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Fee Head</span>
            </button>
          </div>
        </div>

        {heads.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No fee heads yet. Click{" "}
            <strong className="text-indigo-700">
              Seed Common Indian School Heads
            </strong>{" "}
            to add Tuition, Admission, Exam, Annual, Transport, and Arrears in
            one click.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-3">Name</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {heads.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-semibold text-slate-900">
                      {h.name}
                    </td>
                    <td className="px-4 py-3">
                      {h.code ? (
                        <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                          {h.code}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          h.is_optional
                            ? "border-amber-200 bg-amber-50 text-amber-800"
                            : "border-indigo-200 bg-indigo-50 text-indigo-700"
                        }`}
                      >
                        {h.is_optional ? "Optional" : "Mandatory"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          h.is_active
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-slate-100 text-slate-500"
                        }`}
                      >
                        {h.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditHead(h)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteHead(h)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Class-wise Fee Structure Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Class-wise Fee Structure ({activeSession?.name ?? "Session"})
            </h2>
            <p className="text-xs text-slate-500">
              Set amounts, billing frequency, and due day per class section.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedClassFilter}
              onChange={(e) => setSelectedClassFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Classes</option>
              {activeClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - {c.section}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setSourceClassId(classesWithRules[0]?.id ?? "");
                setTargetClassIds([]);
                setCopyModalOpen(true);
              }}
              disabled={classesWithRules.length === 0 || activeClasses.length < 2}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy Structure to Classes</span>
            </button>
            <button
              type="button"
              onClick={() => openAddStructure()}
              disabled={heads.length === 0 || activeClasses.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add / Update Rule</span>
            </button>
          </div>
        </div>

        {filteredStructures.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No fee structure rules configured yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-3">Class &amp; Section</th>
                  <th className="px-4 py-3">Fee Head</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Frequency</th>
                  <th className="px-4 py-3">Due Day</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStructures.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-semibold text-slate-900">
                      {s.class_name} - {s.class_section}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {s.fee_head_name}
                      {s.fee_head_is_optional && (
                        <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                          Optional
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                      {formatINR(s.amount)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {formatFrequencyLabel(s.frequency)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      Day {s.due_day}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => openAddStructure(s)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStructure(s)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Head Modal */}
      {headModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#0F172A] px-6 py-4 text-white">
              <h3 className="text-base font-semibold">
                {editingHead ? "Edit Fee Head" : "Add Fee Head"}
              </h3>
              <button
                type="button"
                onClick={() => setHeadModalOpen(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveHead} className="space-y-4 p-6">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Name *
                </label>
                <input
                  required
                  value={headName}
                  onChange={(e) => setHeadName(e.target.value)}
                  placeholder="Tuition Fee"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Code
                </label>
                <input
                  value={headCode}
                  onChange={(e) => setHeadCode(e.target.value.toUpperCase())}
                  placeholder="TUI"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                />
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={headOptional}
                  onChange={(e) => setHeadOptional(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>Optional head (skipped in auto bulk billing)</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={headActive}
                  onChange={(e) => setHeadActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>Active</span>
              </label>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setHeadModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingHead}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-70"
                >
                  {isSavingHead && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Save</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Structure Rule Modal */}
      {structModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#0F172A] px-6 py-4 text-white">
              <h3 className="text-base font-semibold">Add / Update Fee Rule</h3>
              <button
                type="button"
                onClick={() => setStructModalOpen(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveStructure} className="space-y-4 p-6">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Class &amp; Section *
                </label>
                <select
                  required
                  value={structClassId}
                  onChange={(e) => setStructClassId(e.target.value)}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {activeClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - {c.section}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Fee Head *
                </label>
                <select
                  required
                  value={structHeadId}
                  onChange={(e) => setStructHeadId(e.target.value)}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {heads.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} {h.is_optional ? "(Optional)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Amount (₹) *
                  </label>
                  <input
                    required
                    type="number"
                    min={0}
                    step="0.01"
                    value={structAmount}
                    onChange={(e) => setStructAmount(e.target.value)}
                    placeholder="2500"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Due Day (1–31)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={structDueDay}
                    onChange={(e) => setStructDueDay(e.target.value)}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Frequency
                </label>
                <select
                  value={structFreq}
                  onChange={(e) => setStructFreq(e.target.value as FeeFrequency)}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {FEE_FREQUENCIES.map((f) => (
                    <option key={f} value={f}>
                      {formatFrequencyLabel(f)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setStructModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingStruct}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-70"
                >
                  {isSavingStruct && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Save Rule</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Copy Structure Modal */}
      {copyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#0F172A] px-6 py-4 text-white">
              <div>
                <h3 className="text-base font-semibold">
                  Copy Structure to Other Classes
                </h3>
                <p className="text-xs text-slate-300">
                  Duplicate all rules from one class to multiple sections.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCopyModalOpen(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCopyStructure} className="space-y-4 p-6">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Source Class (copy from)
                </label>
                <select
                  required
                  value={sourceClassId}
                  onChange={(e) => {
                    setSourceClassId(e.target.value);
                    setTargetClassIds((prev) =>
                      prev.filter((id) => id !== e.target.value)
                    );
                  }}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {classesWithRules.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - {c.section}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">
                    Target Classes (copy to)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setTargetClassIds(
                        activeClasses
                          .filter((c) => c.id !== sourceClassId)
                          .map((c) => c.id)
                      )
                    }
                    className="text-[11px] font-semibold text-indigo-700 hover:underline"
                  >
                    Select All
                  </button>
                </div>
                <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3">
                  {activeClasses
                    .filter((c) => c.id !== sourceClassId)
                    .map((c) => {
                      const checked = targetClassIds.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setTargetClassIds((prev) =>
                                checked
                                  ? prev.filter((id) => id !== c.id)
                                  : [...prev, c.id]
                              )
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300"
                          />
                          <span>
                            {c.name} - {c.section}
                          </span>
                        </label>
                      );
                    })}
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setCopyModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCopying || targetClassIds.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {isCopying && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Copy to {targetClassIds.length} Class(es)</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
