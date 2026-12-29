"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Loader2,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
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
        cls: "border-emerald-200 bg-emerald-50 text-emerald-700",
      };
    case "tc_issued":
      return {
        label: "TC Issued",
        cls: "border-amber-200 bg-amber-50 text-amber-800",
      };
    case "discontinued":
      return {
        label: "Discontinued",
        cls: "border-rose-200 bg-rose-50 text-rose-700",
      };
    default:
      return {
        label: status,
        cls: "border-slate-200 bg-slate-100 text-slate-600",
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
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Students Directory &amp; MP ID Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Enrolled students for session{" "}
            <span className="font-semibold text-slate-700">
              {sessionLabel ?? "Not set"}
            </span>
            . Click any student row for 360° profile overview.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isExporting || total === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 sm:text-sm"
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>Export Filtered List (.xlsx)</span>
          </button>

          {isSchoolAdmin && (
            <Link
              href="/dashboard/admissions"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              <span>New Admission</span>
            </Link>
          )}
        </div>
      </div>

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
        <InlineErrorState
          message={error}
          onRetry={() => void fetchStudents()}
          retrying={swrValidating}
        />
      )}

      <section className="erp-card overflow-hidden rounded-2xl">
        {/* Status & Search Bar */}
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between">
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
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    selected
                      ? "bg-[#0F172A] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                      selected
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-600"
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
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - {c.section}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search name, adm, scholar, PEN, phone..."
                className="block w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 sm:text-sm"
              />
            </div>
          </div>
        </div>

        {/* ID-Completeness Quick Filter Bar */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
          <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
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
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  selected
                    ? isMissingChip
                      ? "border-amber-500 bg-amber-500 text-white shadow-xs"
                      : "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                    : isMissingChip && count > 0
                      ? "border-amber-200 bg-amber-50/80 text-amber-800 hover:bg-amber-100"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums ${
                    selected
                      ? "bg-white/25 text-white"
                      : isMissingChip && count > 0
                        ? "bg-amber-200/70 text-amber-900"
                        : "bg-slate-100 text-slate-600"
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

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Adm / Scholar</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Class &amp; Roll</th>
                <th className="px-4 py-3">Govt IDs</th>
                <th className="px-4 py-3">Father &amp; Phone</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {!hasLoaded && isLoading ? (
                <TableSkeletonRows rows={8} cols={7} />
              ) : !hasLoaded && swrError ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-12 text-center text-sm text-slate-500"
                  >
                    Unable to load students. Use Retry above to try again.
                  </td>
                </tr>
              ) : hasLoaded && !isLoading && !swrError && students.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-12 text-center text-sm text-slate-500"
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
                      className="cursor-pointer hover:bg-slate-50/80"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                        <p className="font-bold text-slate-800">
                          {s.admission_no}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {s.scholar_no ? `Sch: ${s.scholar_no}` : "No Scholar"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-indigo-50 text-[10px] font-bold text-indigo-700 ring-1 ring-slate-200">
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
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-slate-900">
                                {s.full_name}
                              </span>
                              {hasSiblings && (
                                <span
                                  title={`Family ${s.family_code ?? ""} (${s.sibling_count} students)`}
                                  className="inline-flex items-center gap-0.5 rounded-full border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-700"
                                >
                                  <Users className="h-2.5 w-2.5" />
                                  Sibling
                                </span>
                              )}
                            </div>
                            {s.family_code && (
                              <p className="font-mono text-[10px] text-slate-400">
                                {s.family_code}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">
                        <span className="font-semibold text-slate-800">
                          {s.class_name
                            ? `${s.class_name} - ${s.class_section}`
                            : "—"}
                        </span>
                        {s.roll_no && (
                          <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                            Roll {s.roll_no}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[10px]">
                        <div className="flex flex-wrap gap-1">
                          <span
                            className={`rounded px-1.5 py-0.5 font-semibold ${
                              s.apaar_id
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {s.apaar_id ? "APAAR ✓" : "APAAR –"}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-semibold ${
                              s.samagra_id
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {s.samagra_id ? "SAM ✓" : "SAM –"}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-semibold ${
                              s.pen_no
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {s.pen_no ? "PEN ✓" : "PEN –"}
                          </span>
                        </div>
                        {s.aadhaar_masked && (
                          <p className="mt-1 font-mono text-[10px] text-slate-500">
                            {s.aadhaar_masked}
                          </p>
                        )}
                      </td>
                      <td
                        className="px-4 py-3 text-xs"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <p className="font-medium text-slate-800">
                          {s.father_name}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <a
                            href={`tel:${s.phone}`}
                            className="inline-flex items-center gap-1 font-mono text-slate-600 hover:text-slate-900"
                          >
                            <Phone className="h-3 w-3" />
                            <span>{s.phone}</span>
                          </a>
                          <a
                            href={`https://wa.me/91${s.phone}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Open WhatsApp chat"
                            className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-2.5 w-2.5" />
                            <span>WA</span>
                          </a>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td
                        className="whitespace-nowrap px-4 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDrawer(s.id, "overview")}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3 w-3" />
                            <span>360°</span>
                          </button>
                          {isSchoolAdmin && (
                            <button
                              type="button"
                              onClick={() => openDrawer(s.id, "edit")}
                              title="Edit student profile"
                              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                            >
                              <Pencil className="h-3 w-3" />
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

        {/* Pagination */}
        {total > 0 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
            <span>
              Showing{" "}
              <strong>
                {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)}
              </strong>{" "}
              of <strong>{total}</strong> students
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <span className="px-2 font-semibold">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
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
