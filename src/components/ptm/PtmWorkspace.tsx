"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Plus,
  Search,
  Trash2,
  Users,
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
  formatTime12h,
  type PtmBookingItem,
  type PtmSlotItem,
} from "@/types/sprint4c";
import type { AdminParentPtmBookingItem } from "@/types/portal";

interface OptionItem {
  id: string;
  full_name?: string;
  name?: string;
  section?: string;
}

interface StudentSearchHit {
  id: string;
  full_name: string;
  admission_no: string;
  father_name: string;
  phone: string;
  class_name: string | null;
  class_section: string | null;
}

export function PtmWorkspace() {
  const { activeSessionId, profile, school } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const [tab, setTab] = useState<"sessions" | "grid" | "requests">("sessions");
  const [slots, setSlots] = useState<PtmSlotItem[]>([]);
  const [parentRequests, setParentRequests] = useState<AdminParentPtmBookingItem[]>([]);
  const [pendingReqCount, setPendingReqCount] = useState(0);
  const [isLoadingReqs, setIsLoadingReqs] = useState(false);
  const [reqNotesDraft, setReqNotesDraft] = useState<Record<string, string>>({});
  const [reqSavingId, setReqSavingId] = useState<string | null>(null);
  const [classes, setClasses] = useState<OptionItem[]>([]);
  const [teachers, setTeachers] = useState<OptionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Create session modal
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    ptm_date: getTodayIstString(),
    start_time: "09:00",
    end_time: "13:00",
    slot_duration_mins: 10,
    class_id: "",
    teacher_id: "",
    room_no: "",
  });
  const [isSaving, setIsSaving] = useState(false);

  // Slot Grid state
  const [selectedSlotId, setSelectedSlotId] = useState<string>("");
  const [activeSlot, setActiveSlot] = useState<PtmSlotItem | null>(null);
  const [timeLabels, setTimeLabels] = useState<string[]>([]);
  const [bookings, setBookings] = useState<PtmBookingItem[]>([]);
  const [isLoadingGrid, setIsLoadingGrid] = useState(false);

  // Book modal
  const [bookLabel, setBookLabel] = useState<string | null>(null);
  const [studentQuery, setStudentQuery] = useState("");
  const [studentHits, setStudentHits] = useState<StudentSearchHit[]>([]);
  const [selectedStudent, setSelectedStudent] =
    useState<StudentSearchHit | null>(null);
  const [isBooking, setIsBooking] = useState(false);

  // Notes editing map
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});

  const loadSlots = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (activeSessionId) params.set("sessionId", activeSessionId);
      const res = await fetch(`/api/school/ptm/slots?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        slots?: PtmSlotItem[];
        classes?: OptionItem[];
        teachers?: OptionItem[];
        error?: string;
      };
      if (!res.ok || !json.slots) {
        setError(json.error || "Failed to load PTM sessions.");
        return;
      }
      setSlots(json.slots);
      if (json.classes) setClasses(json.classes);
      if (json.teachers) setTeachers(json.teachers);
      setSelectedSlotId((prev) =>
        prev && json.slots!.some((s) => s.id === prev)
          ? prev
          : json.slots![0]?.id ?? ""
      );
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId]);

  const loadParentRequests = useCallback(async () => {
    setIsLoadingReqs(true);
    try {
      const params = new URLSearchParams();
      if (activeSessionId) params.set("sessionId", activeSessionId);
      const res = await fetch(`/api/school/ptm/requests?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        requests?: AdminParentPtmBookingItem[];
        pendingCount?: number;
      };
      if (res.ok && json.requests) {
        setParentRequests(json.requests);
        setPendingReqCount(json.pendingCount ?? 0);
        const drafts: Record<string, string> = {};
        for (const r of json.requests) {
          drafts[r.id] = r.teacher_notes ?? "";
        }
        setReqNotesDraft(drafts);
      }
    } finally {
      setIsLoadingReqs(false);
    }
  }, [activeSessionId]);

  useEffect(() => {
    void loadSlots();
    void loadParentRequests();
  }, [loadSlots, loadParentRequests]);

  async function updateParentRequest(
    requestId: string,
    payload: { status?: string; teacher_notes?: string }
  ) {
    setReqSavingId(requestId);
    setError(null);
    setNoticeMsg(null);
    try {
      const res = await fetch(`/api/school/ptm/requests/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to update parent PTM request.");
        return;
      }
      setNoticeMsg(
        payload.status
          ? `PTM request marked as ${payload.status}.`
          : "Teacher notes saved."
      );
      await loadParentRequests();
    } finally {
      setReqSavingId(null);
    }
  }

  const loadGrid = useCallback(async (slotId: string) => {
    if (!slotId) return;
    setIsLoadingGrid(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/school/ptm/bookings?slotId=${encodeURIComponent(slotId)}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as {
        slot?: PtmSlotItem;
        timeLabels?: string[];
        bookings?: PtmBookingItem[];
        error?: string;
      };
      if (!res.ok || !json.timeLabels) {
        setError(json.error || "Failed to load PTM slot grid.");
        return;
      }
      setActiveSlot(json.slot ?? null);
      setTimeLabels(json.timeLabels);
      setBookings(json.bookings ?? []);
      const drafts: Record<string, string> = {};
      for (const b of json.bookings ?? []) {
        drafts[b.id] = b.discussion_notes ?? "";
      }
      setNotesDraft(drafts);
    } finally {
      setIsLoadingGrid(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "grid" && selectedSlotId) {
      void loadGrid(selectedSlotId);
    }
  }, [tab, selectedSlotId, loadGrid]);

  useEffect(() => {
    if (!bookLabel) return;
    const q = studentQuery.trim();
    if (q.length < 2) {
      setStudentHits([]);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(async () => {
      const res = await fetch(
        `/api/school/students?search=${encodeURIComponent(q)}&status=active&pageSize=10`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as {
        students?: StudentSearchHit[];
      };
      if (!cancelled && res.ok) setStudentHits(json.students ?? []);
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [bookLabel, studentQuery]);

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/school/ptm/slots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          academic_session_id: activeSessionId,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to create PTM session.");
        return;
      }
      setNoticeMsg("PTM session created.");
      setCreateOpen(false);
      setForm({
        title: "",
        ptm_date: getTodayIstString(),
        start_time: "09:00",
        end_time: "13:00",
        slot_duration_mins: 10,
        class_id: "",
        teacher_id: "",
        room_no: "",
      });
      await loadSlots();
    } finally {
      setIsSaving(false);
    }
  }

  async function updateSessionStatus(slot: PtmSlotItem, nextStatus: string) {
    const res = await fetch(`/api/school/ptm/slots/${slot.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) await loadSlots();
  }

  async function deleteSession(slot: PtmSlotItem) {
    if (!window.confirm(`Delete PTM session "${slot.title}"?`)) return;
    const res = await fetch(`/api/school/ptm/slots/${slot.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNoticeMsg("PTM session deleted.");
      await loadSlots();
    }
  }

  async function handleBookStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!bookLabel || !selectedSlotId || !selectedStudent) return;
    setIsBooking(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/school/ptm/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slot_id: selectedSlotId,
          student_id: selectedStudent.id,
          time_label: bookLabel,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to book slot.");
        return;
      }
      setNoticeMsg(`Booked ${toTitleCase(selectedStudent.full_name)} for ${bookLabel}.`);
      setBookLabel(null);
      setStudentQuery("");
      setStudentHits([]);
      setSelectedStudent(null);
      await Promise.all([loadGrid(selectedSlotId), loadSlots()]);
    } finally {
      setIsBooking(false);
    }
  }

  async function updateBooking(
    bookingId: string,
    payload: { status?: string; discussion_notes?: string }
  ) {
    const res = await fetch(`/api/school/ptm/bookings/${bookingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      await Promise.all([loadGrid(selectedSlotId), loadSlots()]);
    }
  }

  const activeBookingsByLabel = new Map(
    bookings
      .filter((b) => b.status !== "cancelled")
      .map((b) => [b.time_label, b])
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            PTM Scheduler &amp; Bookings
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Create Parent-Teacher Meetings, auto-generate time slots, check in parents, and send WhatsApp slot passes.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create PTM Session
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setTab("sessions")}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            tab === "sessions"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          PTM Sessions ({slots.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("grid")}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            tab === "grid"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Slot Grid &amp; Parent Check-In
        </button>
        <button
          type="button"
          onClick={() => setTab("requests")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
            tab === "requests"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <span>Parent Requests</span>
          {pendingReqCount > 0 && (
            <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
              {pendingReqCount}
            </span>
          )}
        </button>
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

      {tab === "requests" ? (
        <div className="space-y-3">
          {isLoadingReqs ? (
            <div className="space-y-3" aria-busy="true">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]"
                >
                  <SkeletonBar className="h-4 w-48" />
                  <SkeletonBar className="mt-2 h-3 w-2/3" />
                </div>
              ))}
            </div>
          ) : parentRequests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
              <CalendarClock className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                No parent self-booked PTM requests yet
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Requests submitted by parents from the /portal app will appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {parentRequests.map((req) => {
                const isBusy = reqSavingId === req.id;
                const waMsg = `Namaste ${toTitleCase(req.father_name)} ji,\nRegarding your PTM request for *${toTitleCase(req.student_name)}* (${req.class_label}) on *${formatShortDate(req.requested_date)}* (${req.time_slot}):\nStatus: *${req.status.toUpperCase()}*${reqNotesDraft[req.id] ? `\nNote: ${reqNotesDraft[req.id]}` : ""}\n— ${toTitleCase(school.name)}`;
                return (
                  <div
                    key={req.id}
                    className={`rounded-2xl border bg-white p-4 shadow-sm space-y-2.5 ${
                      req.status === "confirmed"
                        ? "border-emerald-200"
                        : req.status === "completed"
                          ? "border-indigo-200"
                          : req.status === "cancelled"
                            ? "border-rose-200 opacity-80"
                            : "border-amber-200"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              req.status === "confirmed"
                                ? "bg-emerald-50 text-emerald-700"
                                : req.status === "completed"
                                  ? "bg-indigo-50 text-indigo-700"
                                  : req.status === "cancelled"
                                    ? "bg-rose-50 text-rose-700"
                                    : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {req.status}
                          </span>
                          <span className="text-[11px] font-semibold tabular-nums text-slate-500">
                            {formatShortDate(req.requested_date)} · {req.time_slot}
                          </span>
                        </div>
                        <h4 className="mt-1.5 text-sm font-bold text-slate-900">
                          {toTitleCase(req.student_name)}{" "}
                          <span className="text-xs font-normal text-slate-500">
                            ({req.class_label})
                          </span>
                        </h4>
                        <p className="text-xs text-slate-600">
                          Parent: {toTitleCase(req.father_name)}
                          {req.primary_phone ? ` · ${req.primary_phone}` : ""}
                          {req.teacher_name
                            ? ` · Teacher: ${toTitleCase(req.teacher_name)}`
                            : ""}
                        </p>
                      </div>
                      {req.primary_phone && (
                        <a
                          href={buildWhatsAppUrl(req.primary_phone, waMsg)}
                          target="_blank"
                          rel="noreferrer"
                          title="Message Parent on WhatsApp"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-300/80 bg-emerald-100 text-[#16A34A] transition hover:bg-emerald-200 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-[#25D366]"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>

                    <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                      <strong>Topic:</strong> {req.topic}
                    </p>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void updateParentRequest(req.id, { status: "confirmed" })
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                          req.status === "confirmed"
                            ? "bg-emerald-600 text-white"
                            : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        }`}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void updateParentRequest(req.id, { status: "completed" })
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                          req.status === "completed"
                            ? "bg-indigo-600 text-white"
                            : "border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                        }`}
                      >
                        Complete
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void updateParentRequest(req.id, { status: "cancelled" })
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                          req.status === "cancelled"
                            ? "bg-rose-600 text-white"
                            : "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                        }`}
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="flex gap-1.5">
                      <input
                        value={reqNotesDraft[req.id] ?? ""}
                        onChange={(e) =>
                          setReqNotesDraft((d) => ({
                            ...d,
                            [req.id]: e.target.value,
                          }))
                        }
                        placeholder="Add teacher notes / room no..."
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void updateParentRequest(req.id, {
                            teacher_notes: reqNotesDraft[req.id] ?? "",
                          })
                        }
                        className="rounded-lg bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === "sessions" ? (
        isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]"
              >
                <SkeletonBar className="h-4 w-40" />
                <SkeletonBar className="mt-2 h-3 w-28" />
              </div>
            ))}
          </div>
        ) : slots.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
            <CalendarClock className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              No PTM sessions scheduled
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Create your first PTM session to generate bookable time slots automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {slots.map((s) => (
              <div
                key={s.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        s.status === "open"
                          ? "bg-emerald-50 text-emerald-700"
                          : s.status === "completed"
                          ? "bg-indigo-50 text-indigo-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {s.status}
                    </span>
                    <span className="text-xs font-medium tabular-nums text-slate-500">
                      {formatShortDate(s.ptm_date)}
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-bold text-slate-900">
                    {s.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                    {formatTime12h(s.start_time)} – {formatTime12h(s.end_time)} ·{" "}
                    {s.slot_duration_mins} min slots
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-500">
                    {s.class_label && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">
                        {s.class_label}
                      </span>
                    )}
                    {s.teacher_name && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">
                        {toTitleCase(s.teacher_name)}
                      </span>
                    )}
                    {s.room_no && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">
                        Room {s.room_no}
                      </span>
                    )}
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs">
                    <div>
                      <p className="font-bold tabular-nums text-slate-900">
                        {s.booked_count}/{s.total_capacity}
                      </p>
                      <p className="text-[10px] text-slate-500">Booked</p>
                    </div>
                    <div>
                      <p className="font-bold tabular-nums text-emerald-700">
                        {s.attended_count}
                      </p>
                      <p className="text-[10px] text-slate-500">Attended</p>
                    </div>
                    <div>
                      <p className="font-bold tabular-nums text-rose-600">
                        {s.no_show_count}
                      </p>
                      <p className="text-[10px] text-slate-500">No Show</p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSlotId(s.id);
                      setTab("grid");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Users className="h-3.5 w-3.5" />
                    Open Slot Grid
                  </button>
                  {isAdmin && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          void updateSessionStatus(
                            s,
                            s.status === "open" ? "closed" : "open"
                          )
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        {s.status === "open" ? "Close" : "Reopen"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteSession(s)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        /* Tab 2: Slot Grid & Check-In */
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <select
              value={selectedSlotId}
              onChange={(e) => setSelectedSlotId(e.target.value)}
              className="w-full max-w-md rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800"
            >
              {slots.length === 0 ? (
                <option value="">No PTM sessions available</option>
              ) : (
                slots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({formatShortDate(s.ptm_date)}) — {s.status}
                  </option>
                ))
              )}
            </select>
            {activeSlot && (
              <p className="text-xs font-medium text-slate-500">
                {formatTime12h(activeSlot.start_time)} –{" "}
                {formatTime12h(activeSlot.end_time)}
                {activeSlot.room_no ? ` · Room ${activeSlot.room_no}` : ""}
              </p>
            )}
          </div>

          {isLoadingGrid ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-busy="true">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]"
                >
                  <SkeletonBar className="h-4 w-28" />
                  <SkeletonBar className="mt-2 h-3 w-40" />
                </div>
              ))}
            </div>
          ) : timeLabels.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center text-sm text-slate-500">
              Select or create a PTM session to view its time slot grid.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {timeLabels.map((label) => {
                const booking = activeBookingsByLabel.get(label);
                if (!booking) {
                  return (
                    <div
                      key={label}
                      className="flex items-center justify-between rounded-2xl border border-dashed border-slate-300 bg-white p-4"
                    >
                      <div>
                        <p className="text-sm font-bold tabular-nums text-slate-700">
                          {label}
                        </p>
                        <p className="text-xs text-slate-400">Available slot</p>
                      </div>
                      {activeSlot?.status === "open" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setBookLabel(label);
                            setSelectedStudent(null);
                            setStudentQuery("");
                            setStudentHits([]);
                          }}
                          className="rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          + Book Student
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-slate-400">
                          Closed
                        </span>
                      )}
                    </div>
                  );
                }

                const waMsg = `📅 *PTM Slot Pass — ${toTitleCase(school.name)}*\nSession: ${activeSlot?.title ?? "PTM"}\nDate: ${activeSlot ? formatShortDate(activeSlot.ptm_date) : ""}\nTime Slot: *${label}*${activeSlot?.room_no ? `\nRoom: ${activeSlot.room_no}` : ""}\nStudent: ${toTitleCase(booking.student_name)} (${booking.class_label})\nParent: ${toTitleCase(booking.parent_name)} ji\n\nPlease arrive 5 minutes before your slot time.`;

                return (
                  <div
                    key={label}
                    className={`rounded-2xl border p-4 shadow-sm ${
                      booking.status === "attended"
                        ? "border-emerald-200 bg-emerald-50/40"
                        : booking.status === "no_show"
                        ? "border-rose-200 bg-rose-50/30"
                        : "border-indigo-200 bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white">
                          {label}
                        </span>
                        <h4 className="mt-1.5 text-sm font-bold text-slate-900">
                          {toTitleCase(booking.student_name)}{" "}
                          <span className="text-xs font-normal text-slate-500">
                            ({booking.class_label})
                          </span>
                        </h4>
                        <p className="text-xs text-slate-600">
                          {toTitleCase(booking.parent_name)} ·{" "}
                          <span className="tabular-nums">{booking.parent_phone}</span>
                        </p>
                      </div>
                      <a
                        href={buildWhatsAppUrl(booking.parent_phone, waMsg)}
                        target="_blank"
                        rel="noreferrer"
                        title="Send WhatsApp Slot Pass"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#15803D]"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                        Slot Pass
                      </a>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void updateBooking(booking.id, { status: "attended" })
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          booking.status === "attended"
                            ? "bg-emerald-600 text-white"
                            : "border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50"
                        }`}
                      >
                        Attended
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void updateBooking(booking.id, { status: "no_show" })
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          booking.status === "no_show"
                            ? "bg-rose-600 text-white"
                            : "border border-slate-200 bg-white text-slate-600 hover:bg-rose-50"
                        }`}
                      >
                        No Show
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void updateBooking(booking.id, { status: "cancelled" })
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100"
                      >
                        Free Slot
                      </button>
                    </div>

                    <div className="mt-2.5 flex gap-1.5">
                      <input
                        value={notesDraft[booking.id] ?? ""}
                        onChange={(e) =>
                          setNotesDraft((d) => ({
                            ...d,
                            [booking.id]: e.target.value,
                          }))
                        }
                        placeholder="Discussion notes..."
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void updateBooking(booking.id, {
                            discussion_notes: notesDraft[booking.id] ?? "",
                          })
                        }
                        className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-900"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Create PTM Session Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setCreateOpen(false)}
        >
          <form
            onSubmit={handleCreateSession}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                Create PTM Session
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Session Title *
                <input
                  required
                  value={form.title}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, title: e.target.value }))
                  }
                  placeholder="e.g., Half-Yearly Result PTM"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Date *
                  <input
                    required
                    type="date"
                    value={form.ptm_date}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, ptm_date: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Slot Duration (mins)
                  <select
                    value={form.slot_duration_mins}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        slot_duration_mins: Number(e.target.value),
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  >
                    {[5, 10, 15, 20, 30].map((m) => (
                      <option key={m} value={m}>
                        {m} minutes
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Start Time *
                  <input
                    required
                    type="time"
                    value={form.start_time}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, start_time: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  End Time *
                  <input
                    required
                    type="time"
                    value={form.end_time}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, end_time: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Class (optional)
                  <select
                    value={form.class_id}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, class_id: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-normal"
                  >
                    <option value="">All Classes</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} - {c.section}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Teacher (optional)
                  <select
                    value={form.teacher_id}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, teacher_id: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-normal"
                  >
                    <option value="">Any Teacher</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {toTitleCase(t.full_name)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Room No
                  <input
                    value={form.room_no}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, room_no: e.target.value }))
                    }
                    placeholder="e.g., 102"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                  />
                </label>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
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
                Create Session
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Book Student Modal */}
      {bookLabel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setBookLabel(null)}
        >
          <form
            onSubmit={handleBookStudent}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Book Time Slot
                </h2>
                <p className="text-xs font-semibold text-indigo-600 tabular-nums">
                  {bookLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookLabel(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                  placeholder="Search student by name, admission no, or phone..."
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-indigo-400 focus:outline-none"
                />
              </div>

              {selectedStudent ? (
                <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs">
                  <div>
                    <p className="font-bold text-indigo-950">
                      {toTitleCase(selectedStudent.full_name)}
                    </p>
                    <p className="text-indigo-700">
                      {selectedStudent.admission_no} · Father:{" "}
                      {toTitleCase(selectedStudent.father_name)} ({selectedStudent.phone})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedStudent(null)}
                    className="text-indigo-600 hover:underline"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <div className="max-h-52 space-y-1 overflow-y-auto">
                  {studentHits.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedStudent(s)}
                      className="flex w-full items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-left text-xs hover:bg-indigo-50"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {toTitleCase(s.full_name)}
                        </p>
                        <p className="text-slate-500">
                          {s.admission_no} · {toTitleCase(s.father_name)} · {s.phone}
                        </p>
                      </div>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {s.class_name ? `${s.class_name}-${s.class_section ?? ""}` : "Student"}
                      </span>
                    </button>
                  ))}
                  {studentQuery.trim().length >= 2 && studentHits.length === 0 && (
                    <p className="py-4 text-center text-xs text-slate-400">
                      No matching active students found.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setBookLabel(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!selectedStudent || isBooking}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {isBooking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Confirm Booking
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
