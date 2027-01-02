"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Loader2,
  Minus,
  Pencil,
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
import { fetchStudentsWithOfflineFallback } from "@/lib/offline/fetchers";
import type {
  StudentDirectoryItem,
  StudentIdFilter,
  StudentIdFilterCounts,
  StudentsListResponse,
} from "@/types/students";
import { StudentDrawer, type StudentDrawerInitialMode } from "./StudentDrawer";

type StatusTab = "active" | "tc_issued" | "discontinued" | "all";

const STATUS_TABS: { key: StatusTab; label: string }[] = [
  { key: "active", label: "Active" },
  { key: "tc_issued", label: "TC Issued" },
  { key: "discontinued", label: "Discontinued" },
  { key: "all", label: "All" },
];

const ID_FILTER_CHIPS: { key: StudentIdFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "missing_apaar", label: "Missing APAAR" },
  { key: "missing_samagra", label: "Missing Samagra" },
  { key: "missing_pen", label: "Missing PEN" },
  { key: "missing_scholar", label: "Missing Scholar No" },
  { key: "missing_bank", label: "Missing Bank" },
  { key: "missing_photo", label: "Missing Photo" },
];

const EMPTY_ID_COUNTS: StudentIdFilterCounts = {
  all: 0,
  missing_apaar: 0,
  missing_samagra: 0,
  missing_pen: 0,
  missing_scholar: 0,
  missing_bank: 0,
  missing_photo: 0,
};

function getStatusBadge(status: string) {
  switch (status) {
    case "active":
      return {
        label: "Active",
        cls: "border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/25 dark:text-emerald-400",
      };
    case "tc_issued":
      return {
        label: "TC Issued",
        cls: "border-amber-200 bg-amber-500/10 text-amber-800 dark:border-amber-500/25 dark:text-amber-400",
      };
    case "discontinued":
      return {
        label: "Discontinued",
        cls: "border-rose-200 bg-rose-500/10 text-rose-700 dark:border-rose-500/25 dark:text-rose-400",
      };
    default:
      return {
        label: status,
        cls: "border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] dark:text-[#A1A1AA]",
      };
  }
}

