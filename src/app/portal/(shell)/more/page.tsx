"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import {
  AlertCircle,
  Bell,
  BookOpenText,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  Pin,
  Send,
} from "lucide-react";
import { usePortalContext } from "@/components/portal/PortalShell";
import { formatShortDate } from "@/components/super-admin/helpers";
import { getTodayIstString } from "@/lib/attendance/format";
import { toTitleCase } from "@/lib/format/text";
import { formatTime12h } from "@/types/sprint4c";
import type { PortalDailyResponse, PortalPtmResponse } from "@/types/portal";

type MoreTab = "timetable" | "diary" | "notices" | "holidays" | "ptm" | "pin";

const DAYS = [
  { id: 1, label: "Mon" },
  { id: 2, label: "Tue" },
  { id: 3, label: "Wed" },
  { id: 4, label: "Thu" },
  { id: 5, label: "Fri" },
  { id: 6, label: "Sat" },
];

const PTM_TIME_SLOTS = [
  "09:00 AM - 09:30 AM",
  "09:30 AM - 10:00 AM",
  "10:00 AM - 10:30 AM",
  "10:30 AM - 11:00 AM",
  "11:00 AM - 11:30 AM",
  "11:30 AM - 12:00 PM",
  "12:00 PM - 12:30 PM",
  "01:00 PM - 01:30 PM",
  "01:30 PM - 02:00 PM",
];

function getTodayWeekday(): number {
  const iso = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
  }).format(new Date());
  const map: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[iso] ?? 1;
}

