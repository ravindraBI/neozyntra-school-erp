"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Save,
} from "lucide-react";
import { useTeacherContext } from "@/components/teacher/TeacherAppShell";
import {
  formatShortDate,
} from "@/components/super-admin/helpers";
import { getTodayIstString } from "@/lib/attendance/format";
import { toTitleCase } from "@/lib/format/text";
import { buildWhatsAppUrl } from "@/types/sprint4c";
import type { TeacherAssignedClass } from "@/types/teacher-app";

type AttStatus = "present" | "absent" | "late";

interface StudentRow {
  student_id: string;
  admission_no: string;
  roll_no: string | null;
  full_name: string;
  father_name: string;
  phone: string;
  status: string | null;
  whatsapp_notified_at: string | null;
}

export default function TeacherAttendancePage() {
  const searchParams = useSearchParams();
  const { session, school, refreshTick } = useTeacherContext();

  const [classes, setClasses] = useState<TeacherAssignedClass[]>([]);
  const [classId, setClassId] = useState(searchParams.get("classId") ?? "");
  const [date, setDate] = useState(getTodayIstString());
  const [rows, setRows] = useState<StudentRow[]>([]);
  const [draft, setDraft] = useState<Record<string, AttStatus>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      const res = await fetch("/api/teacher/home", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        assignedClasses?: TeacherAssignedClass[];
      };
      if (cancelled || !res.ok) return;
      const list = json.assignedClasses ?? [];
      setClasses(list);
      setClassId((prev) =>
        prev && list.some((c) => c.id === prev) ? prev : list[0]?.id ?? ""
      );
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  const loadRoster = useCallback(async () => {
    if (!classId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await fetch(
        `/api/school/attendance/students?classId=${encodeURIComponent(
          classId
        )}&date=${encodeURIComponent(date)}&sessionId=${encodeURIComponent(
          session.id
        )}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as {
        students?: StudentRow[];
        error?: string;
      };
      if (!res.ok || !json.students) {
        setError(json.error || "Failed to load class roster.");
        return;
      }
      setRows(json.students);
      const next: Record<string, AttStatus> = {};
      for (const s of json.students) {
        if (
          s.status === "present" ||
          s.status === "absent" ||
          s.status === "late"
        ) {
          next[s.student_id] = s.status;
        }
      }
      setDraft(next);
    } finally {
      setLoading(false);
    }
  }, [classId, date, session.id]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  function markAllPresent() {
    const next: Record<string, AttStatus> = {};
    for (const s of rows) next[s.student_id] = "present";
    setDraft(next);
  }

  async function handleSave() {
    if (!classId || rows.length === 0) return;
    const records = rows
      .filter((s) => Boolean(draft[s.student_id]))
      .map((s) => ({
        student_id: s.student_id,
        status: draft[s.student_id],
        remarks: null,
      }));
    if (records.length === 0) {
      setError("Mark at least one student before saving.");
      return;
    }
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await fetch("/api/school/attendance/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: session.id,
          class_id: classId,
          attendance_date: date,
          records,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save attendance.");
        return;
      }
      setSavedMsg("Attendance saved successfully!");
      await loadRoster();
    } finally {
      setSaving(false);
    }
  }

  async function handleWhatsApp(s: StudentRow) {
    const clsLabel = classes.find((c) => c.id === classId)?.label ?? "Class";
    const msg = `Namaste ${toTitleCase(s.father_name)} ji,\nFrom ${toTitleCase(
      school.name
    )}: Your ward ${toTitleCase(s.full_name)} (${clsLabel}) is marked ABSENT today (${formatShortDate(
      date
    )}). Please inform the school office if on leave.`;
    window.open(buildWhatsAppUrl(s.phone, msg), "_blank", "noopener,noreferrer");
    await fetch("/api/school/attendance/students/mark-notified", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        student_id: s.student_id,
        academic_session_id: session.id,
        attendance_date: date,
      }),
    });
  }

  const absentRows = rows.filter((s) => draft[s.student_id] === "absent");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold text-slate-900">
          Mark Attendance
        </h1>
        <p className="text-xs text-slate-500">
          Tap P / A / L and save in seconds.
        </p>
      </div>

      <div className="erp-card grid grid-cols-2 gap-2 rounded-2xl p-3">
        <select
          value={classId}
          onChange={(e) => setClassId(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800"
        >
          {classes.length === 0 ? (
            <option value="">No assigned classes</option>
          ) : (
            classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))
          )}
        </select>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800"
        />
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      {savedMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {savedMsg}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={markAllPresent}
          disabled={rows.length === 0}
          className="flex-1 rounded-xl border border-emerald-200 bg-emerald-50 py-2 text-xs font-bold text-emerald-700 active:scale-[0.98]"
        >
          Mark All Present
        </button>
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving || rows.length === 0}
          className="nz-accent-btn inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold shadow-sm disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          Save ({Object.keys(draft).length}/{rows.length})
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-xs text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading students...
        </div>
      ) : rows.length === 0 ? (
        <div className="erp-card rounded-2xl py-12 text-center text-xs text-slate-500">
          No students found in this class.
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((s) => {
            const st = draft[s.student_id];
            return (
              <div
                key={s.student_id}
                className="erp-card flex items-center justify-between gap-2 rounded-2xl p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900">
                    {s.roll_no ? `#${s.roll_no} ` : ""}
                    {toTitleCase(s.full_name)}
                  </p>
                  <p className="truncate text-[10px] text-slate-500">
                    {toTitleCase(s.father_name)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {(
                    [
                      { k: "present", label: "P", cls: "bg-emerald-600 text-white" },
                      { k: "absent", label: "A", cls: "bg-rose-600 text-white" },
                      { k: "late", label: "L", cls: "bg-amber-500 text-white" },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.k}
                      type="button"
                      onClick={() =>
                        setDraft((d) => ({ ...d, [s.student_id]: btn.k }))
                      }
                      className={`h-9 w-9 rounded-xl text-xs font-extrabold transition ${
                        st === btn.k
                          ? btn.cls
                          : "border border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {absentRows.length > 0 && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5 space-y-2">
          <p className="text-xs font-bold text-rose-800">
            Absentee WhatsApp Alerts ({absentRows.length})
          </p>
          {absentRows.map((s) => (
            <div
              key={`ab-${s.student_id}`}
              className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs"
            >
              <span className="truncate font-semibold text-slate-800">
                {toTitleCase(s.full_name)}
              </span>
              <button
                type="button"
                onClick={() => void handleWhatsApp(s)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                <MessageCircle className="h-3 w-3" />
                Alert
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
