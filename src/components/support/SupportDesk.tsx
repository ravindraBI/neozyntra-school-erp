"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Headphones,
  Loader2,
  MessageSquareWarning,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { SkeletonBar } from "@/components/ui/AsyncStates";
import { formatShortDate } from "@/components/super-admin/helpers";
import {
  COMPLAINANT_TYPES,
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
  type ComplaintItem,
  type HelpdeskTicketItem,
} from "@/types/sprint4d";

const PRIORITY_STYLE: Record<string, string> = {
  urgent: "bg-rose-50 text-rose-700 border-rose-200",
  high: "bg-orange-50 text-orange-700 border-orange-200",
  medium: "bg-amber-50 text-amber-700 border-amber-200",
  low: "bg-slate-100 text-slate-600 border-slate-200",
};

const STATUS_STYLE: Record<string, string> = {
  open: "bg-sky-50 text-sky-700",
  in_progress: "bg-amber-50 text-amber-700",
  resolved: "bg-emerald-50 text-emerald-700",
  closed: "bg-slate-100 text-slate-600",
};

export function SupportDesk() {
  const { activeSessionId, profile } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";
  const canManage =
    profile.role === "school_admin" ||
    profile.role === "staff" ||
    profile.role === "accountant";

  const [tab, setTab] = useState<"complaints" | "tickets">("complaints");
  const [loadedTabs, setLoadedTabs] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Complaints
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [cmpKpis, setCmpKpis] = useState({ open: 0, urgent: 0, resolved: 0 });
  const [cmpPriority, setCmpPriority] = useState("all");
  const [cmpStatus, setCmpStatus] = useState("all");
  const [cmpLoading, setCmpLoading] = useState(false);

  // Tickets
  const [tickets, setTickets] = useState<HelpdeskTicketItem[]>([]);
  const [tktKpis, setTktKpis] = useState({
    open: 0,
    in_progress: 0,
    resolved: 0,
  });
  const [tktCategory, setTktCategory] = useState("all");
  const [tktPriority, setTktPriority] = useState("all");
  const [tktStatus, setTktStatus] = useState("all");
  const [tktLoading, setTktLoading] = useState(false);

  // Modals
  const [createMode, setCreateMode] = useState<null | "complaint" | "ticket">(
    null
  );
  const [cmpForm, setCmpForm] = useState({
    complainant_type: "parent",
    complainant_name: "",
    phone: "",
    category: "general",
    subject: "",
    description: "",
    priority: "medium",
  });
  const [tktForm, setTktForm] = useState({
    title: "",
    category: "it",
    description: "",
    priority: "medium",
    requested_by_name: profile.full_name ?? "",
    assigned_to_name: "",
  });
  const [isSaving, setIsSaving] = useState(false);

  // Resolution modal
  const [resolving, setResolving] = useState<{
    kind: "complaint" | "ticket";
    id: string;
    label: string;
    status: string;
    resolution_notes: string;
  } | null>(null);

  const loadComplaints = useCallback(async () => {
    setCmpLoading(true);
    setError(null);
    try {
      const p = new URLSearchParams();
      if (activeSessionId) p.set("sessionId", activeSessionId);
      if (cmpPriority !== "all") p.set("priority", cmpPriority);
      if (cmpStatus !== "all") p.set("status", cmpStatus);
      const res = await fetch(`/api/school/support/complaints?${p}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        complaints?: ComplaintItem[];
        kpis?: { open: number; urgent: number; resolved: number };
        error?: string;
      };
      if (!res.ok || !json.complaints) {
        setError(json.error || "Failed to load complaints.");
        return;
      }
      setComplaints(json.complaints);
      if (json.kpis) setCmpKpis(json.kpis);
      setLoadedTabs((t) => ({ ...t, complaints: true }));
    } finally {
      setCmpLoading(false);
    }
  }, [activeSessionId, cmpPriority, cmpStatus]);

  const loadTickets = useCallback(async () => {
    setTktLoading(true);
    setError(null);
    try {
      const p = new URLSearchParams();
      if (activeSessionId) p.set("sessionId", activeSessionId);
      if (tktCategory !== "all") p.set("category", tktCategory);
      if (tktPriority !== "all") p.set("priority", tktPriority);
      if (tktStatus !== "all") p.set("status", tktStatus);
      const res = await fetch(`/api/school/support/tickets?${p}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        tickets?: HelpdeskTicketItem[];
        kpis?: { open: number; in_progress: number; resolved: number };
        error?: string;
      };
      if (!res.ok || !json.tickets) {
        setError(json.error || "Failed to load helpdesk tickets.");
        return;
      }
      setTickets(json.tickets);
      if (json.kpis) setTktKpis(json.kpis);
      setLoadedTabs((t) => ({ ...t, tickets: true }));
    } finally {
      setTktLoading(false);
    }
  }, [activeSessionId, tktCategory, tktPriority, tktStatus]);

  useEffect(() => {
    if (tab === "complaints") void loadComplaints();
    else if (tab === "tickets" && !loadedTabs.tickets) void loadTickets();
  }, [tab, loadedTabs.tickets, loadComplaints, loadTickets]);

  useEffect(() => {
    if (loadedTabs.tickets && tab === "tickets") void loadTickets();
  }, [tktCategory, tktPriority, tktStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!createMode) return;
    setIsSaving(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const url =
        createMode === "complaint"
          ? "/api/school/support/complaints"
          : "/api/school/support/tickets";
      const payload =
        createMode === "complaint"
          ? { ...cmpForm, academic_session_id: activeSessionId }
          : { ...tktForm, academic_session_id: activeSessionId };
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save entry.");
        return;
      }
      setNoticeMsg(
        createMode === "complaint"
          ? "Complaint logged."
          : "Helpdesk ticket created."
      );
      setCreateMode(null);
      if (createMode === "complaint") {
        setCmpForm({
          complainant_type: "parent",
          complainant_name: "",
          phone: "",
          category: "general",
          subject: "",
          description: "",
          priority: "medium",
        });
        await loadComplaints();
      } else {
        setTktForm({
          title: "",
          category: "it",
          description: "",
          priority: "medium",
          requested_by_name: profile.full_name ?? "",
          assigned_to_name: "",
        });
        await loadTickets();
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSaveResolution(e: React.FormEvent) {
    e.preventDefault();
    if (!resolving) return;
    setIsSaving(true);
    try {
      const base =
        resolving.kind === "complaint"
          ? "/api/school/support/complaints"
          : "/api/school/support/tickets";
      const res = await fetch(`${base}/${resolving.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: resolving.status,
          resolution_notes: resolving.resolution_notes,
        }),
      });
      if (res.ok) {
        setNoticeMsg(`${resolving.label} updated.`);
        setResolving(null);
        if (resolving.kind === "complaint") await loadComplaints();
        else await loadTickets();
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(kind: "complaints" | "tickets", id: string) {
    if (!window.confirm("Delete this record permanently?")) return;
    const res = await fetch(`/api/school/support/${kind}/${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNoticeMsg("Deleted.");
      if (kind === "complaints") await loadComplaints();
      else await loadTickets();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Support &amp; Grievance Desk
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Parent/student complaints box and internal school IT, maintenance &amp; HR helpdesk tickets.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            setCreateMode(tab === "complaints" ? "complaint" : "ticket")
          }
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          {tab === "complaints" ? "Log Complaint" : "New Ticket"}
        </button>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setTab("complaints")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            tab === "complaints"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <MessageSquareWarning className="h-3.5 w-3.5" />
          Complaints Box
        </button>
        <button
          type="button"
          onClick={() => setTab("tickets")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            tab === "tickets"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Headphones className="h-3.5 w-3.5" />
          Helpdesk Tickets
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {noticeMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* TAB 1: Complaints */}
      {tab === "complaints" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Open / Active</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-sky-700">
                {cmpKpis.open}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Urgent</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-rose-700">
                {cmpKpis.urgent}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Resolved</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
                {cmpKpis.resolved}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <select
              value={cmpPriority}
              onChange={(e) => setCmpPriority(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Priorities</option>
              {SUPPORT_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p.toUpperCase()}
                </option>
              ))}
            </select>
            <select
              value={cmpStatus}
              onChange={(e) => setCmpStatus(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Statuses</option>
              {SUPPORT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace("_", " ").toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            {cmpLoading ? (
              <div className="space-y-3" aria-busy="true">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]"
                  >
                    <SkeletonBar className="h-4 w-48" />
                    <SkeletonBar className="mt-2 h-3 w-full" />
                  </div>
                ))}
              </div>
            ) : complaints.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center text-sm text-slate-500">
                No complaints logged.
              </div>
            ) : (
              complaints.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                          {c.complaint_no}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                            PRIORITY_STYLE[c.priority] ?? PRIORITY_STYLE.medium
                          }`}
                        >
                          {c.priority}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            STATUS_STYLE[c.status] ?? STATUS_STYLE.open
                          }`}
                        >
                          {c.status.replace("_", " ")}
                        </span>
                        <span className="text-[11px] tabular-nums text-slate-400">
                          {formatShortDate(c.created_at.slice(0, 10))}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {c.subject}
                      </h3>
                      <p className="text-xs text-slate-600">{c.description}</p>
                      <p className="text-[11px] text-slate-500">
                        By {c.complainant_name} ({c.complainant_type})
                        {c.phone ? ` · ${c.phone}` : ""}
                        {c.student_name ? ` · Student: ${c.student_name}` : ""}
                      </p>
                      {c.resolution_notes && (
                        <p className="mt-1 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
                          <span className="font-semibold">Resolution:</span>{" "}
                          {c.resolution_notes}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {canManage && (
                        <button
                          type="button"
                          onClick={() =>
                            setResolving({
                              kind: "complaint",
                              id: c.id,
                              label: c.complaint_no,
                              status: c.status === "open" ? "resolved" : c.status,
                              resolution_notes: c.resolution_notes ?? "",
                            })
                          }
                          className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          Update / Resolve
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void handleDelete("complaints", c.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Helpdesk Tickets */}
      {tab === "tickets" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Open Tickets</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-sky-700">
                {tktKpis.open}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">In Progress</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700">
                {tktKpis.in_progress}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">Resolved</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
                {tktKpis.resolved}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <select
              value={tktCategory}
              onChange={(e) => setTktCategory(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Categories</option>
              <option value="it">IT / Systems</option>
              <option value="maintenance">Maintenance</option>
              <option value="hr">HR / Staff</option>
              <option value="accounts">Accounts</option>
              <option value="general">General</option>
            </select>
            <select
              value={tktPriority}
              onChange={(e) => setTktPriority(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Priorities</option>
              {SUPPORT_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p.toUpperCase()}
                </option>
              ))}
            </select>
            <select
              value={tktStatus}
              onChange={(e) => setTktStatus(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Statuses</option>
              {SUPPORT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace("_", " ").toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            {tktLoading ? (
              <div className="space-y-3" aria-busy="true">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]"
                  >
                    <SkeletonBar className="h-4 w-48" />
                    <SkeletonBar className="mt-2 h-3 w-full" />
                  </div>
                ))}
              </div>
            ) : tickets.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center text-sm text-slate-500">
                No internal helpdesk tickets yet.
              </div>
            ) : (
              tickets.map((t) => (
                <div
                  key={t.id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-indigo-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                          {t.ticket_no}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                          {t.category}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                            PRIORITY_STYLE[t.priority] ?? PRIORITY_STYLE.medium
                          }`}
                        >
                          {t.priority}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            STATUS_STYLE[t.status] ?? STATUS_STYLE.open
                          }`}
                        >
                          {t.status.replace("_", " ")}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {t.title}
                      </h3>
                      <p className="text-xs text-slate-600">{t.description}</p>
                      <p className="text-[11px] text-slate-500">
                        Requested by: {t.requested_by_name}
                        {t.assigned_to_name
                          ? ` · Assigned to: ${t.assigned_to_name}`
                          : ""}
                      </p>
                      {t.resolution_notes && (
                        <p className="mt-1 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
                          <span className="font-semibold">Resolution:</span>{" "}
                          {t.resolution_notes}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {canManage && (
                        <button
                          type="button"
                          onClick={() =>
                            setResolving({
                              kind: "ticket",
                              id: t.id,
                              label: t.ticket_no,
                              status: t.status === "open" ? "in_progress" : t.status,
                              resolution_notes: t.resolution_notes ?? "",
                            })
                          }
                          className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          Update Status
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void handleDelete("tickets", t.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Create Modal */}
      {createMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setCreateMode(null)}
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                {createMode === "complaint" ? "Log Complaint" : "New Helpdesk Ticket"}
              </h2>
              <button
                type="button"
                onClick={() => setCreateMode(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createMode === "complaint" ? (
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-semibold text-slate-700">
                    Complainant Type
                    <select
                      value={cmpForm.complainant_type}
                      onChange={(e) =>
                        setCmpForm((f) => ({ ...f, complainant_type: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    >
                      {COMPLAINANT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Priority
                    <select
                      value={cmpForm.priority}
                      onChange={(e) =>
                        setCmpForm((f) => ({ ...f, priority: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    >
                      {SUPPORT_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-semibold text-slate-700">
                    Name *
                    <input
                      required
                      value={cmpForm.complainant_name}
                      onChange={(e) =>
                        setCmpForm((f) => ({ ...f, complainant_name: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Phone
                    <input
                      value={cmpForm.phone}
                      onChange={(e) =>
                        setCmpForm((f) => ({ ...f, phone: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                </div>
                <label className="block text-xs font-semibold text-slate-700">
                  Subject *
                  <input
                    required
                    value={cmpForm.subject}
                    onChange={(e) =>
                      setCmpForm((f) => ({ ...f, subject: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Details *
                  <textarea
                    required
                    rows={4}
                    value={cmpForm.description}
                    onChange={(e) =>
                      setCmpForm((f) => ({ ...f, description: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Title *
                  <input
                    required
                    value={tktForm.title}
                    onChange={(e) =>
                      setTktForm((f) => ({ ...f, title: e.target.value }))
                    }
                    placeholder="e.g., Projector HDMI faulty in Lab 2"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-semibold text-slate-700">
                    Category
                    <select
                      value={tktForm.category}
                      onChange={(e) =>
                        setTktForm((f) => ({ ...f, category: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    >
                      <option value="it">IT / Systems</option>
                      <option value="maintenance">Maintenance</option>
                      <option value="hr">HR / Staff</option>
                      <option value="accounts">Accounts</option>
                      <option value="general">General</option>
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Priority
                    <select
                      value={tktForm.priority}
                      onChange={(e) =>
                        setTktForm((f) => ({ ...f, priority: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    >
                      {SUPPORT_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-semibold text-slate-700">
                    Requested By
                    <input
                      value={tktForm.requested_by_name}
                      onChange={(e) =>
                        setTktForm((f) => ({
                          ...f,
                          requested_by_name: e.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Assign To
                    <input
                      value={tktForm.assigned_to_name}
                      onChange={(e) =>
                        setTktForm((f) => ({
                          ...f,
                          assigned_to_name: e.target.value,
                        }))
                      }
                      placeholder="e.g., IT Admin / Electrician"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                </div>
                <label className="block text-xs font-semibold text-slate-700">
                  Description *
                  <textarea
                    required
                    rows={4}
                    value={tktForm.description}
                    onChange={(e) =>
                      setTktForm((f) => ({ ...f, description: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setCreateMode(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Submit
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Resolution Modal */}
      {resolving && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setResolving(null)}
        >
          <form
            onSubmit={handleSaveResolution}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <h2 className="text-base font-bold text-slate-900">
              Update {resolving.label}
            </h2>
            <div className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Status
                <select
                  value={resolving.status}
                  onChange={(e) =>
                    setResolving((r) =>
                      r ? { ...r, status: e.target.value } : r
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                >
                  {SUPPORT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s.replace("_", " ").toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Resolution Notes
                <textarea
                  rows={4}
                  value={resolving.resolution_notes}
                  onChange={(e) =>
                    setResolving((r) =>
                      r ? { ...r, resolution_notes: e.target.value } : r
                    )
                  }
                  placeholder="Describe action taken or resolution..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResolving(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Save Update
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
