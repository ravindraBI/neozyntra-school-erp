"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
} from "lucide-react";
import { useTheme } from "@/components/theme/ThemeProvider";

interface SchoolChoice {
  id: string;
  name: string;
  address: string | null;
}

type FlowStep = "login" | "setup_password" | "pick_school";

export function PortalLoginForm() {
  const router = useRouter();
  const { resolvedTheme, toggleLightDark } = useTheme();

  const [step, setStep] = useState<FlowStep>("login");
  const [previousStep, setPreviousStep] = useState<"login" | "setup_password">("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // First-time password setup state
  const [childFirstName, setChildFirstName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Multi-school picker state
  const [schoolChoices, setSchoolChoices] = useState<SchoolChoice[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>("");
  const [selectedSchoolName, setSelectedSchoolName] = useState<string>("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  async function handleReturningLogin(
    e?: React.FormEvent,
    overrideSchoolId?: string
  ) {
    if (e) e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/portal/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "login",
          identifier: identifier.trim(),
          password,
          ...(overrideSchoolId || selectedSchoolId
            ? { schoolId: overrideSchoolId || selectedSchoolId }
            : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        needsPasswordSetup?: boolean;
        requiresSchoolSelection?: boolean;
        schools?: SchoolChoice[];
        schoolId?: string;
        schoolName?: string;
      };

      if (json.requiresSchoolSelection && json.schools?.length) {
        setPreviousStep("login");
        setSchoolChoices(json.schools);
        setStep("pick_school");
        setInfoMsg(json.error || "Please select your child's school.");
        return;
      }

      if (json.needsPasswordSetup) {
        if (json.schoolId) setSelectedSchoolId(json.schoolId);
        if (json.schoolName) setSelectedSchoolName(json.schoolName);
        setStep("setup_password");
        setInfoMsg(
          "Welcome! Since this is your first login, verify with any child's first name and create your password."
        );
        return;
      }

      if (!res.ok || !json.ok) {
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

  async function handleOpenFirstTimeSetup() {
    setError(null);
    setInfoMsg(null);
    if (!identifier.trim()) {
      setStep("setup_password");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/portal/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "check_first_time",
          identifier: identifier.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        needsPasswordSetup?: boolean;
        requiresSchoolSelection?: boolean;
        schools?: SchoolChoice[];
        schoolId?: string;
        schoolName?: string;
      };

      if (!res.ok) {
        setError(json.error || "Could not verify your account.");
        return;
      }

      if (json.requiresSchoolSelection && json.schools?.length) {
        setPreviousStep("setup_password");
        setSchoolChoices(json.schools);
        setStep("pick_school");
        return;
      }

      if (json.schoolId) setSelectedSchoolId(json.schoolId);
      if (json.schoolName) setSelectedSchoolName(json.schoolName);

      if (json.needsPasswordSetup === false) {
        setInfoMsg(
          "You already have a password set for this account. Please sign in below, or ask the school office to reset it."
        );
        return;
      }

      setStep("setup_password");
      setInfoMsg(
        "Verify with any child's first name and choose your new password."
      );
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSetupPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (newPassword.length < 6) {
      setError("Please choose a password with at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/portal/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "setup_password",
          identifier: identifier.trim(),
          schoolId: selectedSchoolId || undefined,
          childFirstName: childFirstName.trim(),
          password: newPassword,
          confirmPassword,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        requiresSchoolSelection?: boolean;
        schools?: SchoolChoice[];
      };

      if (json.requiresSchoolSelection && json.schools?.length) {
        setPreviousStep("setup_password");
        setSchoolChoices(json.schools);
        setStep("pick_school");
        return;
      }

      if (!res.ok || !json.ok) {
        setError(json.error || "Could not create password. Please check details.");
        return;
      }

      router.replace("/portal");
      router.refresh();
    } catch {
      setError("Network error while creating password.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSelectSchool(school: SchoolChoice) {
    setSelectedSchoolId(school.id);
    setSelectedSchoolName(school.name);
    setError(null);
    setInfoMsg(null);
    if (previousStep === "login" && password) {
      void handleReturningLogin(undefined, school.id);
    } else {
      setStep(previousStep);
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
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/eduzyntra-icon.png"
            alt="EduZyntra"
            className="h-14 w-14 rounded-2xl shadow-lg shadow-indigo-500/30"
          />
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            EduZyntra Parent Portal
          </h1>
          <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            Attendance, Fees, Report Cards, Diary &amp; PTM — simple one-step login.
          </p>
        </div>

        {/* Main Card */}
        <div className="erp-card rounded-3xl p-6 sm:p-7">
          <div className="mb-5 flex items-center justify-between gap-2 rounded-2xl bg-indigo-50/80 px-3.5 py-2.5 text-xs font-bold text-[#3B5BFD] dark:bg-indigo-950/50 dark:text-indigo-300">
            <span className="inline-flex items-center gap-2">
              {step === "setup_password" ? (
                <KeyRound className="h-4 w-4 shrink-0" />
              ) : step === "pick_school" ? (
                <Building2 className="h-4 w-4 shrink-0" />
              ) : (
                <Users className="h-4 w-4 shrink-0" />
              )}
              {step === "setup_password"
                ? "Create Your Parent Password"
                : step === "pick_school"
                ? "Select Your Child's School"
                : "Parent Sign-In"}
            </span>
            {selectedSchoolName && step !== "pick_school" && (
              <span className="truncate rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-slate-900/80 dark:text-indigo-300">
                {selectedSchoolName}
              </span>
            )}
          </div>

          {infoMsg && (
            <div className="mb-4 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs font-medium text-indigo-800 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200">
              {infoMsg}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP: PICK SCHOOL (when same phone/email exists in multiple schools) */}
          {step === "pick_school" && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your contact details are registered at more than one school. Tap your school below:
              </p>
              <div className="space-y-2">
                {schoolChoices.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleSelectSchool(sc)}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-left transition hover:border-indigo-400 hover:bg-indigo-50/60 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:border-indigo-500"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {sc.name}
                      </p>
                      {sc.address && (
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {sc.address}
                        </p>
                      )}
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setStep(previousStep);
                  setError(null);
                  setInfoMsg(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            </div>
          )}

          {/* STEP: RETURNING PARENT LOGIN */}
          {step === "login" && (
            <form onSubmit={(e) => void handleReturningLogin(e)} className="space-y-4">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email or Registered Mobile *
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    required
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      setSelectedSchoolId("");
                      setSelectedSchoolName("");
                    }}
                    placeholder="parent@email.com or 9876543210"
                    className="block w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white"
                  />
                </div>
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Password *
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    required
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="block w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </label>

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
                    <span>Sign In to Parent Portal</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <div className="border-t border-slate-100 pt-3 text-center dark:border-slate-800">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleOpenFirstTimeSetup()}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#3B5BFD] hover:underline dark:text-indigo-400"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  First time? Create Password
                </button>
                <p className="mt-1 text-[10.5px] text-slate-400">
                  Forgot password? Ask your school office to reset it.
                </p>
              </div>
            </form>
          )}

          {/* STEP: FIRST-TIME PASSWORD SETUP */}
          {step === "setup_password" && (
            <form onSubmit={handleSetupPassword} className="space-y-3.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email or Registered Mobile *
                <div className="relative mt-1">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    required
                    type="text"
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      setSelectedSchoolId("");
                      setSelectedSchoolName("");
                    }}
                    placeholder="parent@email.com or 9876543210"
                    className="block w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white"
                  />
                </div>
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Any Child&apos;s First Name (Quick Verification) *
                <div className="relative mt-1">
                  <UserCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    required
                    type="text"
                    value={childFirstName}
                    onChange={(e) => setChildFirstName(e.target.value)}
                    placeholder="e.g., Aarav"
                    className="block w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white"
                  />
                </div>
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Choose New Password (min 6 chars) *
                <div className="relative mt-1">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    required
                    type={showNewPassword ? "text" : "password"}
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Create a password"
                    className="block w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-10 text-sm text-slate-900 focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400"
                  >
                    {showNewPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Confirm Password *
                <div className="relative mt-1">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    required
                    type={showNewPassword ? "text" : "password"}
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="block w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white"
                  />
                </div>
              </label>

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#3B5BFD] to-[#5B4DF7] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:opacity-95 disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Setting Password...
                  </>
                ) : (
                  <>
                    <span>Save Password &amp; Enter Portal</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setStep("login");
                  setError(null);
                  setInfoMsg(null);
                }}
                className="inline-flex w-full items-center justify-center gap-1 pt-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Sign In
              </button>
            </form>
          )}

          <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>No School Code · No DOB · Secure Family Session</span>
          </div>
        </div>

        {/* Footer link to Staff Login */}
        <div className="space-y-1.5 text-center">
          <Link
            href="/login"
            className="text-xs font-semibold text-slate-500 transition hover:text-[#3B5BFD] dark:text-slate-400 dark:hover:text-indigo-400"
          >
            School Staff / Admin / Teacher Login &rarr;
          </Link>
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            EduZyntra · Powered by NeoZyntra Tech Solution
          </p>
        </div>
      </div>
    </main>
  );
}
