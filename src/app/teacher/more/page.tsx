"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  KeyRound,
  Loader2,
  MessageCircle,
  Phone,
  Search,
} from "lucide-react";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { useTeacherContext } from "@/components/teacher/TeacherAppShell";
import { toTitleCase } from "@/lib/format/text";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import { buildWhatsAppUrl, formatTime12h } from "@/types/sprint4c";
import type { TeacherLectureItem } from "@/types/teacher-app";

interface StudentItem {
  id: string;
  admission_no: string;
  full_name: string;
  father_name: string;
  phone: string;
  class_label: string;
  roll_no: string | null;
}

const DAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function TeacherMorePage() {
  const sp = useSearchParams();
  const { school, teacher, session, refreshTick } = useTeacherContext();
  const [section, setSection] = useState<"students" | "timetable" | "account">(
    sp.get("view") === "timetable" ? "timetable" : "students"
  );

  const [students, setStudents] = useState<StudentItem[]>([]);
  const [search, setSearch] = useState("");
  const [timetable, setTimetable] = useState<TeacherLectureItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [pw, setPw] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const [sRes, hRes] = await Promise.all([
        fetch(
          `/api/teacher/students?search=${encodeURIComponent(search.trim())}`,
          { cache: "no-store" }
        ),
        fetch("/api/teacher/home", { cache: "no-store" }),
      ]);
      if (cancelled) return;
      if (sRes.ok) {
        const sj = await sRes.json();
        setStudents(sj.students ?? []);
      }
      if (hRes.ok) {
        const hj = await hRes.json();
        setTimetable(hj.weeklyTimetable ?? []);
      }
      setLoading(false);
    }
    const t = window.setTimeout(() => void load(), 180);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [search, refreshTick]);

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);
    if (pw.length < 8) {
      setPwErr("Password must be at least 8 characters.");
      return;
    }
    const supabase = createBrowserSupabase();
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) setPwErr(error.message);
    else {
      setPw("");
      setPwMsg("Password updated successfully!");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex rounded-xl bg-slate-200/70 p-1">
        {(
          [
            { id: "students", label: "My Students" },
            { id: "timetable", label: "Timetable" },
            { id: "account", label: "Account" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSection(t.id)}
            className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
              section === t.id
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {section === "students" && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, father, phone..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs"
            />
          </div>
          {loading ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
          ) : students.length === 0 ? (
            <div className="erp-card rounded-2xl py-10 text-center text-xs text-slate-500">
              No students found in your assigned classes.
            </div>
          ) : (
            students.map((s) => (
              <div
                key={s.id}
                className="erp-card flex items-center justify-between gap-2 rounded-2xl p-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-slate-900">
                    {s.roll_no ? `#${s.roll_no} ` : ""}
                    {toTitleCase(s.full_name)}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {s.class_label} · {toTitleCase(s.father_name)}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <a
                    href={`tel:+91${s.phone.replace(/[^\d]/g, "").slice(-10)}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-sky-600"
                  >
                    <Phone className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href={buildWhatsAppUrl(
                      s.phone,
                      `Namaste ${toTitleCase(s.father_name)} ji, message from ${toTitleCase(school.name)} regarding ${toTitleCase(s.full_name)}.`
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {section === "timetable" && (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5, 6].map((day) => {
            const slots = timetable.filter((t) => t.day_of_week === day);
            if (slots.length === 0) return null;
            return (
              <div key={day} className="erp-card rounded-2xl p-3.5 space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
                  {DAYS[day]}
                </p>
                {slots.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/70"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        {s.subject_name} · {s.class_label}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {s.period_name} ({formatTime12h(s.start_time)})
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
          {timetable.length === 0 && (
            <div className="erp-card rounded-2xl py-10 text-center text-xs text-slate-500">
              No weekly timetable entries assigned yet.
            </div>
          )}
        </div>
      )}

      {section === "account" && (
        <div className="space-y-3">
          <div className="erp-card rounded-2xl p-4 text-xs space-y-1">
            <p className="font-bold text-slate-900">
              {toTitleCase(school.name)}
            </p>
            <p className="font-mono text-indigo-600">{school.school_code}</p>
            <p className="text-slate-500">Session: {session.name}</p>
            <p className="text-slate-500">
              Teacher: {toTitleCase(teacher.full_name)} ({teacher.emp_code})
            </p>
          </div>

          <form onSubmit={changePassword} className="erp-card rounded-2xl p-4 space-y-2.5">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
              Change Password
            </p>
            <input
              type="password"
              required
              minLength={8}
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            {pwErr && <p className="text-[11px] text-rose-600">{pwErr}</p>}
            {pwMsg && <p className="text-[11px] text-emerald-600">{pwMsg}</p>}
            <button
              type="submit"
              className="nz-accent-btn w-full rounded-xl py-2 text-xs font-bold"
            >
              Update Password
            </button>
          </form>

          <LogoutButton variant="light" fullWidth />
        </div>
      )}
    </div>
  );
}
