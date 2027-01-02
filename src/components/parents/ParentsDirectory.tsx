"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Edit3,
  Home,
  IndianRupee,
  KeyRound,
  Loader2,
  Phone,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import {
  InlineErrorState,
  SkeletonBar,
  TableSkeletonRows,
} from "@/components/ui/AsyncStates";
import { ModalPortal } from "@/components/ui/ModalPortal";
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
  const [duesResolved, setDuesResolved] = useState(false);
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
  const [isResettingPwd, setIsResettingPwd] = useState(false);

  async function handleResetParentPassword() {
    if (!editing) return;
    if (
      !window.confirm(
        `Reset Parent Portal password for ${editing.father_name} (${editing.family_code})?\n\nThey will be able to create a fresh password on /portal/login using their child's first name.`
      )
    ) {
      return;
    }
    setIsResettingPwd(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/school/parents/${editing.id}/reset-password`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || "Failed to reset parent password.");
        return;
      }
      setNotice(json.message || "Parent portal password reset successfully.");
      setEditing(null);
    } finally {
      setIsResettingPwd(false);
    }
  }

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
      setDuesResolved(true);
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
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-3.5 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Top Pinned Zone: Header + KPIs + Search/Filter Toolbar */}
      <div className="shrink-0 space-y-3 border-b border-[var(--border)] pb-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        {/* Header */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-[#171717] dark:text-[#F5F5F5] sm:text-2xl">
              Parents &amp; Guardians Directory
            </h1>
            <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A1A1AA] sm:text-sm">
              Unified household directory synced directly with Family Fee Ledger &amp; siblings.
            </p>
          </div>
          <Link
            href="/dashboard/admissions"
            className="nz-accent-btn inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold shadow-[var(--shadow-card)]"
          >
            <Plus className="h-3.5 w-3.5 stroke-[1.75]" />
            <span>Admit Student</span>
          </Link>
        </div>

        {/* KPI Strip (Shimmer while loading — never flashes "Restricted") */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#737373] dark:text-[#A1A1AA]">
                Total Families
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] dark:text-[#A1A1AA]">
                <Home className="h-3.5 w-3.5 stroke-[1.75]" />
              </span>
            </div>
            <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums text-[#171717] dark:text-[#F5F5F5]">
              {!hasLoaded && (isLoading || !error) ? (
                <SkeletonBar className="h-6 w-16" />
              ) : !hasLoaded && error ? (
                "—"
              ) : (
                kpis.totalFamilies.toLocaleString("en-IN")
              )}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#737373] dark:text-[#A1A1AA]">
                Sibling Households
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] dark:text-[#A1A1AA]">
                <Users className="h-3.5 w-3.5 stroke-[1.75]" />
              </span>
            </div>
            <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums text-[#171717] dark:text-[#F5F5F5]">
              {!hasLoaded && (isLoading || !error) ? (
                <SkeletonBar className="h-6 w-16" />
              ) : !hasLoaded && error ? (
                "—"
              ) : (
                kpis.siblingHouseholds.toLocaleString("en-IN")
              )}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#737373] dark:text-[#A1A1AA]">
                Families With Dues
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] dark:text-[#A1A1AA]">
                <IndianRupee className="h-3.5 w-3.5 stroke-[1.75]" />
              </span>
            </div>
            <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums text-[#171717] dark:text-[#F5F5F5]">
              {(!hasLoaded && (isLoading || !error)) ||
              (isLoading && !duesResolved) ||
              (canViewDues && kpis.familiesWithDues === null && !error) ? (
                <SkeletonBar className="h-6 w-16" />
              ) : !hasLoaded && error ? (
                "—"
              ) : duesResolved && !canViewDues ? (
                <span className="text-sm font-medium text-[#737373] dark:text-[#A1A1AA]">
                  Restricted
                </span>
              ) : (
                (kpis.familiesWithDues ?? 0).toLocaleString("en-IN")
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
            compact
          />
        )}
        {notice && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-500/25 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Search & Filter Toolbar */}
        <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#737373]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search father, mother, guardian, phone, family code, or child..."
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] py-1.5 pl-8 pr-3 text-xs text-[#171717] placeholder:text-[#737373] focus:border-[#171717] focus:bg-[var(--surface)] focus:outline-none dark:text-[#F5F5F5]"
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
                className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  filter === pill.id
                    ? "border-[#171717] bg-[#171717] text-white dark:border-[#F5F5F5] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
                    : "border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] hover:border-[var(--border-hover)] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Scrollable Data Table Card */}
      <div
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]"
        aria-busy={isLoading}
      >
        {hasLoaded && isLoading && (
          <div
            role="status"
            aria-live="polite"
            className="flex shrink-0 items-center gap-2 border-b border-indigo-200/70 bg-indigo-50/80 px-4 py-1.5 text-[11px] font-semibold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-950/40 dark:text-indigo-300"
          >
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>Updating families...</span>
          </div>
        )}
        <div className="sidebar-scroll h-full flex-1 overflow-auto">
          <table className="min-w-full divide-y divide-[var(--border)] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-[0.05em] text-[#52525B] shadow-[0_1px_0_var(--border)] dark:bg-[#171717] dark:text-[#A1A1AA]">
              <tr className="lg:divide-x lg:divide-[var(--border)]/60">
                <th className="min-w-[180px] px-4 py-3">Father / Mother</th>
                <th className="min-w-[150px] max-w-[200px] px-4 py-3">Village / Address</th>
                <th className="min-w-[160px] whitespace-nowrap px-4 py-3">Phone &amp; WhatsApp</th>
                <th className="min-w-[190px] px-4 py-3">Linked Children</th>
                {canViewDues && (
                  <th className="w-[150px] whitespace-nowrap px-4 py-3 text-right">Fee Status</th>
                )}
                <th className="sticky right-0 z-20 w-[112px] whitespace-nowrap border-l border-[var(--border)] bg-[#FAFAFA] px-4 py-3 text-right shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)] dark:bg-[#171717]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody
              className={`divide-y divide-[var(--border)] bg-[var(--surface)] transition-opacity duration-150 ${
                hasLoaded && isLoading ? "opacity-70" : "opacity-100"
              }`}
            >
              {!hasLoaded && isLoading ? (
                <TableSkeletonRows rows={8} cols={canViewDues ? 6 : 5} />
              ) : !hasLoaded && error ? (
                <tr>
                  <td
                    colSpan={canViewDues ? 6 : 5}
                    className="py-14 text-center text-sm text-[#737373] dark:text-[#A1A1AA]"
                  >
                    Unable to load household records. Use Retry above to try again.
                  </td>
                </tr>
              ) : hasLoaded && !isLoading && !error && families.length === 0 ? (
                <tr>
                  <td
                    colSpan={canViewDues ? 6 : 5}
                    className="py-16 text-center text-sm text-[#737373] dark:text-[#A1A1AA]"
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
                    <tr
                      key={fam.id}
                      className="hover:bg-[var(--surface-muted)] lg:divide-x lg:divide-[var(--border)]/60"
                    >
                      <td className="max-w-[230px] px-4 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#171717] dark:text-[#D4D4D8]">
                            {fam.family_code}
                          </span>
                          {fam.child_count > 1 && (
                            <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                              {fam.child_count} Siblings
                            </span>
                          )}
                        </div>
                        <p
                          title={toTitleCase(fam.father_name)}
                          className="mt-1.5 truncate font-semibold text-[#171717] dark:text-[#F5F5F5]"
                        >
                          {toTitleCase(fam.father_name)}
                        </p>
                        {fam.mother_name && (
                          <p
                            title={`Mother: ${toTitleCase(fam.mother_name)}${fam.mother_occupation ? ` (${fam.mother_occupation})` : ""}`}
                            className="truncate text-[11px] text-[#737373] dark:text-[#A1A1AA]"
                          >
                            Mother: {toTitleCase(fam.mother_name)}
                          </p>
                        )}
                        {fam.father_occupation && (
                          <p
                            title={fam.father_occupation}
                            className="truncate text-[10px] text-[#737373] dark:text-[#71717A]"
                          >
                            {fam.father_occupation}
                          </p>
                        )}
                      </td>

                      <td className="max-w-[210px] px-4 py-3 align-top">
                        {fam.address ? (
                          <p
                            title={fam.address}
                            className="line-clamp-2 text-[11px] leading-relaxed text-[#52525B] dark:text-[#D4D4D8]"
                          >
                            {fam.address}
                          </p>
                        ) : (
                          <span className="text-[11px] italic text-[#737373] dark:text-[#71717A]">
                            —
                          </span>
                        )}
                        {fam.guardian_name && (
                          <p
                            title={`Guardian: ${toTitleCase(fam.guardian_name)}${fam.guardian_relation ? ` (${fam.guardian_relation})` : ""}${fam.guardian_phone ? ` · ${fam.guardian_phone}` : ""}`}
                            className="mt-1 truncate text-[10px] text-[#737373] dark:text-[#A1A1AA]"
                          >
                            Gdn: {toTitleCase(fam.guardian_name)}
                          </p>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 align-top">
                        <p className="font-mono font-semibold tabular-nums text-[#171717] dark:text-[#F5F5F5]">
                          {fam.primary_phone}
                        </p>
                        {fam.alt_phone && (
                          <p className="mt-0.5 font-mono text-[10px] tabular-nums text-[#737373] dark:text-[#A1A1AA]">
                            Alt: {fam.alt_phone}
                          </p>
                        )}
                        {fam.email && (
                          <p
                            title={fam.email}
                            className="mt-0.5 max-w-[180px] truncate text-[10px] text-[#737373] dark:text-[#A1A1AA]"
                          >
                            {fam.email}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top">
                        {fam.children.length === 0 ? (
                          <span className="text-[11px] italic text-[#737373] dark:text-[#71717A]">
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
                                title={`${toTitleCase(child.full_name)} · ${child.class_label}`}
                                className="inline-flex max-w-[200px] items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-[11px] font-medium text-[#171717] transition-colors hover:border-[var(--border-hover)] hover:bg-[var(--surface-subtle)] dark:text-[#F5F5F5]"
                              >
                                <span className="truncate">
                                  {toTitleCase(child.full_name)}
                                </span>
                                <span className="shrink-0 rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0.5 font-mono text-[9px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                                  {child.class_label}
                                </span>
                              </Link>
                            ))}
                          </div>
                        )}
                      </td>

                      {canViewDues && (
                        <td className="whitespace-nowrap px-4 py-3 text-right align-top tabular-nums">
                          {(fam.pending_dues ?? 0) > 0 ? (
                            <div className="flex flex-col items-end gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 dark:border-amber-500/25 dark:text-amber-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                {formatINR(fam.pending_dues ?? 0)}
                              </span>
                              {firstChild && (
                                <Link
                                  href={`/dashboard/fees?tab=collect&studentId=${encodeURIComponent(
                                    firstChild.id
                                  )}`}
                                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[10px] font-semibold text-[#171717] hover:border-[var(--border-hover)] hover:bg-[var(--surface-muted)] dark:text-[#F5F5F5]"
                                >
                                  <span>Open Fee Ledger</span>
                                  <ArrowRight className="h-2.5 w-2.5" />
                                </Link>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-500/25 dark:text-emerald-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              Cleared
                            </span>
                          )}
                        </td>
                      )}

                      <td className="sticky right-0 z-10 whitespace-nowrap border-l border-[var(--border)] bg-[var(--surface)] px-4 py-3 align-top shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]">
                        <div className="flex items-center justify-end gap-1">
                          <a
                            href={`tel:+91${fam.primary_phone.replace(/[^\d]/g, "").slice(-10)}`}
                            title="Call Parent"
                            aria-label={`Call ${fam.father_name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[#52525B] transition-colors hover:border-[var(--border-hover)] hover:bg-[var(--surface-muted)] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
                          >
                            <Phone className="h-3.5 w-3.5 stroke-[1.75]" />
                          </a>
                          <a
                            href={buildWhatsAppUrl(fam.primary_phone, waMessage)}
                            target="_blank"
                            rel="noreferrer"
                            title="Message on WhatsApp"
                            aria-label={`WhatsApp ${fam.father_name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-300/80 bg-emerald-100 text-[#16A34A] transition-colors hover:bg-emerald-200 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-[#25D366] dark:hover:bg-emerald-500/30"
                          >
                            <WhatsAppIcon className="h-3.5 w-3.5" />
                          </a>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openEdit(fam)}
                              title="Edit Guardian Details"
                              aria-label={`Edit guardian details for ${fam.father_name}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[#52525B] transition-colors hover:border-[var(--border-hover)] hover:bg-[var(--surface-muted)] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
                            >
                              <Edit3 className="h-3.5 w-3.5 stroke-[1.75]" />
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
      <ModalPortal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        ariaLabel="Edit Family and Guardian Details"
        maxWidthClass="max-w-2xl"
      >
        {editing && (
          <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-[#262626]">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Edit Family &amp; Guardian Details
                </h2>
                <p className="text-xs text-slate-500">{editing.family_code}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close edit guardian dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="sidebar-scroll grid flex-1 grid-cols-1 gap-3 overflow-y-auto p-6 sm:grid-cols-2">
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

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-6 py-4 dark:border-[#262626]">
              <button
                type="button"
                disabled={isResettingPwd || isSaving}
                onClick={() => void handleResetParentPassword()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
              >
                {isResettingPwd ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <KeyRound className="h-3.5 w-3.5" />
                )}
                Reset Parent Password
              </button>

              <div className="flex items-center gap-2">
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
                  className="nz-accent-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Guardian Info
                </button>
              </div>
            </div>
          </form>
        )}
      </ModalPortal>
    </div>
  );
}
