"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import {
  CalendarClock,
  ChevronRight,
  KeyRound,
  Loader2,
  MessageCircle,
  Moon,
  Phone,
  Search,
  Sun,
  Users,
} from "lucide-react";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { useTeacherContext } from "@/components/teacher/TeacherAppShell";
import { useTheme } from "@/components/theme/ThemeProvider";
import { toTitleCase } from "@/lib/format/text";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import { buildWhatsAppUrl, formatTime12h } from "@/types/sprint4c";
import type { TeacherHomeResponse } from "@/types/teacher-app";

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
  const { school, teacher, profile, session } = useTeacherContext();
  const { resolvedTheme, toggleLightDark } = useTheme();

  const [section, setSection] = useState<
    "menu" | "students" | "timetable" | "password"
  >(sp.get("view") === "timetable" ? "timetable" : "menu");

  const [search, setSearch] = useState("");
  const [pw, setPw] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const { data: homeData } = useSWR<TeacherHomeResponse>("/api/teacher/home");
  const { data: stuData, isLoading: stuLoading } = useSWR<{
    students?: StudentItem[];
  }>(
    section === "students"
      ? `/api/teacher/students?search=${encodeURIComponent(search.trim())}`
      : null
  );

  const students = stuData?.students ?? [];
  const timetable = homeData?.weeklyTimetable ?? [];
  const initials = (teacher.full_name || "T").slice(0, 1).toUpperCase();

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
      {/* Dark Navy Rounded Profile Hero Card */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#111827] to-[#1E1B4B] p-5 text-white shadow-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-indigo-500/25 blur-3xl"
        />
        <div className="relative flex items-center gap-3.5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#3B5BFD] to-violet-500 text-xl font-black text-white ring-2 ring-white/25">
            {teacher.photo_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={teacher.photo_url}
                alt={teacher.full_name}
                className="h-full w-full object-cover"
              />
            ) : (
              initials
            )}
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-extrabold tracking-tight">
              {toTitleCase(teacher.full_name)}
            </h1>
            <p className="truncate text-xs text-slate-300">
              {profile.email}
            </p>
            <p className="mt-0.5 font-mono text-[10px] font-bold text-indigo-300">
              {teacher.emp_code} · {toTitleCase(school.name)} ({session.name})
            </p>
          </div>
        </div>

        {/* 3-Column Glass Stat Strip */}
        <div className="relative mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-white/[0.08] p-3 text-center ring-1 ring-inset ring-white/10 backdrop-blur">
          <div>
            <p className="text-lg font-extrabold tabular-nums">
              {homeData?.snapshot.assignedClassesCount ?? 0}
            </p>
            <p className="text-[10px] text-slate-300">Classes</p>
          </div>
          <div className="border-x border-white/10">
            <p className="text-lg font-extrabold tabular-nums">
              {homeData?.snapshot.myStudentsCount ?? 0}
            </p>
            <p className="text-[10px] text-slate-300">Students</p>
          </div>
          <div>
            <p className="text-lg font-extrabold tabular-nums">
              {homeData?.snapshot.weeklyPeriodsCount ?? 0}
            </p>
            <p className="text-[10px] text-slate-300">Periods/wk</p>
          </div>
        </div>
      </section>

      {section !== "menu" && (
        <button
          type="button"
          onClick={() => setSection("menu")}
          className="text-xs font-bold text-[#3B5BFD]"
        >
          ← Back to Profile Menu
        </button>
      )}

      {/* Main Profile Menu Cards */}
      {section === "menu" && (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => setSection("students")}
            className="erp-card flex w-full items-center justify-between rounded-2xl p-4 text-left transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                <Users className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-bold text-slate-900">
                  My Students Directory
                </span>
                <span className="block text-[11px] text-slate-500">
                  1-tap Call &amp; WhatsApp contacts
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => setSection("timetable")}
            className="erp-card flex w-full items-center justify-between rounded-2xl p-4 text-left transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-[#3B5BFD]">
                <CalendarClock className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-bold text-slate-900">
                  Full Weekly Timetable
                </span>
                <span className="block text-[11px] text-slate-500">
                  Complete Mon–Sat schedule
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={toggleLightDark}
            className="erp-card flex w-full items-center justify-between rounded-2xl p-4 text-left transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                {resolvedTheme === "dark" ? (
                  <Sun className="h-5 w-5" />
                ) : (
                  <Moon className="h-5 w-5" />
                )}
              </span>
              <span>
                <span className="block text-sm font-bold text-slate-900">
                  Appearance: {resolvedTheme === "dark" ? "Dark" : "Light"}
                </span>
                <span className="block text-[11px] text-slate-500">
                  Tap to switch theme mode
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => setSection("password")}
            className="erp-card flex w-full items-center justify-between rounded-2xl p-4 text-left transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <KeyRound className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-bold text-slate-900">
                  Change Password
                </span>
                <span className="block text-[11px] text-slate-500">
                  Update your login credentials
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <div className="pt-1">
            <LogoutButton variant="light" fullWidth />
          </div>
        </div>
      )}

      {/* My Students Directory */}
      {section === "students" && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, father, phone..."
              className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-xs"
            />
          </div>
          {stuLoading && !stuData ? (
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
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-sky-600"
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
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Weekly Timetable */}
      {section === "timetable" && (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5, 6].map((day) => {
            const slots = timetable.filter((t) => t.day_of_week === day);
            if (slots.length === 0) return null;
            return (
              <div key={day} className="erp-card rounded-2xl p-4 space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#3B5BFD]">
                  {DAYS[day]}
                </p>
                {slots.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-xl border-l-4 border-l-[#3B5BFD] bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/70"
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

      {/* Change Password */}
      {section === "password" && (
        <form
          onSubmit={changePassword}
          className="erp-card rounded-2xl p-4 space-y-3"
        >
          <p className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <KeyRound className="h-4 w-4 text-[#3B5BFD]" />
            Change Password
          </p>
          <input
            type="password"
            required
            minLength={8}
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="New password (min 8 chars)"
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs"
          />
          {pwErr && <p className="text-xs text-rose-600">{pwErr}</p>}
          {pwMsg && <p className="text-xs text-emerald-600">{pwMsg}</p>}
          <button
            type="submit"
            className="nz-accent-btn w-full rounded-xl py-2.5 text-xs font-bold"
          >
            Update Password
          </button>
        </form>
      )}
    </div>
  );
}
