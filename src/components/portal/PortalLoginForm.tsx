"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  GraduationCap,
  KeyRound,
  Loader2,
  Moon,
  ShieldCheck,
  Sun,
  Users,
} from "lucide-react";
import { useTheme } from "@/components/theme/ThemeProvider";

type LoginTab = "parent" | "student";
type ParentCredType = "dob" | "pin";

export function PortalLoginForm() {
  const router = useRouter();
  const { resolvedTheme, toggleLightDark } = useTheme();

  const [mode, setMode] = useState<LoginTab>("parent");
  const [schoolCode, setSchoolCode] = useState("");
  const [phone, setPhone] = useState("");
  const [parentCredType, setParentCredType] = useState<ParentCredType>("dob");
  const [credential, setCredential] = useState("");

  const [scholarOrAdmNo, setScholarOrAdmNo] = useState("");
  const [studentDob, setStudentDob] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const payload =
        mode === "parent"
          ? {
              mode: "parent",
              school_code: schoolCode.trim().toUpperCase(),
              phone: phone.trim(),
              credential: credential.trim(),
            }
          : {
              mode: "student",
              school_code: schoolCode.trim().toUpperCase(),
              scholar_or_admission_no: scholarOrAdmNo.trim(),
              dob: studentDob.trim(),
            };

      const res = await fetch("/api/portal/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Sign-in failed. Please verify your details.");
        return;
      }

      router.replace("/portal");
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-[#F5F7FF] px-4 py-10 dark:bg-[#0B1120]">
      {/* Subtle Ambient Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -right-24 -top-24 h-80 w-80 rounded-full bg-indigo-400/15 blur-3xl dark:bg-indigo-500/15"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-24 -left-24 h-80 w-80 rounded-full bg-sky-400/15 blur-3xl dark:bg-sky-500/10"
      />

      {/* Top Corner Theme Toggle */}
      <div className="fixed right-4 top-4 z-10">
        <button
          type="button"
          onClick={toggleLightDark}
          aria-label="Toggle Light/Dark theme"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200/80 bg-white/90 text-slate-600 shadow-sm backdrop-blur transition hover:bg-white dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-300"
        >
          {resolvedTheme === "dark" ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>
      </div>

      <div className="relative z-10 w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#3B5BFD] to-[#5B4DF7] text-white shadow-lg shadow-indigo-500/30">
            <GraduationCap className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Parent &amp; Student Portal
          </h1>
          <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            Attendance, Fees, Report Cards, Hall Tickets, Diary &amp; PTM — all in one place.
          </p>
        </div>

        {/* Main Card */}
        <div className="erp-card rounded-3xl p-6 sm:p-7">
          {/* Toggle Tabs */}
          <div className="mb-5 grid grid-cols-2 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => {
                setMode("parent");
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                mode === "parent"
                  ? "bg-white text-[#3B5BFD] shadow-sm dark:bg-slate-900 dark:text-indigo-400"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Parent Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("student");
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                mode === "student"
                  ? "bg-white text-[#3B5BFD] shadow-sm dark:bg-slate-900 dark:text-indigo-400"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
              }`}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              Student Login
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              School Code *
              <input
                required
                autoCapitalize="characters"
                value={schoolCode}
                onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                placeholder="e.g., NEPS01"
                className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm font-semibold uppercase tracking-wide text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:tracking-normal focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
            </label>

            {mode === "parent" ? (
              <>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Registered Mobile Number *
                  <input
                    required
                    type="tel"
                    inputMode="numeric"
                    maxLength={14}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit parent mobile number"
                    className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                  />
                </label>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {parentCredType === "dob"
                        ? "Child's Date of Birth *"
                        : "4-Digit Family PIN *"}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setParentCredType((prev) =>
                          prev === "dob" ? "pin" : "dob"
                        );
                        setCredential("");
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#3B5BFD] hover:underline dark:text-indigo-400"
                    >
                      <KeyRound className="h-3 w-3" />
                      {parentCredType === "dob"
                        ? "Use 4-digit PIN instead"
                        : "Use Child DOB instead"}
                    </button>
                  </div>

                  {parentCredType === "dob" ? (
                    <input
                      required
                      type="date"
                      value={credential}
                      onChange={(e) => setCredential(e.target.value)}
                      className="block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                    />
                  ) : (
                    <input
                      required
                      type="password"
                      inputMode="numeric"
                      pattern="\d{4}"
                      maxLength={4}
                      value={credential}
                      onChange={(e) =>
                        setCredential(e.target.value.replace(/[^\d]/g, "").slice(0, 4))
                      }
                      placeholder="••••"
                      className="block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.6em] text-slate-900 placeholder:tracking-widest focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                    />
                  )}

                  <p className="rounded-xl bg-indigo-50/70 px-3 py-2 text-[11px] leading-relaxed text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300">
                    Use School Code + Registered Phone + Child&apos;s Date of Birth.
                    If you already set a custom 4-digit PIN inside the portal, switch to
                    <strong> 4-digit PIN</strong> above.
                  </p>
                </div>
              </>
            ) : (
              <>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Scholar No or Admission No *
                  <input
                    required
                    value={scholarOrAdmNo}
                    onChange={(e) => setScholarOrAdmNo(e.target.value)}
                    placeholder="e.g., ADM-2026-0012 or 1045"
                    className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Date of Birth *
                  <input
                    required
                    type="date"
                    value={studentDob}
                    onChange={(e) => setStudentDob(e.target.value)}
                    className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                  />
                </label>

                <p className="rounded-xl bg-sky-50/80 px-3 py-2 text-[11px] text-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
                  Student Mode gives read-only access to Attendance, Timetable,
                  Diary, Notices, Report Cards &amp; Hall Tickets.
                </p>
              </>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#3B5BFD] to-[#5B4DF7] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                <>
                  <span>Enter {mode === "parent" ? "Parent" : "Student"} Portal</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>Zero-friction secure session · 14-day signed cookie</span>
          </div>
        </div>

        {/* Footer link to Staff Login */}
        <div className="text-center">
          <Link
            href="/login"
            className="text-xs font-semibold text-slate-500 transition hover:text-[#3B5BFD] dark:text-slate-400 dark:hover:text-indigo-400"
          >
            School Staff / Admin / Teacher Login &rarr;
          </Link>
        </div>
      </div>
    </main>
  );
}
