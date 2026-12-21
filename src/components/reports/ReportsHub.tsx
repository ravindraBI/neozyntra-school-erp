"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Award,
  ClipboardCheck,
  Download,
  FileCheck2,
  GraduationCap,
  IdCard,
  IndianRupee,
  Loader2,
  Wallet,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { getTodayIstString } from "@/lib/attendance/format";

interface ExamOption {
  id: string;
  name: string;
}

export function ReportsHub() {
  const { activeSessionId, profile } = useSchoolContext();
  const isTeacher = profile.role === "teacher";

  const today = getTodayIstString();
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [examId, setExamId] = useState("");
  const [exams, setExams] = useState<ExamOption[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  async function downloadReport(key: string) {
    setBusyKey(key);
    setError(null);
    try {
      const params = new URLSearchParams({ report: key, from, to });
      if (activeSessionId) params.set("sessionId", activeSessionId);
      if (key === "exam_results" && examId) params.set("examId", examId);

      const res = await fetch(`/api/school/reports/export?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        rows?: Record<string, unknown>[];
        filename?: string;
        error?: string;
      };
      if (!res.ok || !json.rows) {
        setError(json.error || "Failed to export report.");
        return;
      }
      if (json.rows.length === 0) {
        setError("No data rows found for the selected range.");
        return;
      }
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.json_to_sheet(json.rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Report");
      XLSX.writeFile(wb, json.filename || `${key}.xlsx`);
    } finally {
      setBusyKey(null);
    }
  }

  const reports = [
    {
      key: "students",
      title: "Students Master Register",
      desc: "Complete student list with class, roll no, parent phone, category & blood group.",
      icon: GraduationCap,
      color: "bg-indigo-50 text-indigo-600",
      disabled: false,
    },
    {
      key: "fee_collection",
      title: "Fee Collection Register",
      desc: "All completed fee receipts in the selected date range with payment mode.",
      icon: IndianRupee,
      color: "bg-emerald-50 text-emerald-600",
      disabled: isTeacher,
    },
    {
      key: "fee_defaulters",
      title: "Pending Fee Defaulters",
      desc: "Active students with unpaid/partial dues and pending billing periods.",
      icon: IndianRupee,
      color: "bg-rose-50 text-rose-600",
      disabled: isTeacher,
    },
    {
      key: "attendance_summary",
      title: "Attendance Summary Report",
      desc: "Present, absent, late, half-day, leave counts & percentage per student.",
      icon: ClipboardCheck,
      color: "bg-sky-50 text-sky-600",
      disabled: false,
    },
    {
      key: "exam_results",
      title: "Exam Marks Export",
      desc: "All entered theory, practical & total marks for the selected exam.",
      icon: Award,
      color: "bg-amber-50 text-amber-600",
      disabled: !examId,
    },
    {
      key: "cashbook",
      title: "Daily Accounts Cashbook",
      desc: "Auto-synced fee receipts plus manual income/expense entries.",
      icon: Wallet,
      color: "bg-violet-50 text-violet-600",
      disabled: isTeacher,
    },
    {
      key: "tc_records",
      title: "TC & Certificates Register",
      desc: "Issued Transfer, Bonafide & Character certificates with fee status.",
      icon: FileCheck2,
      color: "bg-slate-100 text-slate-700",
      disabled: false,
    },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Reports Hub
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          One-click Excel exports and direct access to printable certificates,
          report cards, hall tickets &amp; ID cards.
        </p>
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
            Exam (for Marks Export)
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

      {/* 7 Export Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {reports.map((r) => {
          const Icon = r.icon;
          const busy = busyKey === r.key;
          return (
            <div
              key={r.key}
              className="erp-card erp-card-interactive flex flex-col justify-between rounded-2xl p-5"
            >
              <div>
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${r.color}`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <h2 className="mt-3 text-sm font-bold text-slate-900">
                  {r.title}
                </h2>
                <p className="mt-1 text-xs text-slate-500">{r.desc}</p>
              </div>
              <button
                type="button"
                disabled={r.disabled || busy}
                onClick={() => void downloadReport(r.key)}
                className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B1120] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>Download .xlsx</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Quick Links to Printable Views */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Link
          href="/dashboard/exams?tab=reports"
          className="erp-card erp-card-interactive flex items-center justify-between rounded-2xl p-4 text-xs font-semibold text-slate-800"
        >
          <span className="inline-flex items-center gap-2">
            <Award className="h-4 w-4 text-amber-600" />
            Printable Hall Tickets &amp; Report Cards
          </span>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>
        <Link
          href="/dashboard/id-cards"
          className="erp-card erp-card-interactive flex items-center justify-between rounded-2xl p-4 text-xs font-semibold text-slate-800"
        >
          <span className="inline-flex items-center gap-2">
            <IdCard className="h-4 w-4 text-indigo-600" />
            WYSIWYG ID Card Studio
          </span>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>
        <Link
          href="/dashboard/tc"
          className="erp-card erp-card-interactive flex items-center justify-between rounded-2xl p-4 text-xs font-semibold text-slate-800"
        >
          <span className="inline-flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-emerald-600" />
            TC, Bonafide &amp; Character Print
          </span>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>
      </div>
    </div>
  );
}
