"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Award,
  BarChart3,
  ClipboardCheck,
  Download,
  Eye,
  FileCheck2,
  GraduationCap,
  IdCard,
  IndianRupee,
  Loader2,
  Printer,
  ScrollText,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { getTodayIstString } from "@/lib/attendance/format";

interface ExamOption {
  id: string;
  name: string;
}

interface ReportSummaryMetric {
  label: string;
  value: string;
}

interface PreviewState {
  key: string;
  title: string;
  period: string;
  filename: string;
  summary: ReportSummaryMetric[];
  rows: Record<string, unknown>[];
  columns: string[];
}

export function ReportsHub() {
  const { activeSessionId, profile, school, settings } = useSchoolContext();
  const isTeacher = profile.role === "teacher";
  const isAdmin = profile.role === "school_admin";

  const today = getTodayIstString();
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [examId, setExamId] = useState("");
  const [stageFilter, setStageFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");
  const [availableActions, setAvailableActions] = useState<string[]>([]);
  const [exams, setExams] = useState<ExamOption[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [previewBusyKey, setPreviewBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const previewSectionRef = useRef<HTMLElement | null>(null);
  const [previewAnnouncement, setPreviewAnnouncement] = useState("");

  useEffect(() => {
    if (!preview) return;
    setPreviewAnnouncement(
      `Preview loaded for ${preview.title} (${preview.rows.length} rows).`
    );
    const frame = window.requestAnimationFrame(() => {
      const el = previewSectionRef.current;
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [preview]);

  useEffect(() => {
    const qs = activeSessionId
      ? `?sessionId=${encodeURIComponent(activeSessionId)}`
      : "";
    fetch(`/api/school/exams${qs}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { exams?: ExamOption[] } | null) => {
        if (d?.exams) {
          setExams(d.exams);
          setExamId((prev) => prev || d.exams?.[0]?.id || "");
        }
      })
      .catch(() => undefined);
  }, [activeSessionId]);

  async function fetchReportPayload(key: string) {
    const params = new URLSearchParams({ report: key, from, to });
    if (activeSessionId) params.set("sessionId", activeSessionId);
    if (key === "exam_results" && examId) params.set("examId", examId);
    if (key === "admissions_report" && stageFilter !== "all") {
      params.set("stage", stageFilter);
    }
    if (key === "activity_log" && actionFilter !== "all") {
      params.set("action", actionFilter);
    }

    const res = await fetch(`/api/school/reports/export?${params.toString()}`, {
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as {
      title?: string;
      period?: string;
      summary?: ReportSummaryMetric[];
      actions?: string[];
      rows?: Record<string, unknown>[];
      filename?: string;
      error?: string;
    };
    if (!res.ok || !json.rows) {
      throw new Error(json.error || "Failed to generate report.");
    }
    if (json.actions && json.actions.length > 0 && actionFilter === "all") {
      setAvailableActions(json.actions);
    }
    return json;
  }

  async function exportToExcel(rows: Record<string, unknown>[], filename: string) {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Report");
    XLSX.writeFile(wb, filename);
  }

  async function downloadReport(key: string) {
    setBusyKey(key);
    setError(null);
    try {
      const json = await fetchReportPayload(key);
      if (!json.rows || json.rows.length === 0) {
        setError("No data rows found for the selected filters.");
        return;
      }
      await exportToExcel(json.rows, json.filename || `${key}.xlsx`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export report.");
    } finally {
      setBusyKey(null);
    }
  }

  async function previewReport(key: string, fallbackTitle: string) {
    setPreviewBusyKey(key);
    setError(null);
    try {
      const json = await fetchReportPayload(key);
      const rows = json.rows ?? [];
      const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
      setPreview({
        key,
        title: json.title || fallbackTitle,
        period: json.period || `${from} to ${to}`,
        filename: json.filename || `${key}.xlsx`,
        summary: json.summary ?? [
          { label: "Total Rows", value: String(rows.length) },
        ],
        rows,
        columns,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load preview.");
    } finally {
      setPreviewBusyKey(null);
    }
  }

  const reports = [
    {
      key: "income_expense",
      title: "Income & Expense Statement",
      desc: "Combines Fee Collections (Cash vs Online, minus Refunds) + account transactions with Net Surplus/Deficit.",
      icon: BarChart3,
      color:
        "border-teal-200/80 bg-teal-100 text-teal-700 dark:border-teal-500/30 dark:bg-teal-500/20 dark:text-teal-300",
      disabled: isTeacher,
      isNew: true,
    },
    {
      key: "staff_list",
      title: "Complete Staff & Teachers Directory",
      desc: "Combined roster of Teachers and Office Staff (Admin, Accountant, Supervisor, Clerk) with roles & joining dates.",
      icon: Users,
      color:
        "border-blue-200/80 bg-blue-100 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/20 dark:text-blue-300",
      disabled: false,
      isNew: true,
    },
    {
      key: "admissions_report",
      title: "Admissions Pipeline & Enrollments",
      desc: "Filterable by stage & date range with Registration/Admission fees collected and conversion rate.",
      icon: UserPlus,
      color:
        "border-fuchsia-200/80 bg-fuchsia-100 text-fuchsia-700 dark:border-fuchsia-500/30 dark:bg-fuchsia-500/20 dark:text-fuchsia-300",
      disabled: isTeacher,
      isNew: true,
    },
    {
      key: "activity_log",
      title: "Admin & Staff Audit Trail",
      desc: "Date-range and action filter over audit logs for Principal accountability (School Admin only).",
      icon: ScrollText,
      color:
        "border-orange-200/80 bg-orange-100 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/20 dark:text-orange-300",
      disabled: !isAdmin,
      isNew: true,
    },
    {
      key: "students",
      title: "Students Master Register",
      desc: "Complete student list with class, roll no, parent phone, category & blood group.",
      icon: GraduationCap,
      color:
        "border-indigo-200/80 bg-indigo-100 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/20 dark:text-indigo-300",
      disabled: false,
      isNew: false,
    },
    {
      key: "fee_collection",
      title: "Fee Collection Register",
      desc: "All completed fee receipts in the selected date range with payment mode.",
      icon: IndianRupee,
      color:
        "border-emerald-200/80 bg-emerald-100 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300",
      disabled: isTeacher,
      isNew: false,
    },
    {
      key: "fee_defaulters",
      title: "Pending Fee Defaulters",
      desc: "Active students with unpaid/partial dues and pending billing periods.",
      icon: IndianRupee,
      color:
        "border-rose-200/80 bg-rose-100 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/20 dark:text-rose-300",
      disabled: isTeacher,
      isNew: false,
    },
    {
      key: "attendance_summary",
      title: "Attendance Summary Report",
      desc: "Present, absent, late, half-day, leave counts & percentage per student.",
      icon: ClipboardCheck,
      color:
        "border-sky-200/80 bg-sky-100 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/20 dark:text-sky-300",
      disabled: false,
      isNew: false,
    },
    {
      key: "exam_results",
      title: "Exam Marks Export",
      desc: "All entered theory, practical & total marks for the selected exam.",
      icon: Award,
      color:
        "border-amber-200/80 bg-amber-100 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300",
      disabled: !examId,
      isNew: false,
    },
    {
      key: "cashbook",
      title: "Daily Accounts Cashbook",
      desc: "Auto-synced fee receipts plus manual income/expense entries.",
      icon: Wallet,
      color:
        "border-violet-200/80 bg-violet-100 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/20 dark:text-violet-300",
      disabled: isTeacher,
      isNew: false,
    },
    {
      key: "tc_records",
      title: "TC & Certificates Register",
      desc: "Issued Transfer, Bonafide & Character certificates with fee status.",
      icon: FileCheck2,
      color:
        "border-slate-300 bg-slate-200/80 text-slate-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200",
      disabled: false,
      isNew: false,
    },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <style jsx global>{`
        @media print {
          @page {
            size: landscape;
            margin: 8mm;
          }
        }
      `}</style>
      <div data-app-chrome="true" className="print:hidden space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Reports Hub
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">
              On-screen previews, 1-click Excel exports (.xlsx), Print PDF statements,
              and direct access to certificates, report cards &amp; ID cards.
            </p>
          </div>
          {preview && (
            <button
              type="button"
              onClick={() => {
                previewSectionRef.current?.scrollIntoView({
                  behavior: "smooth",
                  block: "start",
                });
                previewSectionRef.current?.focus({ preventScroll: true });
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Jump to preview: {preview.title}</span>
            </button>
          )}
        </div>
        <div role="status" aria-live="polite" className="sr-only">
          {previewAnnouncement}
        </div>

        {/* Filters */}
        <div className="erp-card flex flex-wrap items-end gap-3 rounded-2xl p-4 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-slate-500">From</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 font-medium"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-500">To</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 font-medium"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-500">
              Admission Stage
            </label>
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
            >
              <option value="all">All Stages</option>
              <option value="registered">Registered</option>
              <option value="admitted">Admitted</option>
              <option value="enrolled">Enrolled</option>
              <option value="rejected">Rejected</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          {isAdmin && (
            <div>
              <label className="mb-1 block font-semibold text-slate-500">
                Audit Action
              </label>
              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
              >
                <option value="all">All Actions</option>
                {availableActions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="mb-1 block font-semibold text-slate-500">
              Exam (Marks Export)
            </label>
            <select
              value={examId}
              onChange={(e) => setExamId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
            >
              {exams.length === 0 ? (
                <option value="">No exams</option>
              ) : (
                exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {/* 11 Standardized Monochrome Report Cards */}
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {reports.map((r) => {
            const Icon = r.icon;
            const busy = busyKey === r.key;
            const pBusy = previewBusyKey === r.key;
            const isSelected = preview?.key === r.key;
            return (
              <div
                key={r.key}
                className={`flex flex-col justify-between rounded-xl border bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-hover)] hover:shadow-[var(--shadow-card-hover)] ${
                  isSelected
                    ? "border-[#171717] ring-1 ring-[#171717]/20 dark:border-[#F5F5F5] dark:ring-[#F5F5F5]/20"
                    : "border-[var(--border)]"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`nz-icon-well flex h-9 w-9 items-center justify-center rounded-lg border ${r.color}`}
                    >
                      <Icon className="h-4 w-4 stroke-[2]" />
                    </span>
                    {r.isNew && (
                      <span className="rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] text-[#52525B] dark:text-[#A1A1AA]">
                        Preview + PDF
                      </span>
                    )}
                  </div>
                  <h2 className="mt-3 text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
                    {r.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#737373] dark:text-[#A1A1AA]">
                    {r.desc}
                  </p>
                </div>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    disabled={r.disabled || pBusy}
                    onClick={() => void previewReport(r.key, r.title)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#2C2C30] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:hover:border-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-white"
                  >
                    {pBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 stroke-[1.75]" />
                    )}
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    disabled={r.disabled || busy}
                    onClick={() => void downloadReport(r.key)}
                    className="nz-accent-btn inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5 stroke-[1.75]" />
                    )}
                    <span>.xlsx</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Quick Links to Printable Views */}
        <div className="grid gap-3 sm:grid-cols-3">
          <Link
            href="/dashboard/exams?tab=reports"
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-xs font-semibold text-slate-900 shadow-[var(--shadow-card)] transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-[#262626] dark:bg-[#121212] dark:text-[#F5F5F5] dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <span className="inline-flex items-center gap-2.5">
              <span className="nz-icon-well flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200/80 bg-amber-100 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300">
                <Award className="h-4 w-4 stroke-[2]" />
              </span>
              Printable Hall Tickets &amp; Report Cards
            </span>
            <ArrowRight className="h-4 w-4 text-slate-500 dark:text-zinc-400" />
          </Link>
          <Link
            href="/dashboard/id-cards"
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-xs font-semibold text-slate-900 shadow-[var(--shadow-card)] transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-[#262626] dark:bg-[#121212] dark:text-[#F5F5F5] dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <span className="inline-flex items-center gap-2.5">
              <span className="nz-icon-well flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-200/80 bg-indigo-100 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/20 dark:text-indigo-300">
                <IdCard className="h-4 w-4 stroke-[2]" />
              </span>
              WYSIWYG ID Card Studio
            </span>
            <ArrowRight className="h-4 w-4 text-slate-500 dark:text-zinc-400" />
          </Link>
          <Link
            href="/dashboard/tc"
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-xs font-semibold text-slate-900 shadow-[var(--shadow-card)] transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-[#262626] dark:bg-[#121212] dark:text-[#F5F5F5] dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <span className="inline-flex items-center gap-2.5">
              <span className="nz-icon-well flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200/80 bg-emerald-100 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300">
                <FileCheck2 className="h-4 w-4 stroke-[2]" />
              </span>
              TC, Bonafide &amp; Character Print
            </span>
            <ArrowRight className="h-4 w-4 text-slate-500 dark:text-zinc-400" />
          </Link>
        </div>
      </div>

      {/* On-Screen Preview & Forced-White Printable Report Sheet */}
      {preview && (
        <section
          ref={previewSectionRef}
          tabIndex={-1}
          aria-label={`Report preview: ${preview.title}`}
          className="scroll-mt-20 space-y-3 rounded-2xl ring-2 ring-indigo-500/25 ring-offset-2 ring-offset-[var(--surface-canvas)] outline-none focus:ring-indigo-500/50 print:ring-0"
        >
          <div
            data-app-chrome="true"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)] print:hidden"
          >
            <div>
              <p className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
                Preview: {preview.title}
              </p>
              <p className="text-[11px] text-[#737373] dark:text-[#A1A1AA]">
                {preview.period} · {preview.rows.length} row(s)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={preview.rows.length === 0}
                onClick={() =>
                  void exportToExcel(preview.rows, preview.filename)
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 stroke-[1.75]" />
                Export Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="nz-accent-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold"
              >
                <Printer className="h-3.5 w-3.5 stroke-[1.75]" />
                Print / PDF
              </button>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] hover:bg-[var(--surface-subtle)] dark:text-[#A1A1AA]"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            className="print-paper rounded-2xl border border-slate-300 bg-white p-6 text-slate-900 shadow-lg print:w-full print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:p-0 print:shadow-none"
            style={{
              backgroundColor: "#ffffff",
              color: "#0f172a",
              colorScheme: "light",
              WebkitPrintColorAdjust: "exact",
              printColorAdjust: "exact",
            }}
          >
            {/* Printable Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-slate-900 pb-3">
              <div>
                <h2 className="text-lg font-black uppercase tracking-tight text-slate-900">
                  {school.name}
                </h2>
                <p className="text-xs font-bold text-indigo-700">
                  {preview.title}
                </p>
                {school.address && (
                  <p className="text-[11px] text-slate-600">{school.address}</p>
                )}
              </div>
              <div className="text-right text-[11px] text-slate-600">
                <p>
                  <strong>Period:</strong> {preview.period}
                </p>
                <p>
                  <strong>Code:</strong> {school.school_code}
                  {settings?.udise_code ? ` · UDISE: ${settings.udise_code}` : ""}
                </p>
                <p>
                  <strong>Generated:</strong> {today}
                </p>
              </div>
            </div>

            {/* Summary Metrics */}
            {preview.summary.length > 0 && (
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                {preview.summary.map((s) => (
                  <div
                    key={s.label}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                  >
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {s.label}
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900">
                      {s.value}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Preview Table */}
            {preview.rows.length === 0 ? (
              <p className="py-12 text-center text-xs text-slate-500">
                No rows matched the selected filters.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full border-collapse border border-slate-300 text-left text-[11px]">
                  <thead className="bg-slate-100 text-[10px] font-bold uppercase tracking-wide text-slate-700">
                    <tr>
                      <th className="border border-slate-300 px-2 py-2 text-center w-9">
                        #
                      </th>
                      {preview.columns.map((col) => (
                        <th
                          key={col}
                          className="border border-slate-300 px-2.5 py-2 whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row, idx) => (
                      <tr key={idx} className="even:bg-slate-50/50 break-inside-avoid">
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        {preview.columns.map((col) => {
                          const val = row[col];
                          const isNum = typeof val === "number";
                          return (
                            <td
                              key={col}
                              className={`border border-slate-300 px-2.5 py-1.5 ${
                                isNum
                                  ? "text-right font-mono tabular-nums font-medium"
                                  : "max-w-[260px] break-words"
                              }`}
                            >
                              {isNum
                                ? val.toLocaleString("en-IN")
                                : String(val ?? "")}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
