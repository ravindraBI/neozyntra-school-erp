"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Award,
  FileSpreadsheet,
  FileText,
  Loader2,
  Medal,
  Trophy,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getGradeBadgeClass } from "@/lib/exams/grading";
import type {
  ClassResultsResponse,
  ExamDirectoryItem,
  ExamSchedulesResponse,
} from "@/types/exams";

interface ExamToppersModalProps {
  exam: ExamDirectoryItem | null;
  open: boolean;
  onClose: () => void;
}

const BAR_COLORS = [
  "#059669",
  "#10B981",
  "#0EA5E9",
  "#38BDF8",
  "#6366F1",
  "#F59E0B",
  "#F97316",
  "#E11D48",
];

export function ExamToppersModal({
  exam,
  open,
  onClose,
}: ExamToppersModalProps) {
  const [classes, setClasses] = useState<
    { id: string; name: string; section: string }[]
  >([]);
  const [classId, setClassId] = useState("");
  const [limitMode, setLimitMode] = useState<3 | 10>(3);
  const [results, setResults] = useState<ClassResultsResponse | null>(null);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [loadingResults, setLoadingResults] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !exam) return;
    let cancelled = false;
    async function loadClasses() {
      setLoadingClasses(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/school/exams/schedules?examId=${encodeURIComponent(exam!.id)}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => ({}))) as Partial<
          ExamSchedulesResponse & { error?: string }
        >;
        if (!res.ok) {
          if (!cancelled) setError(json.error || "Failed to load classes.");
          return;
        }
        const scheduledSet = new Set(
          (json.schedules ?? []).map((s) => s.class_id)
        );
        const all = json.classes ?? [];
        const ordered =
          scheduledSet.size > 0
            ? [
                ...all.filter((c) => scheduledSet.has(c.id)),
                ...all.filter((c) => !scheduledSet.has(c.id)),
              ]
            : all;
        if (!cancelled) {
          setClasses(ordered);
          setClassId(ordered[0]?.id ?? "");
        }
      } finally {
        if (!cancelled) setLoadingClasses(false);
      }
    }
    void loadClasses();
    return () => {
      cancelled = true;
    };
  }, [open, exam]);

  useEffect(() => {
    if (!open || !exam || !classId) {
      setResults(null);
      return;
    }
    let cancelled = false;
    async function loadResults() {
      setLoadingResults(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/school/exams/results?examId=${encodeURIComponent(
            exam!.id
          )}&classId=${encodeURIComponent(classId)}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => ({}))) as Partial<
          ClassResultsResponse & { error?: string }
        >;
        if (!res.ok || !json.students) {
          if (!cancelled) setError(json.error || "Failed to load results.");
          return;
        }
        if (!cancelled) setResults(json as ClassResultsResponse);
      } finally {
        if (!cancelled) setLoadingResults(false);
      }
    }
    void loadResults();
    return () => {
      cancelled = true;
    };
  }, [open, exam, classId]);

  const toppers = useMemo(() => {
    if (!results) return [];
    const passed = results.students
      .filter((s) => s.resultStatus === "PASS" && s.rank !== null)
      .sort((a, b) => {
        if ((a.rank ?? 999) !== (b.rank ?? 999)) {
          return (a.rank ?? 999) - (b.rank ?? 999);
        }
        return b.percentage - a.percentage;
      });
    return passed.filter((s) => (s.rank ?? 999) <= limitMode);
  }, [results, limitMode]);

  if (!open || !exam) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Exam Toppers and Grade Distribution"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111827]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-[#0F172A] to-indigo-950 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/30">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight">
                Toppers &amp; Grade Distribution
              </h2>
              <p className="text-xs text-slate-300">{exam.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Controls + Print Jumps */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Class &amp; Section
                </label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  disabled={loadingClasses || classes.length === 0}
                  className="min-w-[180px] rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  {classes.length === 0 ? (
                    <option value="">No classes</option>
                  ) : (
                    classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} - {c.section}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                {([3, 10] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setLimitMode(n)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      limitMode === n
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    Top {n}
                  </button>
                ))}
              </div>
            </div>

            {classId && (
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/dashboard/exams/marksheet-print?examId=${encodeURIComponent(
                    exam.id
                  )}&classId=${encodeURIComponent(classId)}`}
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Print Marksheet</span>
                </Link>
                <Link
                  href={`/dashboard/exams/certificates-print?examId=${encodeURIComponent(
                    exam.id
                  )}&classId=${encodeURIComponent(classId)}`}
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-amber-600"
                >
                  <Award className="h-3.5 w-3.5" />
                  <span>Top-3 Certificates</span>
                </Link>
                <Link
                  href={`/dashboard/exams/report-card?examId=${encodeURIComponent(
                    exam.id
                  )}&classId=${encodeURIComponent(classId)}`}
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Report Cards</span>
                </Link>
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loadingResults || loadingClasses ? (
            <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Computing leaderboard &amp; grade distribution...</span>
            </div>
          ) : !results ? null : (
            <div className="space-y-5">
              {/* Summary KPIs */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-500">
                    Appeared
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-slate-900">
                    {results.summary.appearedCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase text-emerald-700">
                    Passed
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-emerald-700">
                    {results.summary.passedCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase text-rose-700">
                    Failed
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-rose-700">
                    {results.summary.failedCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase text-amber-800">
                    Incomplete
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-amber-800">
                    {results.summary.incompleteCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase text-indigo-700">
                    Pass %
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-indigo-700">
                    {results.summary.passPercentage !== null
                      ? `${results.summary.passPercentage}%`
                      : "—"}
                  </p>
                </div>
              </div>

              <div className="grid gap-5 lg:grid-cols-12">
                {/* Leaderboard */}
                <div className="rounded-2xl border border-slate-200 bg-white lg:col-span-7">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                      Top {limitMode} Leaderboard (PASS Students Only)
                    </h3>
                    <span className="text-[11px] text-slate-400">
                      {results.classItem.name} - {results.classItem.section}
                    </span>
                  </div>
                  {toppers.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-500">
                      No ranked PASS students found yet for this class.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {toppers.map((st) => {
                        const rank = st.rank ?? 0;
                        const medalCls =
                          rank === 1
                            ? "bg-amber-100 text-amber-700 ring-amber-300"
                            : rank === 2
                              ? "bg-slate-200 text-slate-700 ring-slate-300"
                              : rank === 3
                                ? "bg-orange-100 text-orange-700 ring-orange-300"
                                : "bg-indigo-50 text-indigo-700 ring-indigo-200";
                        return (
                          <div
                            key={st.student_id}
                            className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-extrabold ring-1 ring-inset ${medalCls}`}
                              >
                                {rank <= 3 ? (
                                  <Medal className="h-3.5 w-3.5" />
                                ) : (
                                  rank
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-bold text-slate-900">
                                  #{rank} · {st.full_name}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  Roll {st.roll_no || "—"}
                                  {st.scholar_no
                                    ? ` · Sch ${st.scholar_no}`
                                    : ""}
                                </p>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2 text-right">
                              <div>
                                <p className="font-mono font-extrabold text-slate-900">
                                  {st.percentage.toFixed(2)}%
                                </p>
                                <p className="font-mono text-[10px] text-slate-500">
                                  {st.totalObtained}/{st.totalMax}
                                </p>
                              </div>
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ring-1 ring-inset ${getGradeBadgeClass(
                                  st.overallGrade
                                )}`}
                              >
                                {st.overallGrade}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Grade Distribution Bar Chart */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-5">
                  <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-700">
                    Grade Breakdown
                  </h3>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={results.summary.gradeDistribution}
                        margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis
                          dataKey="grade"
                          tick={{ fontSize: 11, fontWeight: 700 }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11 }}
                        />
                        <Tooltip />
                        <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                          {results.summary.gradeDistribution.map((_, idx) => (
                            <Cell
                              key={idx}
                              fill={BAR_COLORS[idx % BAR_COLORS.length]}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
