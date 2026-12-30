"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  FileCheck2,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { TableSkeletonRows } from "@/components/ui/AsyncStates";
import { formatShortDate } from "@/components/super-admin/helpers";
import { getTodayIstString } from "@/lib/attendance/format";
import { formatINR } from "@/lib/fees/calc";
import { dateToIndianWords } from "@/lib/utils/date-to-words";
import {
  TC_DISCONTINUATION_CATEGORIES,
  type TcDocType,
  type TcRecordItem,
} from "@/types/sprint4b";

interface StudentHit {
  id: string;
  full_name: string;
  admission_no: string;
  scholar_no?: string | null;
  dob?: string | null;
  father_name: string;
  class_name: string | null;
  class_section: string | null;
}

const DOC_LABEL: Record<string, string> = {
  tc: "Transfer Certificate",
  bonafide: "Bonafide Certificate",
  character: "Character Certificate",
};

interface TcWorkspaceProps {
  initialIssueStudentId?: string | null;
}

export function TcWorkspace({ initialIssueStudentId = null }: TcWorkspaceProps) {
  const { activeSessionId, profile } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const [docFilter, setDocFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 200);
    return () => window.clearTimeout(t);
  }, [search]);

  const tcKey = useMemo(() => {
    const params = new URLSearchParams();
    if (docFilter !== "all") params.set("docType", docFilter);
    if (debouncedSearch) params.set("search", debouncedSearch);
    const qs = params.toString();
    return `/api/school/tc${qs ? `?${qs}` : ""}`;
  }, [docFilter, debouncedSearch]);

  const {
    data: tcData,
    error: tcSwrError,
    isLoading: tcSwrLoading,
    mutate: mutateTc,
  } = useSWR<{
    records?: TcRecordItem[];
    counts?: {
      tc: number;
      bonafide: number;
      character: number;
      reinstated?: number;
    };
  }>(tcKey, { keepPreviousData: true });

  const records = tcData?.records ?? [];
  const counts = {
    tc: tcData?.counts?.tc ?? 0,
    bonafide: tcData?.counts?.bonafide ?? 0,
    character: tcData?.counts?.character ?? 0,
    reinstated: tcData?.counts?.reinstated ?? 0,
  };
  const isLoading = tcSwrLoading && !tcData;

  useEffect(() => {
    if (tcSwrError) {
      setError(
        tcSwrError instanceof Error
          ? tcSwrError.message
          : "Failed to load certificates."
      );
    }
  }, [tcSwrError]);

  const loadRecords = useCallback(async () => {
    setError(null);
    await mutateTc();
  }, [mutateTc]);

  // Issue modal
  const [modalOpen, setModalOpen] = useState(false);
  const [studentQuery, setStudentQuery] = useState("");
  const [debouncedStudentQuery, setDebouncedStudentQuery] = useState("");
  const [selectedStudent, setSelectedStudent] = useState<StudentHit | null>(null);
  const [form, setForm] = useState({
    doc_type: "tc" as TcDocType,
    book_no: "01",
    sr_no: "",
    scholar_no: "",
    issue_date: getTodayIstString(),
    last_class_studied: "",
    date_of_leaving: getTodayIstString(),
    last_attendance_date: "",
    discontinuation_category: "2. Left School With T.C",
    reason_for_leaving: "Parent transfer / relocation",
    dob_in_words: "",
    conduct: "Good",
    promoted_to: "",
    remarks: "",
    fee_dues_cleared: false,
  });
  const [pendingFee, setPendingFee] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Edit TC modal
  const [editItem, setEditItem] = useState<TcRecordItem | null>(null);
  const [editForm, setEditForm] = useState({
    book_no: "",
    sr_no: "",
    scholar_no: "",
    issue_date: "",
    last_class_studied: "",
    date_of_leaving: "",
    last_attendance_date: "",
    discontinuation_category: "",
    reason_for_leaving: "",
    dob_in_words: "",
    conduct: "Good",
    promoted_to: "",
    fee_dues_cleared: true,
    remarks: "",
  });

  // Reinstate modal
  const [reinstateItem, setReinstateItem] = useState<TcRecordItem | null>(null);
  const [reinstateReason, setReinstateReason] = useState("");

  useEffect(() => {
    if (!modalOpen || studentQuery.trim().length < 2) {
      setDebouncedStudentQuery("");
      return;
    }
    const t = window.setTimeout(
      () => setDebouncedStudentQuery(studentQuery.trim()),
      200
    );
    return () => window.clearTimeout(t);
  }, [modalOpen, studentQuery]);

  const studentHitsKey =
    modalOpen && debouncedStudentQuery.length >= 2
      ? `/api/school/students?${new URLSearchParams({
          search: debouncedStudentQuery,
          status: "all",
          pageSize: "10",
          ...(activeSessionId ? { sessionId: activeSessionId } : {}),
        }).toString()}`
      : null;
  const { data: studentHitsData } = useSWR<{ students?: StudentHit[] }>(
    studentHitsKey,
    { keepPreviousData: true }
  );
  const studentHits =
    modalOpen && studentQuery.trim().length >= 2
      ? studentHitsData?.students ?? []
      : [];

  const pickStudent = useCallback(
    async (st: StudentHit) => {
      setSelectedStudent(st);
      setStudentQuery("");
      setForm((f) => ({
        ...f,
        scholar_no: st.scholar_no ?? "",
        dob_in_words: dateToIndianWords(st.dob) || "",
        last_class_studied: st.class_name
          ? `${st.class_name}${st.class_section ? ` - ${st.class_section}` : ""}`
          : "",
      }));

      // Fetch pending fee dues & latest attendance date in parallel
      const [feeRes, detailRes] = await Promise.allSettled([
        fetch(
          `/api/school/fees/ledger?studentId=${encodeURIComponent(st.id)}${
            activeSessionId
              ? `&sessionId=${encodeURIComponent(activeSessionId)}`
              : ""
          }`,
          { cache: "no-store" }
        ),
        fetch(
          `/api/school/students/${encodeURIComponent(st.id)}${
            activeSessionId
              ? `?sessionId=${encodeURIComponent(activeSessionId)}`
              : ""
          }`,
          { cache: "no-store" }
        ),
      ]);

      if (feeRes.status === "fulfilled" && feeRes.value.ok) {
        const json = (await feeRes.value.json().catch(() => ({}))) as {
          summary?: { totalPending?: number };
        };
        setPendingFee(json.summary?.totalPending ?? 0);
      } else {
        setPendingFee(null);
      }

      if (detailRes.status === "fulfilled" && detailRes.value.ok) {
        const json = (await detailRes.value.json().catch(() => ({}))) as {
          student?: { scholar_no?: string | null; dob?: string | null };
          lastAttendanceDate?: string | null;
        };
        setForm((f) => ({
          ...f,
          scholar_no: json.student?.scholar_no ?? f.scholar_no,
          dob_in_words:
            dateToIndianWords(json.student?.dob) || f.dob_in_words,
          last_attendance_date: json.lastAttendanceDate ?? f.last_attendance_date,
        }));
      }
    },
    [activeSessionId]
  );

  // Deep-link support from Student 360° drawer (`?issueFor=<studentId>`)
  useEffect(() => {
    if (!initialIssueStudentId || !isAdmin) return;
    let cancelled = false;
    fetch(
      `/api/school/students/${encodeURIComponent(initialIssueStudentId)}${
        activeSessionId
          ? `?sessionId=${encodeURIComponent(activeSessionId)}`
          : ""
      }`,
      { cache: "no-store" }
    )
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as {
          student?: {
            id: string;
            full_name: string;
            admission_no: string;
            scholar_no: string | null;
            dob: string | null;
            father_name: string;
          };
          lastAttendanceDate?: string | null;
        };
        if (cancelled || !json.student) return;
        setModalOpen(true);
        await pickStudent({
          id: json.student.id,
          full_name: json.student.full_name,
          admission_no: json.student.admission_no,
          scholar_no: json.student.scholar_no,
          dob: json.student.dob,
          father_name: json.student.father_name,
          class_name: null,
          class_section: null,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initialIssueStudentId, isAdmin, activeSessionId, pickStudent]);

  async function handleIssue(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedStudent) {
      setError("Please select a student.");
      return;
    }
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/school/tc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          student_id: selectedStudent.id,
          ...form,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        id?: string;
        tc_number?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || "Failed to issue certificate.");
        return;
      }
      setModalOpen(false);
      setSelectedStudent(null);
      setPendingFee(null);
      setNotice(`Issued ${DOC_LABEL[form.doc_type]} (${json.tc_number}).`);
      await loadRecords();
    } finally {
      setIsSaving(false);
    }
  }

  function openEditModal(item: TcRecordItem) {
    setError(null);
    setEditItem(item);
    setEditForm({
      book_no: item.book_no ?? "",
      sr_no: item.sr_no ?? "",
      scholar_no: item.scholar_no ?? item.student_scholar_no ?? "",
      issue_date: item.issue_date ?? "",
      last_class_studied: item.last_class_studied ?? "",
      date_of_leaving: item.date_of_leaving ?? "",
      last_attendance_date: item.last_attendance_date ?? "",
      discontinuation_category: item.discontinuation_category ?? "",
      reason_for_leaving: item.reason_for_leaving ?? "",
      dob_in_words: item.dob_in_words ?? dateToIndianWords(item.dob),
      conduct: item.conduct ?? "Good",
      promoted_to: item.promoted_to ?? "",
      fee_dues_cleared: Boolean(item.fee_dues_cleared),
      remarks: item.remarks ?? "",
    });
  }

  async function handleSaveEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editItem) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/school/tc/${editItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to update certificate.");
        return;
      }
      setNotice(`Updated ${editItem.tc_number}.`);
      setEditItem(null);
      await loadRecords();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleReinstateSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reinstateItem) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/school/tc/${reinstateItem.id}/reinstate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reinstate_reason: reinstateReason.trim() }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to reinstate student.");
        return;
      }
      setNotice(
        `Reinstated ${reinstateItem.student_name} (${reinstateItem.tc_number} marked Reinstated).`
      );
      setReinstateItem(null);
      setReinstateReason("");
      await loadRecords();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCancel(item: TcRecordItem) {
    const reason = window.prompt(
      `Enter reason to cancel ${item.tc_number}${
        item.doc_type === "tc" ? " (this restores student status to Active)" : ""
      }:`
    );
    if (!reason || reason.trim().length < 3) return;
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/school/tc/${item.id}/cancel`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reason.trim() }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(json.error || "Failed to cancel certificate.");
      return;
    }
    setNotice(`Cancelled ${item.tc_number}.`);
    await loadRecords();
  }

  async function handleDelete(item: TcRecordItem) {
    if (
      !window.confirm(
        `Permanently delete cancelled/draft record ${item.tc_number} for ${item.student_name}? This is logged in Audit Logs.`
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/school/tc/${item.id}`, {
      method: "DELETE",
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(json.error || "Failed to delete certificate.");
      return;
    }
    setNotice(`Deleted ${item.tc_number}.`);
    await loadRecords();
  }

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-3.5 lg:h-full lg:min-h-0 lg:overflow-hidden">
      <div className="shrink-0 space-y-3 border-b border-[var(--border)] pb-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#171717] dark:text-[#F5F5F5] sm:text-2xl">
            Official TC, Bonafide &amp; Character Certificates
          </h1>
          <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A1A1AA] sm:text-sm">
            MP-compliant A4 Transfer Certificates with Govt IDs, DOB in words,
            QR verification, and student reinstatement workflow.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setSelectedStudent(null);
              setPendingFee(null);
              setModalOpen(true);
            }}
            className="nz-accent-btn inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold shadow-[var(--shadow-card)]"
          >
            <Plus className="h-3.5 w-3.5 stroke-[1.75]" />
            <span>Issue Certificate</span>
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#737373] dark:text-[#A1A1AA]">
            Active TCs Issued
          </p>
          <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[#171717] dark:text-[#F5F5F5]">
            {counts.tc}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#737373] dark:text-[#A1A1AA]">
            Bonafide Issued
          </p>
          <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[#171717] dark:text-[#F5F5F5]">
            {counts.bonafide}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#737373] dark:text-[#A1A1AA]">
            Character Issued
          </p>
          <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[#171717] dark:text-[#F5F5F5]">
            {counts.character}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#737373] dark:text-[#A1A1AA]">
            Reinstated Students
          </p>
          <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[#171717] dark:text-[#F5F5F5]">
            {counts.reinstated}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: "all", label: "All" },
            { key: "tc", label: "TC" },
            { key: "bonafide", label: "Bonafide" },
            { key: "character", label: "Character" },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setDocFilter(f.key)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                docFilter === f.key
                  ? "border-[#171717] bg-[#171717] text-white dark:border-[#F5F5F5] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
                  : "border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] hover:border-[var(--border-hover)] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#737373]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search TC No, Book/Sr, Scholar, student..."
            className="w-64 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] py-1.5 pl-8 pr-3 text-xs text-[#171717] placeholder-[#737373] focus:border-[#171717] focus:bg-[var(--surface)] focus:outline-none dark:text-[#F5F5F5]"
          />
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-500/25 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-500/25 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}
      </div>

      {/* Scrollable Table */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
        <div className="sidebar-scroll h-full flex-1 overflow-auto">
          <table className="min-w-full divide-y divide-[var(--border)] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-[0.05em] text-[#52525B] shadow-[0_1px_0_var(--border)] dark:bg-[#171717] dark:text-[#A1A1AA]">
              <tr className="lg:divide-x lg:divide-[var(--border)]/60">
                <th className="px-4 py-3">TC / Book / Sr</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Student &amp; Scholar</th>
                <th className="px-3 py-3">Category / Date</th>
                <th className="px-3 py-3">Fee</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
              {isLoading ? (
                <TableSkeletonRows rows={8} cols={7} />
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center">
                    <FileCheck2 className="mx-auto h-8 w-8 stroke-[1.5] text-[#D4D4D8] dark:text-[#3F3F46]" />
                    <p className="mt-2 text-sm font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                      No certificates issued yet
                    </p>
                  </td>
                </tr>
              ) : (
                records.map((rec) => {
                  const isReinstated = Boolean(rec.reinstated_at);
                  const canDelete =
                    rec.status === "cancelled" || rec.status === "draft";
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono">
                        <p className="font-bold text-slate-900">
                          {rec.tc_number}
                        </p>
                        {(rec.book_no || rec.sr_no) && (
                          <p className="text-[10px] text-slate-500">
                            Bk {rec.book_no || "—"} · Sr {rec.sr_no || "—"}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 font-semibold text-indigo-700">
                        {DOC_LABEL[rec.doc_type] ?? rec.doc_type}
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">
                          {rec.student_name}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {rec.admission_no}
                          {rec.scholar_no || rec.student_scholar_no
                            ? ` · Sch: ${rec.scholar_no || rec.student_scholar_no}`
                            : ""}{" "}
                          · {rec.last_class_studied || "—"}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="tabular-nums text-slate-700">
                          {formatShortDate(rec.issue_date)}
                        </p>
                        {rec.discontinuation_category && (
                          <p className="mt-0.5 max-w-[190px] truncate text-[10px] text-slate-500">
                            {rec.discontinuation_category}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {rec.pending_fee_amount > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                            <AlertTriangle className="h-3 w-3" />
                            {formatINR(rec.pending_fee_amount)}
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                            Cleared
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {isReinstated ? (
                          <div>
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-800">
                              Reinstated
                            </span>
                            {rec.reinstate_reason && (
                              <p
                                title={rec.reinstate_reason}
                                className="mt-0.5 max-w-[140px] truncate text-[9px] text-slate-500"
                              >
                                {rec.reinstate_reason}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              rec.status === "cancelled"
                                ? "bg-rose-100 text-rose-700"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {rec.status}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={`/dashboard/tc/print/${rec.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Printer className="h-3 w-3" /> Print
                          </Link>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openEditModal(rec)}
                              title="Edit TC details"
                              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                          {isAdmin &&
                            rec.doc_type === "tc" &&
                            rec.status !== "cancelled" &&
                            !isReinstated && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReinstateItem(rec);
                                  setReinstateReason("");
                                }}
                                title="Reinstate student to active"
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 font-semibold text-indigo-700 hover:bg-indigo-100"
                              >
                                <RotateCcw className="h-3 w-3" /> Reinstate
                              </button>
                            )}
                          {isAdmin && rec.status !== "cancelled" && (
                            <button
                              type="button"
                              onClick={() => void handleCancel(rec)}
                              title="Cancel certificate"
                              className="inline-flex items-center justify-center rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                            >
                              <Ban className="h-3 w-3" />
                            </button>
                          )}
                          {isAdmin && canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(rec)}
                              title="Delete cancelled/draft record"
                              className="inline-flex items-center justify-center rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="h-3 w-3" />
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

      {/* ISSUE CERTIFICATE MODAL */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                Issue Official Certificate
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleIssue(e)}
              className="space-y-4 p-5 text-xs"
            >
              {/* Doc Type Tabs */}
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
                {(["tc", "bonafide", "character"] as TcDocType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, doc_type: t }))}
                    className={`rounded-lg py-1.5 font-semibold transition ${
                      form.doc_type === t
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    {t === "tc" ? "TC" : t === "bonafide" ? "Bonafide" : "Character"}
                  </button>
                ))}
              </div>

              {/* Student Picker */}
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Student
                </label>
                {selectedStudent ? (
                  <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2">
                    <div>
                      <p className="font-bold text-indigo-950">
                        {selectedStudent.full_name}
                      </p>
                      <p className="text-[11px] text-indigo-700">
                        {selectedStudent.admission_no} ·{" "}
                        {selectedStudent.class_name ?? "—"}{" "}
                        {selectedStudent.class_section ?? ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStudent(null);
                        setPendingFee(null);
                      }}
                      className="text-indigo-700 underline"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <input
                      type="text"
                      value={studentQuery}
                      onChange={(e) => setStudentQuery(e.target.value)}
                      placeholder="Type student name, admission no, or scholar no..."
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                    {studentHits.length > 0 && (
                      <div className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                        {studentHits.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => void pickStudent(st)}
                            className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-indigo-50"
                          >
                            <span className="font-semibold text-slate-900">
                              {st.full_name}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {st.admission_no}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {pendingFee !== null && pendingFee > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
                  <p className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    Pending Fee Balance: {formatINR(pendingFee)}
                  </p>
                  <label className="mt-2 flex items-center gap-2 text-[11px]">
                    <input
                      type="checkbox"
                      checked={form.fee_dues_cleared}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          fee_dues_cleared: e.target.checked,
                        }))
                      }
                    />
                    Mark dues cleared override (admin approval)
                  </label>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Book No
                  </label>
                  <input
                    value={form.book_no}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, book_no: e.target.value }))
                    }
                    placeholder="01"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Sr. No
                  </label>
                  <input
                    value={form.sr_no}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, sr_no: e.target.value }))
                    }
                    placeholder="Auto / Manual"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Scholar No
                  </label>
                  <input
                    value={form.scholar_no}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, scholar_no: e.target.value }))
                    }
                    placeholder="Auto-filled"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    required
                    value={form.issue_date}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, issue_date: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Last Class Studied
                  </label>
                  <input
                    value={form.last_class_studied}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        last_class_studied: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Conduct &amp; Character
                  </label>
                  <select
                    value={form.conduct}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, conduct: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    <option value="Excellent">Excellent</option>
                    <option value="Very Good">Very Good</option>
                    <option value="Good">Good</option>
                    <option value="Satisfactory">Satisfactory</option>
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1 block font-semibold text-slate-600">
                    Date of Birth in Words (Auto-filled, editable)
                  </label>
                  <input
                    value={form.dob_in_words}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, dob_in_words: e.target.value }))
                    }
                    placeholder="e.g. Fifteenth August Two Thousand Twelve"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>

                {form.doc_type === "tc" && (
                  <>
                    <div>
                      <label className="mb-1 block font-semibold text-slate-600">
                        Date of Leaving
                      </label>
                      <input
                        type="date"
                        value={form.date_of_leaving}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            date_of_leaving: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold text-slate-600">
                        Last Attendance Date
                      </label>
                      <input
                        type="date"
                        value={form.last_attendance_date}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            last_attendance_date: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold text-slate-600">
                        Promoted To
                      </label>
                      <input
                        value={form.promoted_to}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, promoted_to: e.target.value }))
                        }
                        placeholder="e.g. Class 11TH"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block font-semibold text-slate-600">
                        Discontinuation / Leaving Category
                      </label>
                      <select
                        value={form.discontinuation_category}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            discontinuation_category: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-medium"
                      >
                        {TC_DISCONTINUATION_CATEGORIES.map((cat) => (
                          <option key={cat.value} value={cat.value}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block font-semibold text-slate-600">
                        Reason for Leaving / Notes
                      </label>
                      <input
                        value={form.reason_for_leaving}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            reason_for_leaving: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                      />
                    </div>
                  </>
                )}

                <div className="sm:col-span-3">
                  <label className="mb-1 block font-semibold text-slate-600">
                    Official Remarks
                  </label>
                  <input
                    value={form.remarks}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, remarks: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || !selectedStudent}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1120] px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Issue {form.doc_type.toUpperCase()}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT TC MODAL */}
      {editItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                Edit Certificate ({editItem.tc_number})
              </h2>
              <button
                type="button"
                onClick={() => setEditItem(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleSaveEdit(e)}
              className="grid gap-3 p-5 text-xs sm:grid-cols-3"
            >
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Book No
                </label>
                <input
                  value={editForm.book_no}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, book_no: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Sr. No
                </label>
                <input
                  value={editForm.sr_no}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, sr_no: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Scholar No
                </label>
                <input
                  value={editForm.scholar_no}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, scholar_no: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Issue Date
                </label>
                <input
                  type="date"
                  value={editForm.issue_date}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, issue_date: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Date of Leaving
                </label>
                <input
                  type="date"
                  value={editForm.date_of_leaving}
                  onChange={(e) =>
                    setEditForm((f) => ({
                      ...f,
                      date_of_leaving: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Last Attendance Date
                </label>
                <input
                  type="date"
                  value={editForm.last_attendance_date}
                  onChange={(e) =>
                    setEditForm((f) => ({
                      ...f,
                      last_attendance_date: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block font-semibold text-slate-600">
                  DOB in Words
                </label>
                <input
                  value={editForm.dob_in_words}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, dob_in_words: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Last Class Studied
                </label>
                <input
                  value={editForm.last_class_studied}
                  onChange={(e) =>
                    setEditForm((f) => ({
                      ...f,
                      last_class_studied: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Promoted To
                </label>
                <input
                  value={editForm.promoted_to}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, promoted_to: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Conduct
                </label>
                <select
                  value={editForm.conduct}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, conduct: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="Excellent">Excellent</option>
                  <option value="Very Good">Very Good</option>
                  <option value="Good">Good</option>
                  <option value="Satisfactory">Satisfactory</option>
                </select>
              </div>
              {editItem.doc_type === "tc" && (
                <div className="sm:col-span-3">
                  <label className="mb-1 block font-semibold text-slate-600">
                    Discontinuation Category
                  </label>
                  <select
                    value={editForm.discontinuation_category}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        discontinuation_category: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    <option value="">Not specified</option>
                    {TC_DISCONTINUATION_CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="sm:col-span-3">
                <label className="mb-1 block font-semibold text-slate-600">
                  Reason for Leaving
                </label>
                <input
                  value={editForm.reason_for_leaving}
                  onChange={(e) =>
                    setEditForm((f) => ({
                      ...f,
                      reason_for_leaving: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block font-semibold text-slate-600">
                  Remarks
                </label>
                <input
                  value={editForm.remarks}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, remarks: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="sm:col-span-3 flex items-center justify-between border-t border-slate-100 pt-4">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={editForm.fee_dues_cleared}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        fee_dues_cleared: e.target.checked,
                      }))
                    }
                  />
                  Fee Dues Cleared
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditItem(null)}
                    className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1120] px-4 py-2 font-semibold text-white disabled:opacity-50"
                  >
                    {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Save Changes
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REINSTATE STUDENT MODAL */}
      {reinstateItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                Reinstate Student
              </h2>
              <button
                type="button"
                onClick={() => setReinstateItem(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleReinstateSubmit(e)}
              className="space-y-4 p-5 text-xs"
            >
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-indigo-950">
                <p className="font-bold">{reinstateItem.student_name}</p>
                <p className="mt-0.5 text-[11px] text-indigo-700">
                  TC: {reinstateItem.tc_number}. Reinstating restores the
                  student and current-session enrollment to{" "}
                  <strong>Active</strong> and marks this TC as{" "}
                  <strong>Reinstated</strong>.
                </p>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Reason for Reinstatement *
                </label>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={reinstateReason}
                  onChange={(e) => setReinstateReason(e.target.value)}
                  placeholder="e.g. Parent returned to city and requested re-enrollment..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReinstateItem(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || reinstateReason.trim().length < 3}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5" />
                  )}
                  Confirm Reinstate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