export function StudentsView() {
  const { school, activeSessionId, activeSession, profile } = useSchoolContext();
  const isSchoolAdmin =
    profile.role === "school_admin" || profile.role === "clerk";

  const [students, setStudents] = useState<StudentDirectoryItem[]>([]);
  const [classes, setClasses] = useState<
    { id: string; name: string; section: string }[]
  >([]);
  const [statusCounts, setStatusCounts] = useState({
    all: 0,
    active: 0,
    tc_issued: 0,
    discontinued: 0,
  });
  const [idFilterCounts, setIdFilterCounts] =
    useState<StudentIdFilterCounts>(EMPTY_ID_COUNTS);
  const [sessionLabel, setSessionLabel] = useState<string | null>(
    activeSession?.name ?? null
  );

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [statusTab, setStatusTab] = useState<StatusTab>("active");
  const [idFilter, setIdFilter] = useState<StudentIdFilter>("all");
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [total, setTotal] = useState(0);

  const [isLoading, setIsLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [drawerStudentId, setDrawerStudentId] = useState<string | null>(null);
  const [drawerMode, setDrawerMode] =
    useState<StudentDrawerInitialMode>("overview");

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const swrKey = useMemo(() => {
    const params = new URLSearchParams();
    if (activeSessionId) params.set("sessionId", activeSessionId);
    if (searchQuery) params.set("search", searchQuery);
    if (classFilter !== "all") params.set("classId", classFilter);
    params.set("status", statusTab);
    if (idFilter !== "all") params.set("idFilter", idFilter);
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    return `/api/school/students?${params.toString()}`;
  }, [activeSessionId, searchQuery, classFilter, statusTab, idFilter, page]);

  const {
    data: swrData,
    error: swrError,
    isLoading: swrLoading,
    isValidating: swrValidating,
    mutate: mutateStudents,
  } = useSWR<StudentsListResponse>(
    swrKey,
    (url: string) =>
      fetchStudentsWithOfflineFallback({
        url,
        schoolId: school.id,
        role: profile.role,
        sessionId: activeSessionId,
        sessionName: activeSession?.name ?? null,
        search: searchQuery,
        classId: classFilter,
        status: statusTab,
        idFilter,
        page,
        pageSize,
      }),
    { keepPreviousData: true }
  );

  useEffect(() => {
    setIsLoading(swrLoading && !swrData);
  }, [swrLoading, swrData]);

  useEffect(() => {
    if (swrError) {
      setError(
        swrError instanceof Error
          ? swrError.message
          : "Failed to load students."
      );
    }
  }, [swrError]);

  useEffect(() => {
    if (!swrData?.students) return;
    setError(null);
    setStudents(swrData.students);
    setTotal(swrData.total ?? 0);
    setClasses(swrData.classes ?? []);
    setSessionLabel(swrData.activeSessionName ?? activeSession?.name ?? null);
    if (swrData.statusCounts) setStatusCounts(swrData.statusCounts);
    if (swrData.idFilterCounts) setIdFilterCounts(swrData.idFilterCounts);
    setHasLoaded(true);
  }, [swrData, activeSession?.name]);

  const fetchStudents = useCallback(async () => {
    await mutateStudents();
  }, [mutateStudents]);

  function openDrawer(id: string, mode: StudentDrawerInitialMode) {
    setDrawerStudentId(id);
    setDrawerMode(mode);
  }

  async function handleExportExcel() {
    setIsExporting(true);
    setError(null);
    try {
      const collected: StudentDirectoryItem[] = [];
      let currentPage = 1;
      let totalExpected = 1;

      while (collected.length < totalExpected && currentPage <= 50) {
        const params = new URLSearchParams();
        if (activeSessionId) params.set("sessionId", activeSessionId);
        if (searchQuery) params.set("search", searchQuery);
        if (classFilter !== "all") params.set("classId", classFilter);
        params.set("status", statusTab);
        if (idFilter !== "all") params.set("idFilter", idFilter);
        params.set("page", String(currentPage));
        params.set("pageSize", "200");

        const res = await fetch(`/api/school/students?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          throw new Error(`Export failed (HTTP ${res.status}).`);
        }
        const data = (await res.json()) as StudentsListResponse;
        collected.push(...data.students);
        totalExpected = data.total;
        if (data.students.length === 0) break;
        currentPage += 1;
      }

      if (collected.length === 0) {
        setError("No students to export with the current filters.");
        return;
      }

      const exportRows = collected.map((s) => ({
        admission_no: s.admission_no,
        scholar_no: s.scholar_no ?? "",
        full_name: s.full_name,
        class_name: s.class_name ?? "",
        section: s.class_section ?? "",
        roll_no: s.roll_no ?? "",
        father_name: s.father_name,
        mother_name: s.mother_name ?? "",
        phone: s.phone,
        family_code: s.family_code ?? "",
        gender: s.gender ?? "",
        dob: s.dob ?? "",
        blood_group: s.blood_group ?? "",
        category: s.category ?? "",
        caste: s.caste ?? "",
        religion: s.religion ?? "",
        apaar_id: s.apaar_id ?? "",
        pen_no: s.pen_no ?? "",
        samagra_id: s.samagra_id ?? "",
        family_samagra_id: s.family_samagra_id ?? "",
        aadhaar_masked: s.aadhaar_masked ?? "",
        bank_name: s.bank_name ?? "",
        bank_ifsc: s.bank_ifsc ?? "",
        has_bank: s.has_bank ? "Yes" : "No",
        has_photo: s.photo_url ? "Yes" : "No",
        transport_opted: s.transport_opted ? "Yes" : "No",
        transport_route: s.transport_route ?? "",
        address: s.address ?? "",
        status: s.status,
      }));

      const XLSX = await import("xlsx");
      const ws = XLSX.utils.json_to_sheet(exportRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Students");
      const fileLabel = (sessionLabel ?? "session").replace(
        /[^a-zA-Z0-9_-]/g,
        "_"
      );
      const filterSuffix = idFilter === "all" ? statusTab : `${statusTab}-${idFilter}`;
      XLSX.writeFile(wb, `students-${fileLabel}-${filterSuffix}.xlsx`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to export Excel file."
      );
    } finally {
      setIsExporting(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-3.5 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Top Pinned Zone */}
      <div className="shrink-0 space-y-3 border-b border-[var(--border)] pb-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-[#171717] dark:text-[#F5F5F5] sm:text-2xl">
              Students Directory &amp; MP ID Tracker
            </h1>
            <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A1A1AA] sm:text-sm">
              Enrolled students for session{" "}
              <span className="font-semibold text-[#171717] dark:text-[#E5E5E5]">
                {sessionLabel ?? "Not set"}
              </span>
              . Click any row for 360° profile overview.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExporting || total === 0}
              className="ui-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[#171717] shadow-[var(--shadow-card)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-muted)] disabled:opacity-60 dark:text-[#F5F5F5]"
            >
              {isExporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5 stroke-[1.75]" />
              )}
              <span>Export Filtered List (.xlsx)</span>
            </button>

            {isSchoolAdmin && (
              <Link
                href="/dashboard/admissions"
                className="nz-accent-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold shadow-[var(--shadow-card)]"
              >
                <Plus className="h-3.5 w-3.5 stroke-[1.75]" />
                <span>New Admission</span>
              </Link>
            )}
          </div>
        </div>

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
            onRetry={() => void fetchStudents()}
            retrying={swrValidating}
            compact
          />
        )}

        {/* Filter / Search / ID Completeness Toolbar */}
        <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
          <div className="flex flex-col gap-2.5 border-b border-[var(--border)] p-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {STATUS_TABS.map((tab) => {
                const selected = statusTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setStatusTab(tab.key);
                      setPage(1);
                    }}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      selected
                        ? "border-[#171717] bg-[#171717] text-white dark:border-[#F5F5F5] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
                        : "border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] hover:border-[var(--border-hover)] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                        selected
                          ? "bg-white/20 text-white dark:bg-black/15 dark:text-[#0A0A0A]"
                          : "bg-[var(--surface)] text-[#52525B] dark:text-[#D4D4D8]"
                      }`}
                    >
                      {!hasLoaded && isLoading ? (
                        <SkeletonBar className="h-2.5 w-6 align-middle" />
                      ) : !hasLoaded && swrError ? (
                        "—"
                      ) : (
                        statusCounts[tab.key].toLocaleString("en-IN")
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                value={classFilter}
                onChange={(e) => {
                  setClassFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold text-[#171717] focus:border-[#171717] focus:outline-none dark:text-[#F5F5F5]"
              >
                <option value="all">All Classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} - {c.section}
                  </option>
                ))}
              </select>

              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#737373]" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search name, adm, scholar, PEN, phone..."
                  className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] py-1.5 pl-8 pr-3 text-xs text-[#171717] placeholder-[#737373] focus:border-[#171717] focus:bg-[var(--surface)] focus:outline-none dark:text-[#F5F5F5]"
                />
              </div>
            </div>
          </div>

          {/* Sleek Monochrome ID-Completeness Chips */}
          <div className="flex flex-wrap items-center gap-1.5 bg-[var(--surface-muted)] px-3 py-2">
            <span className="mr-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#737373] dark:text-[#A1A1AA]">
              ID Completeness:
            </span>
            {ID_FILTER_CHIPS.map((chip) => {
              const selected = idFilter === chip.key;
              const count = idFilterCounts[chip.key];
              const isMissingChip = chip.key !== "all";
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => {
                    setIdFilter(selected && isMissingChip ? "all" : chip.key);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-medium shadow-[0_1px_1px_rgba(0,0,0,0.03)] transition-colors ${
                    selected
                      ? "border-[#171717] bg-[#171717] text-white dark:border-[#F5F5F5] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[#52525B] hover:border-[var(--border-hover)] hover:text-[#171717] dark:text-[#D4D4D8] dark:hover:text-white"
                  }`}
                >
                  {isMissingChip && count > 0 && (
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        selected ? "bg-amber-400 dark:bg-amber-500" : "bg-amber-500"
                      }`}
                    />
                  )}
                  <span>{chip.label}</span>
                  <span
                    className={`rounded px-1 font-mono text-[10px] font-semibold tabular-nums ${
                      selected
                        ? "bg-white/20 text-white dark:bg-black/15 dark:text-[#0A0A0A]"
                        : "bg-[var(--surface-muted)] text-[#52525B] dark:text-[#A1A1AA]"
                    }`}
                  >
                    {!hasLoaded && isLoading ? (
                      <SkeletonBar className="h-2.5 w-5 align-middle" />
                    ) : !hasLoaded && swrError ? (
                      "—"
                    ) : (
                      count.toLocaleString("en-IN")
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scrollable Table Card (ONLY table body scrolls on desktop) */}
      <section
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]"
        aria-busy={swrValidating}
      >
        {hasLoaded && swrValidating && (
          <div
            role="status"
            aria-live="polite"
            className="flex shrink-0 items-center gap-2 border-b border-indigo-200/70 bg-indigo-50/80 px-4 py-1.5 text-[11px] font-semibold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-950/40 dark:text-indigo-300"
          >
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>Updating results...</span>
          </div>
        )}
        <div className="sidebar-scroll relative h-full flex-1 overflow-auto">
          <table className="min-w-full divide-y divide-[var(--border)] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-[0.05em] text-[#52525B] shadow-[0_1px_0_var(--border)] dark:bg-[#171717] dark:text-[#A1A1AA]">
              <tr className="lg:divide-x lg:divide-[var(--border)]/60">
                <th className="w-[108px] whitespace-nowrap px-3.5 py-3">Adm / Scholar</th>
                <th className="min-w-[170px] px-3.5 py-3">Student Name</th>
                <th className="w-[112px] whitespace-nowrap px-3.5 py-3">Class &amp; Roll</th>
                <th className="w-[160px] whitespace-nowrap px-3 py-3">Govt IDs</th>
                <th className="min-w-[168px] px-3.5 py-3">Father &amp; Phone</th>
                <th className="w-[88px] whitespace-nowrap px-3 py-3">Status</th>
                <th className="sticky right-0 z-20 w-[108px] whitespace-nowrap border-l border-[var(--border)] bg-[#FAFAFA] px-3.5 py-3 text-right shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)] dark:bg-[#171717]">
                  Action
                </th>
              </tr>
            </thead>
            <tbody
              className={`divide-y divide-[var(--border)] bg-[var(--surface)] transition-opacity duration-150 ${
                hasLoaded && swrValidating ? "opacity-70" : "opacity-100"
              }`}
            >
              {!hasLoaded && isLoading ? (
                <TableSkeletonRows rows={10} cols={7} />
              ) : !hasLoaded && swrError ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-12 text-center text-sm text-[#737373] dark:text-[#A1A1AA]"
                  >
                    Unable to load students. Use Retry above to try again.
                  </td>
                </tr>
              ) : hasLoaded && !isLoading && !swrError && students.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-12 text-center text-sm text-[#737373] dark:text-[#A1A1AA]"
                  >
                    No students found for the selected filters.
                  </td>
                </tr>
              ) : (
                students.map((s) => {
                  const badge = getStatusBadge(s.status);
                  const hasSiblings = s.sibling_count > 1;
                  const initials = s.full_name
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase() ?? "")
                    .join("");
                  return (
                    <tr
                      key={s.id}
                      onClick={() => openDrawer(s.id, "overview")}
                      className="cursor-pointer hover:bg-[var(--surface-muted)] lg:divide-x lg:divide-[var(--border)]/60"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums">
                        <p className="font-semibold text-[#171717] dark:text-[#F5F5F5]">
                          {s.admission_no}
                        </p>
                        <p className="mt-0.5 text-[10px] text-[#737373] dark:text-[#A1A1AA]">
                          {s.scholar_no ? `Sch: ${s.scholar_no}` : "No Scholar"}
                        </p>
                      </td>
                      <td className="max-w-[260px] px-4 py-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[10px] font-bold text-[#52525B] dark:text-[#D4D4D8]">
                            {s.photo_url ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={s.photo_url}
                                alt={s.full_name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              initials || "S"
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span
                                title={s.full_name}
                                className="truncate font-semibold text-[#171717] dark:text-[#F5F5F5]"
                              >
                                {s.full_name}
                              </span>
                              {hasSiblings && (
                                <span
                                  title={`Family ${s.family_code ?? ""} (${s.sibling_count} students)`}
                                  className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[9px] font-semibold text-[#52525B] dark:text-[#D4D4D8]"
                                >
                                  <Users className="h-2.5 w-2.5 stroke-[1.75]" />
                                  Sibling
                                </span>
                              )}
                            </div>
                            {s.family_code && (
                              <p className="truncate font-mono text-[10px] text-[#737373] dark:text-[#A1A1AA]">
                                {s.family_code}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums">
                        <span className="font-semibold text-[#171717] dark:text-[#F5F5F5]">
                          {s.class_name
                            ? `${s.class_name} - ${s.class_section}`
                            : "—"}
                        </span>
                        {s.roll_no && (
                          <span className="ml-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                            Roll {s.roll_no}
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5">
                        {/* Structured 2-column Govt ID micro-grid */}
                        <div className="grid w-[160px] grid-cols-2 gap-1 font-mono text-[10px]">
                          <span
                            className={`inline-flex items-center justify-between rounded border px-1.5 py-0.5 font-semibold ${
                              s.apaar_id
                                ? "border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/25 dark:text-emerald-400"
                                : "border-[var(--border)] bg-[var(--surface-muted)] text-amber-700 dark:text-amber-400"
                            }`}
                          >
                            <span>APAAR</span>
                            {s.apaar_id ? (
                              <Check className="h-2.5 w-2.5 stroke-[2.25]" />
                            ) : (
                              <Minus className="h-2.5 w-2.5 stroke-[2]" />
                            )}
                          </span>
                          <span
                            className={`inline-flex items-center justify-between rounded border px-1.5 py-0.5 font-semibold ${
                              s.samagra_id
                                ? "border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/25 dark:text-emerald-400"
                                : "border-[var(--border)] bg-[var(--surface-muted)] text-amber-700 dark:text-amber-400"
                            }`}
                          >
                            <span>SAM</span>
                            {s.samagra_id ? (
                              <Check className="h-2.5 w-2.5 stroke-[2.25]" />
                            ) : (
                              <Minus className="h-2.5 w-2.5 stroke-[2]" />
                            )}
                          </span>
                          <span
                            className={`inline-flex items-center justify-between rounded border px-1.5 py-0.5 font-semibold ${
                              s.pen_no
                                ? "border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/25 dark:text-emerald-400"
                                : "border-[var(--border)] bg-[var(--surface-muted)] text-amber-700 dark:text-amber-400"
                            }`}
                          >
                            <span>PEN</span>
                            {s.pen_no ? (
                              <Check className="h-2.5 w-2.5 stroke-[2.25]" />
                            ) : (
                              <Minus className="h-2.5 w-2.5 stroke-[2]" />
                            )}
                          </span>
                          <span
                            title={s.aadhaar_masked || "Aadhaar not saved"}
                            className="inline-flex items-center justify-center truncate rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[9px] tabular-nums text-[#52525B] dark:text-[#A1A1AA]"
                          >
                            {s.aadhaar_masked ? s.aadhaar_masked.slice(-4).padStart(8, "·") : "UID —"}
                          </span>
                        </div>
                      </td>
                      <td
                        className="max-w-[230px] px-4 py-3 text-xs"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <p
                          title={s.father_name}
                          className="truncate font-medium text-[#171717] dark:text-[#F5F5F5]"
                        >
                          {s.father_name}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap">
                          <a
                            href={`tel:${s.phone}`}
                            className="inline-flex items-center gap-1 font-mono tabular-nums text-[#52525B] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
                          >
                            <Phone className="h-3 w-3 stroke-[1.75]" />
                            <span>{s.phone}</span>
                          </a>
                          <a
                            href={`https://wa.me/91${s.phone}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Open WhatsApp chat"
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-300/80 bg-emerald-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 transition hover:bg-emerald-200/80 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300 dark:hover:bg-emerald-500/30"
                          >
                            <WhatsAppIcon className="h-3 w-3 text-[#16A34A] dark:text-[#25D366]" />
                            <span>WA</span>
                          </a>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td
                        className="sticky right-0 z-10 whitespace-nowrap border-l border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-right shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDrawer(s.id, "overview")}
                            aria-label={`View 360 profile for ${s.full_name}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[#171717] hover:bg-[var(--surface-muted)] dark:text-[#F5F5F5]"
                          >
                            <Eye className="h-3 w-3 stroke-[1.75]" />
                            <span>360°</span>
                          </button>
                          {isSchoolAdmin && (
                            <button
                              type="button"
                              onClick={() => openDrawer(s.id, "edit")}
                              aria-label={`Edit ${s.full_name}`}
                              title="Edit student profile"
                              className="inline-flex items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[#52525B] hover:bg-[var(--surface-muted)] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
                            >
                              <Pencil className="h-3 w-3 stroke-[1.75]" />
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

        {/* Pinned Pagination Footer */}
        {total > 0 && (
          <div className="flex shrink-0 items-center justify-between border-t border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2.5 text-xs text-[#52525B] dark:text-[#A1A1AA]">
            <span className="tabular-nums">
              Showing{" "}
              <strong className="text-[#171717] dark:text-[#F5F5F5]">
                {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)}
              </strong>{" "}
              of{" "}
              <strong className="text-[#171717] dark:text-[#F5F5F5]">
                {total}
              </strong>{" "}
              students
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[#171717] hover:bg-[var(--surface-subtle)] disabled:opacity-50 dark:text-[#F5F5F5]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <span className="px-2 font-semibold tabular-nums text-[#171717] dark:text-[#F5F5F5]">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[#171717] hover:bg-[var(--surface-subtle)] disabled:opacity-50 dark:text-[#F5F5F5]"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      <StudentDrawer
        studentId={drawerStudentId}
        initialMode={drawerMode}
        activeSessionId={activeSessionId}
        classes={classes}
        canEdit={isSchoolAdmin}
        onClose={() => setDrawerStudentId(null)}
        onSaved={async (msg) => {
          setNotice(msg);
          await fetchStudents();
        }}
      />
    </div>
  );
}
