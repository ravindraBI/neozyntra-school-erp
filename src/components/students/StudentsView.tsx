"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Loader2,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import type {
  StudentDirectoryItem,
  StudentsListResponse,
} from "@/types/students";
import { StudentDrawer } from "./StudentDrawer";

type StatusTab = "active" | "tc_issued" | "discontinued" | "all";

const STATUS_TABS: { key: StatusTab; label: string }[] = [
  { key: "active", label: "Active" },
  { key: "tc_issued", label: "TC Issued" },
  { key: "discontinued", label: "Discontinued" },
  { key: "all", label: "All" },
];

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
  const { activeSessionId, activeSession, profile } = useSchoolContext();
  const isSchoolAdmin = profile.role === "school_admin";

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
  const [sessionLabel, setSessionLabel] = useState<string | null>(
    activeSession?.name ?? null
  );

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [statusTab, setStatusTab] = useState<StatusTab>("active");
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [total, setTotal] = useState(0);

  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [drawerStudentId, setDrawerStudentId] = useState<string | null>(null);

  // Debounce search input
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const fetchStudents = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (activeSessionId) params.set("sessionId", activeSessionId);
      if (searchQuery) params.set("search", searchQuery);
      if (classFilter !== "all") params.set("classId", classFilter);
      params.set("status", statusTab);
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));

      const res = await fetch(`/api/school/students?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as Partial<
        StudentsListResponse & { error?: string }
      >;
      if (!res.ok || !data.students) {
        setError(data.error || `Failed to load students (HTTP ${res.status}).`);
        return;
      }
      setStudents(data.students);
      setTotal(data.total ?? 0);
      setClasses(data.classes ?? []);
      setSessionLabel(data.activeSessionName ?? activeSession?.name ?? null);
      if (data.statusCounts) setStatusCounts(data.statusCounts);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error loading students."
      );
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId, activeSession?.name, searchQuery, classFilter, statusTab, page]);

  useEffect(() => {
    void fetchStudents();
  }, [fetchStudents]);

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
        params.set("full", "true");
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
        category: s.category ?? "",
        samagra_id: s.samagra_id ?? "",
        address: s.address ?? "",
        status: s.status,
      }));

      const XLSX = await import("xlsx");
      const ws = XLSX.utils.json_to_sheet(exportRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Students");
      const fileLabel = (sessionLabel ?? "session").replace(/[^a-zA-Z0-9_-]/g, "_");
      XLSX.writeFile(wb, `students-${fileLabel}-${statusTab}.xlsx`);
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
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Students Directory
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Enrolled students for session{" "}
            <span className="font-semibold text-slate-700">
              {sessionLabel ?? "Not set"}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isExporting || total === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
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

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {/* Filter Bar */}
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
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      selected
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-600"
                    }`}
                  >
                    {statusCounts[tab.key]}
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
                placeholder="Search name, adm no, father, phone..."
                className="block w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Adm No</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Class &amp; Roll No</th>
                <th className="px-4 py-3">Father &amp; Phone</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-12 text-center text-sm text-slate-500"
                  >
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-slate-400" />
                    Loading students...
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-12 text-center text-sm text-slate-500"
                  >
                    No students found for the selected filters.
                  </td>
                </tr>
              ) : (
                students.map((s) => {
                  const badge = getStatusBadge(s.status);
                  const hasSiblings = s.sibling_count > 1;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-semibold text-slate-700">
                        {s.admission_no}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">
                            {s.full_name}
                          </span>
                          {hasSiblings && (
                            <span
                              title={`Family ${s.family_code ?? ""} (${s.sibling_count} students)`}
                              className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700"
                            >
                              <Users className="h-2.5 w-2.5" />
                              Sibling
                            </span>
                          )}
                        </div>
                        {s.family_code && (
                          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                            {s.family_code}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs">
                        <span className="font-semibold text-slate-800">
                          {s.class_name ? `${s.class_name} - ${s.class_section}` : "—"}
                        </span>
                        {s.roll_no && (
                          <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                            Roll {s.roll_no}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <p className="font-medium text-slate-800">
                          {s.father_name}
                        </p>
                        <div className="mt-0.5 flex items-center gap-2">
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
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setDrawerStudentId(s.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{isSchoolAdmin ? "View / Edit" : "View"}</span>
                        </button>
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
