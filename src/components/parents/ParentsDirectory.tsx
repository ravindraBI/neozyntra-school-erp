"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Edit3,
  Home,
  IndianRupee,
  Loader2,
  MessageCircle,
  Phone,
  Search,
  Users,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import {
  InlineErrorState,
  SkeletonBar,
  TableSkeletonRows,
} from "@/components/ui/AsyncStates";
import { formatINR } from "@/lib/fees/calc";
import { toTitleCase } from "@/lib/format/text";
import { buildWhatsAppUrl, type FamilyDirectoryItem } from "@/types/sprint4c";

type FilterMode = "all" | "siblings" | "dues";

export function ParentsDirectory() {
  const { activeSessionId, profile, school } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const [families, setFamilies] = useState<FamilyDirectoryItem[]>([]);
  const [kpis, setKpis] = useState<{
    totalFamilies: number;
    siblingHouseholds: number;
    familiesWithDues: number | null;
  }>({ totalFamilies: 0, siblingHouseholds: 0, familiesWithDues: null });
  const [canViewDues, setCanViewDues] = useState(profile.role !== "teacher");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Edit modal
  const [editing, setEditing] = useState<FamilyDirectoryItem | null>(null);
  const [form, setForm] = useState({
    father_name: "",
    mother_name: "",
    primary_phone: "",
    alt_phone: "",
    email: "",
    father_occupation: "",
    mother_occupation: "",
    guardian_name: "",
    guardian_phone: "",
    guardian_relation: "",
    address: "",
    notes: "",
  });
  const [isSaving, setIsSaving] = useState(false);

  const loadFamilies = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (activeSessionId) params.set("sessionId", activeSessionId);
      if (search.trim()) params.set("search", search.trim());
      params.set("filter", filter);
      const res = await fetch(`/api/school/parents?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        families?: FamilyDirectoryItem[];
        kpis?: {
          totalFamilies: number;
          siblingHouseholds: number;
          familiesWithDues: number | null;
        };
        canViewDues?: boolean;
        error?: string;
      };
      if (!res.ok || !json.families) {
        setError(json.error || "Failed to load parents directory.");
        return;
      }
      setFamilies(json.families);
      if (json.kpis) setKpis(json.kpis);
      if (typeof json.canViewDues === "boolean") setCanViewDues(json.canViewDues);
      setHasLoaded(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error loading parents directory."
      );
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId, search, filter]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadFamilies(), 180);
    return () => window.clearTimeout(t);
  }, [loadFamilies]);

  function openEdit(fam: FamilyDirectoryItem) {
    setEditing(fam);
    setForm({
      father_name: fam.father_name ?? "",
      mother_name: fam.mother_name ?? "",
      primary_phone: fam.primary_phone ?? "",
      alt_phone: fam.alt_phone ?? "",
      email: fam.email ?? "",
      father_occupation: fam.father_occupation ?? "",
      mother_occupation: fam.mother_occupation ?? "",
      guardian_name: fam.guardian_name ?? "",
      guardian_phone: fam.guardian_phone ?? "",
      guardian_relation: fam.guardian_relation ?? "",
      address: fam.address ?? "",
      notes: fam.notes ?? "",
    });
    setError(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/school/parents/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save guardian details.");
        return;
      }
      setNotice(`Updated household ${editing.family_code} successfully.`);
      setEditing(null);
      await loadFamilies();
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Parents &amp; Guardians Directory
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Unified household directory synced directly with Family Fee Ledger &amp; siblings.
          </p>
        </div>
        <Link
          href="/dashboard/admissions"
          className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
        >
          + Admit Student
        </Link>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Total Families
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Home className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {!hasLoaded && isLoading ? (
              <SkeletonBar className="h-7 w-16" />
            ) : !hasLoaded && error ? (
              "—"
            ) : (
              kpis.totalFamilies.toLocaleString("en-IN")
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Sibling Households
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {!hasLoaded && isLoading ? (
              <SkeletonBar className="h-7 w-16" />
            ) : !hasLoaded && error ? (
              "—"
            ) : (
              kpis.siblingHouseholds.toLocaleString("en-IN")
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Families With Dues
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {!hasLoaded && isLoading ? (
              <SkeletonBar className="h-7 w-16" />
            ) : !hasLoaded && error ? (
              "—"
            ) : canViewDues && kpis.familiesWithDues !== null ? (
              kpis.familiesWithDues.toLocaleString("en-IN")
            ) : (
              "Restricted"
            )}
          </p>
        </div>
      </div>

      {/* Feedback */}
      {error && (
        <InlineErrorState
          message={error}
          onRetry={() => void loadFamilies()}
          retrying={isLoading}
        />
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search father, mother, guardian, phone, family code, or child..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all", label: "All Families" },
              { id: "siblings", label: "Siblings Only" },
              ...(canViewDues
                ? [{ id: "dues", label: "With Pending Dues" }]
                : []),
            ] as { id: FilterMode; label: string }[]
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                filter === pill.id
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Family / Parents</th>
                <th className="px-4 py-3">Contact &amp; Guardian</th>
                <th className="px-4 py-3">Linked Children</th>
                {canViewDues && (
                  <th className="px-4 py-3 text-right">Pending Dues</th>
                )}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!hasLoaded && isLoading ? (
                <TableSkeletonRows rows={7} cols={canViewDues ? 5 : 4} />
              ) : !hasLoaded && error ? (
                <tr>
                  <td
                    colSpan={canViewDues ? 5 : 4}
                    className="py-14 text-center text-sm text-slate-500"
                  >
                    Unable to load household records. Use Retry above to try again.
                  </td>
                </tr>
              ) : hasLoaded && !isLoading && !error && families.length === 0 ? (
                <tr>
                  <td
                    colSpan={canViewDues ? 5 : 4}
                    className="py-16 text-center text-sm text-slate-500"
                  >
                    No matching families found. Families are created automatically when students are admitted.
                  </td>
                </tr>
              ) : (
                families.map((fam) => {
                  const firstChild = fam.children[0];
                  const waMessage = `Namaste ${toTitleCase(fam.father_name)} ji,\nGreetings from ${toTitleCase(school.name)}.${
                    canViewDues && (fam.pending_dues ?? 0) > 0
                      ? `\nPending family fee balance: ${formatINR(fam.pending_dues ?? 0)}.`
                      : ""
                  }\nThank you.`;
                  return (
                    <tr key={fam.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-700">
                            {fam.family_code}
                          </span>
                          {fam.child_count > 1 && (
                            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                              {fam.child_count} Siblings
                            </span>
                          )}
                        </div>
                        <p className="mt-1 font-semibold text-slate-900">
                          {toTitleCase(fam.father_name)}
                        </p>
                        {fam.mother_name && (
                          <p className="text-xs text-slate-500">
                            Mother: {toTitleCase(fam.mother_name)}
                            {fam.mother_occupation
                              ? ` (${fam.mother_occupation})`
                              : ""}
                          </p>
                        )}
                        {fam.father_occupation && (
                          <p className="text-[11px] text-slate-400">
                            Occupation: {fam.father_occupation}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-xs">
                        <p className="font-semibold tabular-nums text-slate-800">
                          {fam.primary_phone}
                        </p>
                        {fam.alt_phone && (
                          <p className="tabular-nums text-slate-500">
                            Alt: {fam.alt_phone}
                          </p>
                        )}
                        {fam.email && (
                          <p className="truncate max-w-[200px] text-slate-500">
                            {fam.email}
                          </p>
                        )}
                        {fam.guardian_name && (
                          <p className="mt-1 text-[11px] text-slate-600">
                            Guardian: {toTitleCase(fam.guardian_name)}
                            {fam.guardian_relation
                              ? ` (${fam.guardian_relation})`
                              : ""}
                            {fam.guardian_phone ? ` · ${fam.guardian_phone}` : ""}
                          </p>
                        )}
                        {fam.address && (
                          <p className="mt-0.5 max-w-[220px] truncate text-[11px] text-slate-400">
                            {fam.address}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        {fam.children.length === 0 ? (
                          <span className="text-xs text-slate-400">
                            No active children
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {fam.children.map((child) => (
                              <Link
                                key={child.id}
                                href={`/dashboard/students?search=${encodeURIComponent(
                                  child.admission_no
                                )}`}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800"
                              >
                                <span>{toTitleCase(child.full_name)}</span>
                                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                                  {child.class_label}
                                </span>
                              </Link>
                            ))}
                          </div>
                        )}
                      </td>
                      {canViewDues && (
                        <td className="px-4 py-3 align-top text-right tabular-nums">
                          {(fam.pending_dues ?? 0) > 0 ? (
                            <div className="space-y-1">
                              <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-700">
                                {formatINR(fam.pending_dues ?? 0)}
                              </span>
                              {firstChild && (
                                <Link
                                  href={`/dashboard/fees?tab=collect&studentId=${encodeURIComponent(
                                    firstChild.id
                                  )}`}
                                  className="block text-[11px] font-semibold text-indigo-600 hover:underline"
                                >
                                  Open Fee Ledger →
                                </Link>
                              )}
                            </div>
                          ) : (
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                              Cleared
                            </span>
                          )}
                        </td>
                      )}
                      <td className="px-4 py-3 align-top">
                        <div className="flex items-center justify-end gap-1.5">
                          <a
                            href={`tel:+91${fam.primary_phone.replace(/[^\d]/g, "").slice(-10)}`}
                            title="Call Parent"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                          >
                            <Phone className="h-3.5 w-3.5" />
                          </a>
                          <a
                            href={buildWhatsAppUrl(fam.primary_phone, waMessage)}
                            target="_blank"
                            rel="noreferrer"
                            title="Message on WhatsApp"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 transition hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </a>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openEdit(fam)}
                              title="Edit Guardian Details"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Guardian Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setEditing(null)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Edit Family &amp; Guardian Details
                </h2>
                <p className="text-xs text-slate-500">{editing.family_code}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                Father Name *
                <input
                  required
                  value={form.father_name}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, father_name: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Mother Name
                <input
                  value={form.mother_name}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, mother_name: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Father Occupation
                <input
                  value={form.father_occupation}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, father_occupation: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Mother Occupation
                <input
                  value={form.mother_occupation}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, mother_occupation: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Primary Phone (10 digits) *
                <input
                  required
                  value={form.primary_phone}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, primary_phone: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal tabular-nums focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Alternate Phone
                <input
                  value={form.alt_phone}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, alt_phone: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal tabular-nums focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                Parent Email
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, email: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Local Guardian Name
                <input
                  value={form.guardian_name}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, guardian_name: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Guardian Phone
                <input
                  value={form.guardian_phone}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, guardian_phone: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal tabular-nums focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                Guardian Relation
                <input
                  value={form.guardian_relation}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, guardian_relation: e.target.value }))
                  }
                  placeholder="e.g., Uncle, Grandfather, Aunt"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                Address
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, address: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                Notes
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, notes: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setEditing(null)}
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
                Save Guardian Info
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
