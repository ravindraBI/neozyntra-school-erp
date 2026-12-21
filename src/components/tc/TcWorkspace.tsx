"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  FileCheck2,
  Loader2,
  Plus,
  Printer,
  Search,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatShortDate } from "@/components/super-admin/helpers";
import { getTodayIstString } from "@/lib/attendance/format";
import { formatINR } from "@/lib/fees/calc";
import type { TcDocType, TcRecordItem } from "@/types/sprint4b";

interface StudentHit {
  id: string;
  full_name: string;
  admission_no: string;
  father_name: string;
  class_name: string | null;
  class_section: string | null;
}

const DOC_LABEL: Record<string, string> = {
  tc: "Transfer Certificate",
  bonafide: "Bonafide Certificate",
  character: "Character Certificate",
};

export function TcWorkspace() {
  const { activeSessionId, profile } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const [records, setRecords] = useState<TcRecordItem[]>([]);
  const [counts, setCounts] = useState({ tc: 0, bonafide: 0, character: 0 });
  const [docFilter, setDocFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Issue modal
  const [modalOpen, setModalOpen] = useState(false);
  const [studentQuery, setStudentQuery] = useState("");
  const [studentHits, setStudentHits] = useState<StudentHit[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<StudentHit | null>(null);
  const [form, setForm] = useState({
    doc_type: "tc" as TcDocType,
    issue_date: getTodayIstString(),
    last_class_studied: "",
    date_of_leaving: getTodayIstString(),
    reason_for_leaving: "Parent transfer / relocation",
    conduct: "Good",
    promoted_to: "",
    remarks: "",
    fee_dues_cleared: false,
  });
  const [pendingFee, setPendingFee] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const loadRecords = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (docFilter !== "all") params.set("docType", docFilter);
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/school/tc?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        records?: TcRecordItem[];
        counts?: { tc: number; bonafide: number; character: number };
        error?: string;
      };
      if (!res.ok || !json.records) {
        setError(json.error || "Failed to load certificates.");
        return;
      }
      setRecords(json.records);
      if (json.counts) setCounts(json.counts);
    } finally {
      setIsLoading(false);
    }
  }, [docFilter, search]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadRecords(), 200);
    return () => window.clearTimeout(t);
  }, [loadRecords]);

  useEffect(() => {
    if (!modalOpen || studentQuery.trim().length < 2) {
      setStudentHits([]);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(async () => {
      const params = new URLSearchParams({
        search: studentQuery.trim(),
        status: "all",
        pageSize: "10",
      });
      if (activeSessionId) params.set("sessionId", activeSessionId);
      const res = await fetch(`/api/school/students?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok || cancelled) return;
      const json = (await res.json()) as { students?: StudentHit[] };
      if (!cancelled) setStudentHits(json.students ?? []);
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [modalOpen, studentQuery, activeSessionId]);

  async function pickStudent(st: StudentHit) {
    setSelectedStudent(st);
    setStudentHits([]);
    setStudentQuery("");
    setForm((f) => ({
      ...f,
      last_class_studied: st.class_name
        ? `${st.class_name}${st.class_section ? ` - ${st.class_section}` : ""}`
        : "",
    }));
    // Check pending fee dues
    try {
      const res = await fetch(
        `/api/school/fees/ledger?studentId=${encodeURIComponent(st.id)}${
          activeSessionId ? `&sessionId=${encodeURIComponent(activeSessionId)}` : ""
        }`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          summary?: { totalPending?: number };
        };
        setPendingFee(json.summary?.totalPending ?? 0);
      }
    } catch {
      setPendingFee(null);
    }
  }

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

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            TC, Bonafide &amp; Character Certificates
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Issue sequential official certificates with automatic fee-dues
            checks and formal A4 print layouts.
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
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:from-indigo-500 hover:to-violet-500 sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Issue Certificate</span>
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="erp-card rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Total TCs Issued
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900">
            {counts.tc}
          </p>
        </div>
        <div className="erp-card rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Bonafide Issued
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-indigo-700">
            {counts.bonafide}
          </p>
        </div>
        <div className="erp-card rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Character Issued
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-emerald-700">
            {counts.character}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="erp-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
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
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                docFilter === f.key
                  ? "bg-[#0B1120] text-white"
                  : "bg-slate-50 text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-100"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search TC No, student..."
            className="w-60 rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      {/* Table */}
      <div className="erp-card overflow-hidden rounded-2xl">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading certificates...
          </div>
        ) : records.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <FileCheck2 className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              No certificates issued yet
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Certificate No.</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Issue Date</th>
                  <th className="px-4 py-3">Fee Status</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">
                      {rec.tc_number}
                    </td>
                    <td className="px-4 py-3 font-semibold text-indigo-700">
                      {DOC_LABEL[rec.doc_type] ?? rec.doc_type}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {rec.student_name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {rec.admission_no} · {rec.last_class_studied || "—"}
                      </p>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">
                      {formatShortDate(rec.issue_date)}
                    </td>
                    <td className="px-4 py-3">
                      {rec.pending_fee_amount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                          <AlertTriangle className="h-3 w-3" />
                          Due {formatINR(rec.pending_fee_amount)}
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                          Cleared
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          rec.status === "cancelled"
                            ? "bg-rose-100 text-rose-700"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {rec.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/dashboard/tc/print/${rec.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3 w-3" /> Print
                        </Link>
                        {isAdmin && rec.status !== "cancelled" && (
                          <button
                            type="button"
                            onClick={() => void handleCancel(rec)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-rose-600 hover:bg-rose-50"
                          >
                            <Ban className="h-3 w-3" /> Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Issue Certificate Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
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
                      placeholder="Type student name or admission no..."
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

              <div className="grid grid-cols-2 gap-3">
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
                    type="text"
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
                        Promoted To
                      </label>
                      <input
                        type="text"
                        value={form.promoted_to}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, promoted_to: e.target.value }))
                        }
                        placeholder="e.g. Class 11TH"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="mb-1 block font-semibold text-slate-600">
                        Reason for Leaving
                      </label>
                      <input
                        type="text"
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
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Remarks
                  </label>
                  <input
                    type="text"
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
    </div>
  );
}