export default function PortalMorePage() {
  const sp = useSearchParams();
  const { activeStudentId, children, mode, family, markPinSet } = usePortalContext();
  const isParent = mode === "parent";

  const initialTabRaw = (sp.get("tab") ?? "timetable").toLowerCase();
  const allowedTabs: MoreTab[] = isParent
    ? ["timetable", "diary", "notices", "holidays", "ptm", "pin"]
    : ["timetable", "diary", "notices", "holidays"];
  const initialTab: MoreTab = allowedTabs.includes(initialTabRaw as MoreTab)
    ? (initialTabRaw as MoreTab)
    : "timetable";

  const [tab, setTab] = useState<MoreTab>(initialTab);
  const [selectedDay, setSelectedDay] = useState<number>(() => getTodayWeekday());

  // PTM booking form state
  const [ptmStudentId, setPtmStudentId] = useState(activeStudentId);
  const [ptmDate, setPtmDate] = useState(() => getTodayIstString());
  const [ptmTimeSlot, setPtmTimeSlot] = useState(PTM_TIME_SLOTS[0]);
  const [ptmTopic, setPtmTopic] = useState("");
  const [ptmSaving, setPtmSaving] = useState(false);
  const [ptmMsg, setPtmMsg] = useState<string | null>(null);
  const [ptmErr, setPtmErr] = useState<string | null>(null);

  // Set PIN form state
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinSaving, setPinSaving] = useState(false);
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [pinErr, setPinErr] = useState<string | null>(null);

  const {
    data: daily,
    error: dailyError,
    isLoading: dailyLoading,
  } = useSWR<PortalDailyResponse>(
    activeStudentId
      ? `/api/portal/daily?studentId=${encodeURIComponent(activeStudentId)}`
      : null
  );

  const {
    data: ptmData,
    mutate: mutatePtm,
    isLoading: ptmLoading,
  } = useSWR<PortalPtmResponse>(tab === "ptm" ? "/api/portal/ptm" : null);

  async function handleBookPtm(e: React.FormEvent) {
    e.preventDefault();
    setPtmMsg(null);
    setPtmErr(null);
    setPtmSaving(true);
    try {
      const res = await fetch("/api/portal/ptm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: ptmStudentId || activeStudentId,
          requested_date: ptmDate,
          time_slot: ptmTimeSlot,
          topic: ptmTopic.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPtmErr(json.error || "Failed to book PTM slot.");
        return;
      }
      setPtmTopic("");
      setPtmMsg("PTM meeting request submitted! The class teacher will confirm shortly.");
      await mutatePtm();
    } finally {
      setPtmSaving(false);
    }
  }

  async function handleSavePin(e: React.FormEvent) {
    e.preventDefault();
    setPinMsg(null);
    setPinErr(null);
    if (!/^\d{4}$/.test(newPin)) {
      setPinErr("PIN must be exactly 4 digits.");
      return;
    }
    if (newPin !== confirmPin) {
      setPinErr("New PIN and Confirm PIN do not match.");
      return;
    }
    setPinSaving(true);
    try {
      const res = await fetch("/api/portal/auth/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_pin: family.has_pin ? currentPin : undefined,
          new_pin: newPin,
          confirm_pin: confirmPin,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) {
        setPinErr(json.error || "Failed to save PIN.");
        return;
      }
      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
      markPinSet();
      setPinMsg(json.message || "4-digit PIN saved securely!");
    } finally {
      setPinSaving(false);
    }
  }

  const slotMap = new Map(
    (daily?.timetable ?? [])
      .filter((s) => s.day_of_week === selectedDay)
      .map((s) => [s.period_id, s])
  );

  const selectedPtmChild =
    children.find((c) => c.id === (ptmStudentId || activeStudentId)) ?? children[0];

  const tabMeta: { id: MoreTab; label: string; icon: typeof Clock }[] = [
    { id: "timetable", label: "Timetable", icon: Clock },
    { id: "diary", label: "Diary", icon: BookOpenText },
    { id: "notices", label: "Notices", icon: Bell },
    { id: "holidays", label: "Holidays", icon: CalendarDays },
    ...(isParent
      ? [
          { id: "ptm" as MoreTab, label: "PTM", icon: CalendarClock },
          { id: "pin" as MoreTab, label: "Login PIN", icon: KeyRound },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
          School Desk &amp; Daily Hub
        </h1>
        <p className="text-[11px] text-slate-500">
          Timetable, Homework Diary, Circulars, Holidays{isParent ? ", PTM & PIN" : ""}
        </p>
      </div>

      {/* Horizontal Scrollable Pill Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {tabMeta.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? "border-[#3B5BFD] bg-[#3B5BFD] text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {dailyError && tab !== "ptm" && tab !== "pin" && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{dailyError.message || "Failed to load school data."}</span>
        </div>
      )}

      {/* TIMETABLE */}
      {tab === "timetable" && (
        <div className="space-y-3">
          <div className="grid grid-cols-6 gap-1 rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
            {DAYS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedDay(d.id)}
                className={`rounded-xl py-1.5 text-xs font-bold transition ${
                  selectedDay === d.id
                    ? "bg-white text-[#3B5BFD] shadow-sm dark:bg-slate-900 dark:text-indigo-400"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          {dailyLoading && !daily ? (
            <Loader2 className="mx-auto my-8 h-5 w-5 animate-spin text-[#3B5BFD]" />
          ) : !daily || daily.periods.length === 0 ? (
            <div className="erp-card rounded-3xl py-12 text-center text-xs text-slate-500">
              No class timetable published yet.
            </div>
          ) : (
            <div className="space-y-2">
              {daily.periods.map((p) => {
                if (p.is_break) {
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-2xl border border-dashed border-amber-300 bg-amber-50/70 px-4 py-2.5 text-xs font-bold text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                    >
                      <span>{p.name}</span>
                      <span className="font-mono text-[10px]">
                        {formatTime12h(p.start_time)} – {formatTime12h(p.end_time)}
                      </span>
                    </div>
                  );
                }
                const slot = slotMap.get(p.id);
                return (
                  <div
                    key={p.id}
                    className="erp-card flex items-center justify-between gap-3 rounded-2xl border-l-4 border-l-[#3B5BFD] p-3.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-extrabold text-slate-900 dark:text-white">
                        {slot ? slot.subject_name : "Free / Unassigned"}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {slot ? toTitleCase(slot.teacher_name) : p.name}
                        {slot?.room_no ? ` · Room ${slot.room_no}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono text-[10px] font-semibold text-slate-500">
                      <p className="text-[#3B5BFD] dark:text-indigo-400">{p.name}</p>
                      <p>
                        {formatTime12h(p.start_time)} – {formatTime12h(p.end_time)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* DIARY / HOMEWORK */}
      {tab === "diary" && (
        <div className="space-y-2.5">
          {dailyLoading && !daily ? (
            <Loader2 className="mx-auto my-8 h-5 w-5 animate-spin text-[#3B5BFD]" />
          ) : !daily || daily.diary.length === 0 ? (
            <div className="erp-card rounded-3xl py-12 text-center text-xs text-slate-500">
              No diary or homework entries logged yet.
            </div>
          ) : (
            daily.diary.map((entry) => (
              <div key={entry.id} className="erp-card rounded-3xl p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                    {entry.subject_name}
                    {entry.period_no ? ` · P${entry.period_no}` : ""}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {formatShortDate(entry.log_date)}
                  </span>
                </div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {entry.topic_taught}
                </p>
                {entry.classwork && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    <strong>CW:</strong> {entry.classwork}
                  </p>
                )}
                {entry.homework && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] font-medium text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200">
                    <strong>Homework:</strong> {entry.homework}
                  </div>
                )}
                <p className="text-[10px] text-slate-400">
                  By {toTitleCase(entry.teacher_name)}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* NOTICES */}
      {tab === "notices" && (
        <div className="space-y-2.5">
          {dailyLoading && !daily ? (
            <Loader2 className="mx-auto my-8 h-5 w-5 animate-spin text-[#3B5BFD]" />
          ) : !daily || daily.notices.length === 0 ? (
            <div className="erp-card rounded-3xl py-12 text-center text-xs text-slate-500">
              No official notices posted yet.
            </div>
          ) : (
            daily.notices.map((n) => (
              <div key={n.id} className="erp-card rounded-3xl p-4 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-extrabold text-slate-900 dark:text-white">
                    {n.is_pinned && <Pin className="mr-1 inline h-3.5 w-3.5 text-amber-500" />}
                    {n.title}
                  </h3>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                      n.priority === "urgent"
                        ? "bg-rose-100 text-rose-700"
                        : n.priority === "important"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {n.priority}
                  </span>
                </div>
                <p className="whitespace-pre-line text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {n.body}
                </p>
                <p className="text-[10px] text-slate-400">
                  {formatShortDate(n.created_at.slice(0, 10))}
                  {n.audience === "class" ? " · Class Notice" : " · All Parents"}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* HOLIDAYS */}
      {tab === "holidays" && (
        <div className="space-y-2.5">
          {dailyLoading && !daily ? (
            <Loader2 className="mx-auto my-8 h-5 w-5 animate-spin text-[#3B5BFD]" />
          ) : !daily || daily.holidays.length === 0 ? (
            <div className="erp-card rounded-3xl py-12 text-center text-xs text-slate-500">
              No upcoming holidays or events on the calendar.
            </div>
          ) : (
            daily.holidays.map((ev) => (
              <div
                key={ev.id}
                className="erp-card flex items-start justify-between gap-3 rounded-2xl p-4 text-xs"
              >
                <div className="min-w-0">
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                      ev.event_type === "holiday" || ev.event_type === "vacation"
                        ? "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300"
                        : ev.event_type === "ptm"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-sky-100 text-sky-700"
                    }`}
                  >
                    {ev.event_type}
                  </span>
                  <p className="mt-1 font-bold text-slate-900 dark:text-white">{ev.title}</p>
                  {ev.description && (
                    <p className="mt-0.5 text-[11px] text-slate-500">{ev.description}</p>
                  )}
                </div>
                <div className="shrink-0 text-right font-mono text-[10px] font-semibold text-slate-500">
                  <p>{formatShortDate(ev.start_date)}</p>
                  {ev.end_date !== ev.start_date && (
                    <p>to {formatShortDate(ev.end_date)}</p>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* PTM SELF-BOOKING (Parent Mode ONLY) */}
      {tab === "ptm" && isParent && (
        <div className="space-y-4">
          <form onSubmit={handleBookPtm} className="erp-card rounded-3xl p-4 space-y-3 text-xs">
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-white">
              <CalendarClock className="h-4 w-4 text-[#3B5BFD]" />
              Request a Parent-Teacher Meeting
            </h2>

            {ptmErr && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                {ptmErr}
              </div>
            )}
            {ptmMsg && (
              <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{ptmMsg}</span>
              </div>
            )}

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Select Child
              <select
                value={ptmStudentId || activeStudentId}
                onChange={(e) => setPtmStudentId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-normal"
              >
                {children.map((c) => (
                  <option key={c.id} value={c.id}>
                    {toTitleCase(c.full_name)} ({c.class_label})
                  </option>
                ))}
              </select>
              {selectedPtmChild && (
                <span className="mt-1 block text-[10px] font-normal text-slate-500">
                  Will be routed to:{" "}
                  <strong>
                    {selectedPtmChild.class_teacher_name
                      ? toTitleCase(selectedPtmChild.class_teacher_name)
                      : "School Office / Class Teacher"}
                  </strong>
                </span>
              )}
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                Preferred Date *
                <input
                  required
                  type="date"
                  min={getTodayIstString()}
                  value={ptmDate}
                  onChange={(e) => setPtmDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-normal"
                />
              </label>
              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                Time Slot *
                <select
                  value={ptmTimeSlot}
                  onChange={(e) => setPtmTimeSlot(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-normal"
                >
                  {PTM_TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Discussion Topic *
              <textarea
                required
                minLength={3}
                rows={2}
                value={ptmTopic}
                onChange={(e) => setPtmTopic(e.target.value)}
                placeholder="e.g., Math progress review, attendance update..."
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-normal"
              />
            </label>

            <button
              type="submit"
              disabled={ptmSaving}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#3B5BFD] to-[#5B4DF7] py-2.5 text-xs font-bold text-white shadow-sm disabled:opacity-60"
            >
              {ptmSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Submit PTM Request
            </button>
          </form>

          {/* Existing Bookings */}
          <div className="space-y-2">
            <h3 className="px-1 text-xs font-extrabold uppercase tracking-wide text-slate-500">
              Your PTM Requests ({ptmData?.bookings.length ?? 0})
            </h3>
            {ptmLoading && !ptmData ? (
              <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#3B5BFD]" />
            ) : !ptmData || ptmData.bookings.length === 0 ? (
              <div className="erp-card rounded-3xl py-8 text-center text-xs text-slate-500">
                No PTM requests submitted yet.
              </div>
            ) : (
              ptmData.bookings.map((b) => (
                <div key={b.id} className="erp-card rounded-2xl p-3.5 text-xs space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">
                        {toTitleCase(b.student_name)} ({b.class_label})
                      </p>
                      <p className="text-[10px] font-mono text-slate-500">
                        {formatShortDate(b.requested_date)} · {b.time_slot}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                        b.status === "confirmed"
                          ? "bg-emerald-100 text-emerald-700"
                          : b.status === "completed"
                            ? "bg-indigo-100 text-indigo-700"
                            : b.status === "cancelled"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {b.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-700 dark:text-slate-200">{b.topic}</p>
                  {b.teacher_name && (
                    <p className="text-[10px] text-slate-500">
                      Teacher: {toTitleCase(b.teacher_name)}
                    </p>
                  )}
                  {b.teacher_notes && (
                    <p className="rounded-xl bg-slate-50 px-2.5 py-1.5 text-[11px] italic text-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                      Note: {b.teacher_notes}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SET 4-DIGIT PIN (Parent Mode ONLY) */}
      {tab === "pin" && isParent && (
        <form onSubmit={handleSavePin} className="erp-card rounded-3xl p-4 space-y-3 text-xs">
          <div className="flex items-start gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-[#3B5BFD] dark:bg-indigo-950/60 dark:text-indigo-300">
              <KeyRound className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {family.has_pin ? "Update 4-Digit Login PIN" : "Set Custom 4-Digit Login PIN"}
              </h2>
              <p className="text-[11px] text-slate-500">
                {family.has_pin
                  ? "A custom PIN is currently active for your family portal login."
                  : "Optional: replace Child DOB login with a quick 4-digit family PIN."}
              </p>
            </div>
          </div>

          {pinErr && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {pinErr}
            </div>
          )}
          {pinMsg && (
            <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{pinMsg}</span>
            </div>
          )}

          {family.has_pin && (
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Current 4-Digit PIN *
              <input
                required
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/[^\d]/g, "").slice(0, 4))}
                placeholder="••••"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center font-mono text-base tracking-[0.5em]"
              />
            </label>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              New 4-Digit PIN *
              <input
                required
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/[^\d]/g, "").slice(0, 4))}
                placeholder="••••"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center font-mono text-base tracking-[0.5em]"
              />
            </label>
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Confirm PIN *
              <input
                required
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                value={confirmPin}
                onChange={(e) =>
                  setConfirmPin(e.target.value.replace(/[^\d]/g, "").slice(0, 4))
                }
                placeholder="••••"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center font-mono text-base tracking-[0.5em]"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={pinSaving}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#0F172A] py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            {pinSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save Secure PIN
          </button>
        </form>
      )}
    </div>
  );
}
