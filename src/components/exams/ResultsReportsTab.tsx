"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  MessageCircle,
  Printer,
  Ticket,
  Trophy,
  Users,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import {
  buildResultWhatsAppUrl,
  getGradeBadgeClass,
} from "@/lib/exams/grading";
import { formatINR } from "@/lib/fees/calc";
import type {
  ClassResultsResponse,
  ClassResultStudentRow,
  ExamDirectoryItem,
  ExamSchedulesResponse,
  HallTicketsResponse,
} from "@/types/exams";
import { ExamToppersModal } from "./ExamToppersModal";

interface ResultsReportsTabProps {
  exams: ExamDirectoryItem[];
  selectedExamId: string;
  onSelectExamId: (examId: string) => void;
  refreshToken: number;
}

function getRankBadgeClass(rank: number): string {
  if (rank === 1) return "bg-amber-100 text-amber-900 ring-amber-400";
  if (rank === 2) return "bg-slate-200 text-slate-800 ring-slate-400";
  if (rank === 3) return "bg-orange-100 text-orange-900 ring-orange-300";
  return "bg-indigo-50 text-indigo-800 ring-indigo-200";
}

export function ResultsReportsTab({
  exams,
  selectedExamId,
  onSelectExamId,
  refreshToken,
}: ResultsReportsTabProps) {
  const router = useRouter();
  const { activeSessionId, profile } = useSchoolContext();
  const canAccess =
    profile.role === "school_admin" || profile.role === "teacher";

  const [subView, setSubView] = useState<"broadsheet" | "hall_tickets">(
    "broadsheet"
  );
  const [classes, setClasses] = useState<
    { id: string; name: string; section: string }[]
  >([]);
  const [classId, setClassId] = useState("");

  const [results, setResults] = useState<ClassResultsResponse | null>(null);
  const [hallData, setHallData] = useState<HallTicketsResponse | null>(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(
    new Set()
  );

  const [isLoadingClasses, setIsLoadingClasses] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toppersOpen, setToppersOpen] = useState(false);

  const loadClasses = useCallback(async () => {
    if (!selectedExamId || !canAccess) return;
    setIsLoadingClasses(true);
    try {
      const res = await fetch(
        `/api/school/exams/schedules?examId=${encodeURIComponent(selectedExamId)}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as Partial<
        ExamSchedulesResponse
      >;
      const list = json.classes ?? [];
      setClasses(list);
      setClassId((prev) =>
        prev && list.some((c) => c.id === prev) ? prev : list[0]?.id ?? ""
      );
    } finally {
      setIsLoadingClasses(false);
    }
  }, [selectedExamId, canAccess]);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses, refreshToken]);

  const loadBroadsheet = useCallback(async () => {
    if (!selectedExamId || !classId || !canAccess) return;
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ examId: selectedExamId, classId });
      if (activeSessionId) params.set("sessionId", activeSessionId);
      const res = await fetch(
        `/api/school/exams/results?${params.toString()}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as Partial<
        ClassResultsResponse & { error?: string }
      >;
      if (!res.ok || !json.students) {
        setError(json.error || "Failed to load class results.");
        return;
      }
      setResults(json as ClassResultsResponse);
    } finally {
      setIsLoading(false);
    }
  }, [selectedExamId, classId, activeSessionId, canAccess]);

  const loadHallTickets = useCallback(async () => {
    if (!selectedExamId || !classId || !canAccess) return;
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ examId: selectedExamId, classId });
      if (activeSessionId) params.set("sessionId", activeSessionId);
      const res = await fetch(
        `/api/school/exams/hall-tickets?${params.toString()}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as Partial<
        HallTicketsResponse & { error?: string }
      >;
      if (!res.ok || !json.students) {
        setError(json.error || "Failed to load hall tickets data.");
        return;
      }
      setHallData(json as HallTicketsResponse);
      setSelectedStudentIds(new Set(json.students.map((s) => s.student_id)));
    } finally {
      setIsLoading(false);
    }
  }, [selectedExamId, classId, activeSessionId, canAccess]);

  useEffect(() => {
    if (subView === "broadsheet") {
      void loadBroadsheet();
    } else {
      void loadHallTickets();
    }
  }, [subView, loadBroadsheet, loadHallTickets, refreshToken]);

  async function handleExportBroadsheetXlsx() {
    if (!results || results.students.length === 0) return;
    setIsExporting(true);
    try {
      const XLSX = await import("xlsx");
      const rows = results.students.map((st) => {
        const row: Record<string, string | number> = {
          "Roll No": st.roll_no ?? "",
          "Admission No": st.admission_no,
          "Student Name": st.full_name,
        };
        for (const sub of st.subjects) {
          row[`${sub.subject_name} (/${sub.max_total})`] = !sub.entered
            ? ""
            : sub.is_absent
              ? "AB"
              : sub.total_marks ?? 0;
        }
        row["Grand Total"] = st.totalObtained;
        row["Max Total"] = st.totalMax;
        row["Percentage %"] = st.percentage;
        row["Grade"] = st.overallGrade;
        row["Rank"] = st.rank ?? "";
        row["Result"] = st.resultStatus;
        row["Attendance %"] = st.attendance.attendancePercentage ?? "";
        return row;
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Result Broadsheet");
      const safe = `${results.exam.name}_${results.classItem.name}-${results.classItem.section}`
        .replace(/[^A-Za-z0-9-_]/g, "_");
      XLSX.writeFile(wb, `Broadsheet_${safe}.xlsx`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export Excel.");
    } finally {
      setIsExporting(false);
    }
  }

  function handleWhatsAppResult(st: ClassResultStudentRow) {
    if (!results) return;
    const url = buildResultWhatsAppUrl({
      phone: st.phone,
      schoolName: results.school.name,
      examName: results.exam.name,
      studentName: st.full_name,
      classLabel: `${results.classItem.name} - ${results.classItem.section}`,
      totalObtained: st.totalObtained,
      totalMax: st.totalMax,
      percentage: st.percentage,
      grade: st.overallGrade,
      rank: st.rank,
      resultStatus: st.resultStatus,
    });
    if (!url) {
      setError(`No valid 10-digit mobile number found for ${st.full_name}.`);
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function handleToggleAllStudents(checked: boolean) {
    if (!hallData) return;
    setSelectedStudentIds(
      checked ? new Set(hallData.students.map((s) => s.student_id)) : new Set()
    );
  }

  function handlePrintSelectedHallTickets() {
    if (!selectedExamId || !classId || selectedStudentIds.size === 0) return;
    const ids = Array.from(selectedStudentIds).join(",");
    router.push(
      `/dashboard/exams/hall-tickets?examId=${encodeURIComponent(
        selectedExamId
      )}&classId=${encodeURIComponent(classId)}&studentIds=${encodeURIComponent(ids)}`
    );
  }

  if (!canAccess) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div>
          <p className="text-sm font-semibold">Access Restricted</p>
          <p className="mt-1 text-xs text-amber-800">
            Results, Report Cards, and Hall Tickets are available to School
            Admin and Teacher accounts.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Sub-view & Filter Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Exam
              </label>
              <select
                value={selectedExamId}
                onChange={(e) => onSelectExamId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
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
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Class &amp; Section
              </label>
              <select
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                disabled={isLoadingClasses || classes.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none disabled:opacity-60"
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
          </div>

          <div className="flex flex-wrap gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSubView("broadsheet")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                subView === "broadsheet"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Award className="h-3.5 w-3.5" />
              <span>Result Broadsheet &amp; Report Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView("hall_tickets")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                subView === "hall_tickets"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Ticket className="h-3.5 w-3.5" />
              <span>Hall Tickets / Admit Cards</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 sm:text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* SUB-VIEW A: RESULT BROADSHEET & REPORT CARDS */}
      {subView === "broadsheet" && (
        <div className="space-y-5">
          {results && (
            <>
              {/* KPI Strip */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Pass %
                  </p>
                  <p className="mt-2 font-mono text-2xl font-bold text-emerald-700">
                    {results.summary.passPercentage !== null
                      ? `${results.summary.passPercentage}%`
                      : "—"}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Passed / Failed
                  </p>
                  <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
                    <span className="text-emerald-700">
                      {results.summary.passedCount}
                    </span>{" "}
                    /{" "}
                    <span className="text-rose-700">
                      {results.summary.failedCount}
                    </span>
                  </p>
                  {results.summary.pendingCount > 0 && (
                    <p className="mt-1 text-[11px] font-medium text-amber-700">
                      {results.summary.pendingCount} pending marks
                    </p>
                  )}
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Class Average %
                  </p>
                  <p className="mt-2 font-mono text-2xl font-bold text-indigo-700">
                    {results.summary.classAverage !== null
                      ? `${results.summary.classAverage}%`
                      : "—"}
                  </p>
                </div>
                <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-xs">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                    Class Topper
                  </p>
                  {results.summary.topper ? (
                    <>
                      <p className="mt-1.5 truncate text-base font-bold text-slate-900">
                        {results.summary.topper.full_name}
                      </p>
                      <p className="font-mono text-xs font-semibold text-amber-800">
                        {results.summary.topper.percentage.toFixed(2)}%
                      </p>
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-slate-500">—</p>
                  )}
                </div>
              </div>

              {/* Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">
                  {results.classItem.name} - {results.classItem.section} ·{" "}
                  {results.schedules.length} subject(s) scheduled
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setToppersOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    <span>Toppers &amp; Grades</span>
                  </button>
                  <button
                    type="button"
                    disabled={isExporting || results.students.length === 0}
                    onClick={() => void handleExportBroadsheetXlsx()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {isExporting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>Excel (.xlsx)</span>
                  </button>
                  <Link
                    href={`/dashboard/exams/marksheet-print?examId=${encodeURIComponent(
                      selectedExamId
                    )}&classId=${encodeURIComponent(classId)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    <span>Marksheet PDF</span>
                  </Link>
                  <Link
                    href={`/dashboard/exams/marksheet-print?examId=${encodeURIComponent(
                      selectedExamId
                    )}&allClasses=true`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>All Classes PDF</span>
                  </Link>
                  <Link
                    href={`/dashboard/exams/certificates-print?examId=${encodeURIComponent(
                      selectedExamId
                    )}&classId=${encodeURIComponent(classId)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-600"
                  >
                    <Award className="h-3.5 w-3.5" />
                    <span>Top-3 Certificates</span>
                  </Link>
                  <Link
                    href={`/dashboard/exams/report-card?examId=${encodeURIComponent(
                      selectedExamId
                    )}&classId=${encodeURIComponent(classId)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Class Report Cards</span>
                  </Link>
                </div>
              </div>
            </>
          )}

          {/* Broadsheet Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
                <span>Calculating class results &amp; ranks...</span>
              </div>
            ) : !results || results.students.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                <Users className="h-8 w-8 text-slate-300" />
                <p className="text-sm font-semibold text-slate-700">
                  No results available for this selection
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-max divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="sticky left-0 z-10 w-[52px] border-r border-slate-200 bg-slate-50 px-2.5 py-3 text-center">
                        Roll
                      </th>
                      <th className="sticky left-[52px] z-10 min-w-[160px] border-r border-slate-200 bg-slate-50 px-3 py-3">
                        Student
                      </th>
                      {results.schedules.map((sc) => (
                        <th
                          key={sc.id}
                          className="px-2.5 py-3 text-center"
                          title={sc.subject_name}
                        >
                          <div>{sc.subject_code || sc.subject_name.slice(0, 6)}</div>
                          <div className="font-mono text-[10px] font-normal text-slate-400">
                            /{sc.max_total_marks}
                          </div>
                        </th>
                      ))}
                      <th className="border-l border-slate-200 px-3 py-3 text-center">
                        Total
                      </th>
                      <th className="px-3 py-3 text-center">%</th>
                      <th className="px-2.5 py-3 text-center">Grade</th>
                      <th className="px-2.5 py-3 text-center">Rank</th>
                      <th className="px-3 py-3 text-center">Result</th>
                      <th className="px-3 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {results.students.map((st) => (
                      <tr key={st.student_id} className="hover:bg-slate-50">
                        <td className="sticky left-0 z-10 w-[52px] border-r border-slate-200 bg-inherit px-2.5 py-2.5 text-center font-mono font-semibold text-slate-600">
                          {st.roll_no || "—"}
                        </td>
                        <td className="sticky left-[52px] z-10 border-r border-slate-200 bg-inherit px-3 py-2.5 font-semibold text-slate-900">
                          {st.full_name}
                        </td>
                        {st.subjects.map((sub) => (
                          <td
                            key={sub.schedule_id}
                            className="px-2.5 py-2.5 text-center font-mono"
                          >
                            {!sub.entered ? (
                              <span className="text-slate-300">—</span>
                            ) : sub.is_absent ? (
                              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                AB
                              </span>
                            ) : sub.passed === false ? (
                              <span className="rounded bg-rose-100 px-1.5 py-0.5 font-bold text-rose-700">
                                {sub.total_marks}
                              </span>
                            ) : (
                              <span className="font-semibold text-slate-800">
                                {sub.total_marks}
                              </span>
                            )}
                          </td>
                        ))}
                        <td className="border-l border-slate-200 px-3 py-2.5 text-center font-mono font-bold text-slate-900">
                          {st.totalObtained}/{st.totalMax}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono font-bold text-slate-900">
                          {st.percentage.toFixed(2)}%
                        </td>
                        <td className="px-2.5 py-2.5 text-center">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ring-1 ring-inset ${getGradeBadgeClass(
                              st.overallGrade
                            )}`}
                          >
                            {st.overallGrade}
                          </span>
                        </td>
                        <td className="px-2.5 py-2.5 text-center">
                          {st.rank !== null ? (
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ring-1 ring-inset ${getRankBadgeClass(
                                st.rank
                              )}`}
                            >
                              #{st.rank}
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              st.resultStatus === "PASS"
                                ? "bg-emerald-100 text-emerald-800"
                                : st.resultStatus === "FAIL"
                                  ? "bg-rose-100 text-rose-700"
                                  : st.resultStatus === "INCOMPLETE"
                                    ? "bg-orange-100 text-orange-800"
                                    : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {st.resultStatus}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Link
                              href={`/dashboard/exams/report-card?examId=${encodeURIComponent(
                                selectedExamId
                              )}&classId=${encodeURIComponent(
                                classId
                              )}&studentId=${encodeURIComponent(st.student_id)}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <FileText className="h-3 w-3" />
                              <span>Report Card</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleWhatsAppResult(st)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              title="Share result on WhatsApp"
                            >
                              <MessageCircle className="h-3 w-3" />
                              <span>WhatsApp</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-VIEW B: HALL TICKETS / ADMIT CARDS */}
      {subView === "hall_tickets" && (
        <div className="space-y-4">
          {hallData && hallData.dateSheet.length === 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                No exam subjects are scheduled for{" "}
                <strong>
                  {hallData.classItem.name} - {hallData.classItem.section}
                </strong>{" "}
                yet. Add papers in the Date Sheet tab so the Admit Card displays
                dates &amp; timings.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
            <div className="text-xs text-slate-600">
              <strong className="text-slate-900">
                {hallData?.dateSheet.length ?? 0}
              </strong>{" "}
              subject paper(s) on date sheet ·{" "}
              <strong className="text-indigo-700">
                {selectedStudentIds.size}
              </strong>{" "}
              of {hallData?.students.length ?? 0} student(s) selected
            </div>

            <button
              type="button"
              disabled={selectedStudentIds.size === 0}
              onClick={handlePrintSelectedHallTickets}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Customize &amp; Print Hall Tickets (2 / 4 per A4)</span>
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
                <span>Loading student roster...</span>
              </div>
            ) : !hallData || hallData.students.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-500">
                No active enrolled students in this class.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="w-12 px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={
                            hallData.students.length > 0 &&
                            selectedStudentIds.size === hallData.students.length
                          }
                          onChange={(e) =>
                            handleToggleAllStudents(e.target.checked)
                          }
                          className="h-4 w-4 rounded border-slate-300"
                        />
                      </th>
                      <th className="px-4 py-3">Roll</th>
                      <th className="px-4 py-3">Student &amp; Father</th>
                      <th className="px-4 py-3">Admission No</th>
                      <th className="px-4 py-3">Fee Status (Info)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {hallData.students.map((st) => {
                      const checked = selectedStudentIds.has(st.student_id);
                      return (
                        <tr
                          key={st.student_id}
                          className={checked ? "bg-indigo-50/20" : "hover:bg-slate-50"}
                        >
                          <td className="px-4 py-3 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedStudentIds((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(st.student_id);
                                  else next.delete(st.student_id);
                                  return next;
                                })
                              }
                              className="h-4 w-4 rounded border-slate-300"
                            />
                          </td>
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-600">
                            {st.roll_no || "—"}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">
                              {st.full_name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {st.father_name}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">
                            {st.admission_no}
                          </td>
                          <td className="px-4 py-3">
                            {st.pendingFeeAmount === null ? (
                              <span className="text-xs text-slate-400">
                                Admin only
                              </span>
                            ) : st.pendingFeeAmount > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                                <AlertTriangle className="h-3 w-3" />
                                Fee Pending {formatINR(st.pendingFeeAmount)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" />
                                Fee Cleared
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
      <ExamToppersModal
        exam={exams.find((e) => e.id === selectedExamId) ?? null}
        open={toppersOpen}
        onClose={() => setToppersOpen(false)}
      />
    </div>
  );
}
