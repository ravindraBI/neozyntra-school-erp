"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Copy,
  Edit3,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { SkeletonBar } from "@/components/ui/AsyncStates";
import { formatShortDate } from "@/components/super-admin/helpers";
import { getTodayIstString } from "@/lib/attendance/format";
import { toTitleCase } from "@/lib/format/text";
import {
  buildWhatsAppUrl,
  type NoticeAudience,
  type NoticeItem,
  type NoticePriority,
} from "@/types/sprint4c";

interface ClassOption {
  id: string;
  name: string;
  section: string;
}

const PRIORITY_STYLE: Record<string, string> = {
  urgent: "bg-rose-50 text-rose-700 border-rose-200",
  important: "bg-amber-50 text-amber-700 border-amber-200",
  normal: "bg-slate-100 text-slate-600 border-slate-200",
};

const AUDIENCE_LABEL: Record<string, string> = {
  all: "All (School-wide)",
  teachers: "Teachers Only",
  class: "Specific Class",
};

export function NoticesWorkspace() {
  const { activeSessionId, profile, school } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [suggestedRefNo, setSuggestedRefNo] = useState("");
  const [audienceFilter, setAudienceFilter] = useState("all_filter");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    body: "",
    audience: "all" as NoticeAudience,
    class_id: "",
    priority: "normal" as NoticePriority,
    is_pinned: false,
    ref_no: "",
    expires_at: "",
  });
  const [isSaving, setIsSaving] = useState(false);

  const loadNotices = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (activeSessionId) params.set("sessionId", activeSessionId);
      if (audienceFilter !== "all_filter")
        params.set("audience", audienceFilter);
      if (priorityFilter !== "all") params.set("priority", priorityFilter);
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/school/notices?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        notices?: NoticeItem[];
        classes?: ClassOption[];
        suggestedRefNo?: string;
        error?: string;
      };
      if (!res.ok || !json.notices) {
        setError(json.error || "Failed to load notices.");
        return;
      }
      setNotices(json.notices);
      if (json.classes) setClasses(json.classes);
      if (json.suggestedRefNo) setSuggestedRefNo(json.suggestedRefNo);
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId, audienceFilter, priorityFilter, search]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadNotices(), 180);
    return () => window.clearTimeout(t);
  }, [loadNotices]);

  function openCreate() {
    setEditingId(null);
    setForm({
      title: "",
      body: "",
      audience: "all",
      class_id: classes[0]?.id ?? "",
      priority: "normal",
      is_pinned: false,
      ref_no: suggestedRefNo,
      expires_at: "",
    });
    setModalOpen(true);
  }

  function openEdit(item: NoticeItem) {
    setEditingId(item.id);
    setForm({
      title: item.title,
      body: item.body,
      audience: (item.audience as NoticeAudience) || "all",
      class_id: item.class_id ?? "",
      priority: (item.priority as NoticePriority) || "normal",
      is_pinned: item.is_pinned,
      ref_no: item.ref_no ?? "",
      expires_at: item.expires_at ?? "",
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const payload = {
        ...form,
        class_id: form.audience === "class" ? form.class_id : null,
        ref_no: form.ref_no.trim() || null,
        expires_at: form.expires_at.trim() || null,
        academic_session_id: activeSessionId,
      };
      const url = editingId
        ? `/api/school/notices/${editingId}`
        : "/api/school/notices";
      const res = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save notice.");
        return;
      }
      setNoticeMsg(editingId ? "Notice updated." : "Circular published.");
      setModalOpen(false);
      await loadNotices();
    } finally {
      setIsSaving(false);
    }
  }

  async function togglePin(item: NoticeItem) {
    const res = await fetch(`/api/school/notices/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_pinned: !item.is_pinned }),
    });
    if (res.ok) {
      await loadNotices();
    }
  }

  async function handleDelete(item: NoticeItem) {
    if (!window.confirm(`Delete notice "${item.title}"?`)) return;
    const res = await fetch(`/api/school/notices/${item.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNoticeMsg("Notice deleted.");
      await loadNotices();
    }
  }

  const todayIst = getTodayIstString();

  function formatCircularText(item: NoticeItem): string {
    const tag =
      item.priority === "urgent"
        ? "🚨 URGENT"
        : item.priority === "important"
        ? "⚠️ IMPORTANT"
        : "📢 NOTICE";
    const dateStr = formatShortDate(item.created_at.slice(0, 10));
    const refLine = item.ref_no ? `Ref: ${item.ref_no} | ` : "";
    const audienceLine =
      item.audience === "class" && item.class_label
        ? `For: Class ${item.class_label}`
        : item.audience === "teachers"
        ? "For: All Teachers & Staff"
        : "For: All Parents & Students";
    return `${tag} — ${toTitleCase(school.name)}\n*${item.title}*\n${refLine}${audienceLine} | Date: ${dateStr}\n\n${item.body}\n\n— School Administration`;
  }

  async function handleCopy(item: NoticeItem) {
    try {
      await navigator.clipboard.writeText(formatCircularText(item));
      setNoticeMsg("Circular text copied for WhatsApp!");
    } catch {
      setError("Could not access clipboard. Use the WhatsApp share button.");
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            School Notices &amp; Circulars
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Publish pinned school-wide, staff, or class-specific circulars with 1-click WhatsApp formatting.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Publish Notice
          </button>
        )}
      </div>

      {/* Feedback */}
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

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notice title or content..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-indigo-400 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={audienceFilter}
            onChange={(e) => setAudienceFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-400 focus:outline-none"
          >
            <option value="all_filter">All Audiences</option>
            <option value="all">School-wide</option>
            <option value="teachers">Teachers Only</option>
            <option value="class">Class Specific</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-400 focus:outline-none"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="important">Important</option>
            <option value="normal">Normal</option>
          </select>
        </div>
      </div>

      {/* Notices Feed */}
      {isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <SkeletonBar className="h-5 w-16 rounded-full" />
                  <SkeletonBar className="h-4 w-56" />
                </div>
                <SkeletonBar className="h-4 w-20" />
              </div>
              <SkeletonBar className="mt-3 h-3 w-full" />
              <SkeletonBar className="mt-1.5 h-3 w-2/3" />
            </div>
          ))}
        </div>
      ) : notices.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <Bell className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-700">
            No notices published yet
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Publish your first circular to share announcements cleanly with staff and parents.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {notices.map((item) => {
            const isExpired = Boolean(
              item.expires_at && item.expires_at < todayIst
            );
            return (
            <article
              key={item.id}
              className={`rounded-2xl border bg-white p-5 shadow-sm transition ${
                isExpired
                  ? "border-slate-200/80 opacity-85"
                  : item.is_pinned
                    ? "border-indigo-300 ring-1 ring-indigo-100"
                    : "border-slate-200/80"
              }`}
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.is_pinned && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        <Pin className="h-2.5 w-2.5" />
                        Pinned
                      </span>
                    )}
                    {item.ref_no && (
                      <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                        {item.ref_no}
                      </span>
                    )}
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                        PRIORITY_STYLE[item.priority] ?? PRIORITY_STYLE.normal
                      }`}
                    >
                      {item.priority}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                      {item.audience === "class" && item.class_label
                        ? `Class ${item.class_label}`
                        : AUDIENCE_LABEL[item.audience] ?? item.audience}
                    </span>
                    <span className="text-[11px] tabular-nums text-slate-400">
                      {formatShortDate(item.created_at.slice(0, 10))}
                    </span>
                    {isExpired ? (
                      <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-700">
                        Expired · {formatShortDate(item.expires_at!)}
                      </span>
                    ) : item.expires_at ? (
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                        Valid till {formatShortDate(item.expires_at)}
                      </span>
                    ) : null}
                  </div>
                  <h2 className="mt-2 text-base font-bold text-slate-900">
                    {item.title}
                  </h2>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                    {item.body}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <Link
                    href={`/dashboard/notices/print/${item.id}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print A4 PDF
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleCopy(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </button>
                  <a
                    href={buildWhatsAppUrl(null, formatCircularText(item))}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#15803D]"
                  >
                    <WhatsAppIcon className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => void togglePin(item)}
                        title={item.is_pinned ? "Unpin notice" : "Pin notice"}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                      >
                        {item.is_pinned ? (
                          <PinOff className="h-3.5 w-3.5" />
                        ) : (
                          <Pin className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        title="Edit notice"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        title="Delete notice"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </article>
            );
          })}
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                {editingId ? "Edit Notice" : "Publish New Notice"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Ref No (Optional)
                  <input
                    value={form.ref_no}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, ref_no: e.target.value }))
                    }
                    placeholder={suggestedRefNo || "CIR/2026-27/001"}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-normal focus:border-indigo-400 focus:outline-none"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Expiry Date (Optional)
                  <input
                    type="date"
                    value={form.expires_at}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, expires_at: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Title *
                <input
                  required
                  value={form.title}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, title: e.target.value }))
                  }
                  placeholder="e.g., Winter Timing Change from 1st Dec"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Audience
                  <select
                    value={form.audience}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        audience: e.target.value as NoticeAudience,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                  >
                    <option value="all">All (School-wide)</option>
                    <option value="teachers">Teachers Only</option>
                    <option value="class">Specific Class</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Priority
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        priority: e.target.value as NoticePriority,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                  >
                    <option value="normal">Normal</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </label>
              </div>

              {form.audience === "class" && (
                <label className="block text-xs font-semibold text-slate-700">
                  Target Class *
                  <select
                    required
                    value={form.class_id}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, class_id: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                  >
                    <option value="">Select class...</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} - {c.section}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="block text-xs font-semibold text-slate-700">
                Message Body *
                <textarea
                  required
                  rows={5}
                  value={form.body}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, body: e.target.value }))
                  }
                  placeholder="Write the full circular details here..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-indigo-400 focus:outline-none"
                />
              </label>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.is_pinned}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, is_pinned: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Pin this notice to the top of the feed
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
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
                {editingId ? "Save Changes" : "Publish Circular"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
