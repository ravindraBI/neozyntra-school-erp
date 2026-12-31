"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Moon,
  Phone,
  Sparkles,
  Sun,
  User,
} from "lucide-react";
import { useTheme } from "@/components/theme/ThemeProvider";

interface LoginFormProps {
  initialError: string | null;
  isConfigured: boolean;
}

type AuthTab = "signin" | "register";

export function LoginThemeToggle() {
  const { resolvedTheme, toggleLightDark } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleLightDark}
      aria-label="Toggle Light/Dark theme"
      className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200/80 bg-white/90 text-slate-600 shadow-xs backdrop-blur transition hover:bg-white hover:text-slate-900 dark:border-slate-700/80 dark:bg-slate-800/90 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
    >
      {resolvedTheme === "dark" ? (
        <Sun className="h-4 w-4 text-amber-400" />
      ) : (
        <Moon className="h-4 w-4" />
      )}
    </button>
  );
}

export function LoginForm({ initialError, isConfigured }: LoginFormProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AuthTab>("signin");

  // Sign In state
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Register School state
  const [schoolName, setSchoolName] = useState("");
  const [cityState, setCityState] = useState("");
  const [adminName, setAdminName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regMobile, setRegMobile] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function switchTab(tab: AuthTab) {
    setActiveTab(tab);
    setError(null);
    setSuccessMsg(null);
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!identifier.trim() || !password) {
      setError("Please enter your email address or mobile number and password.");
      return;
    }

    setIsPending(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        redirectTo?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error || "Invalid email/mobile number or password.");
        return;
      }
      router.replace(json.redirectTo || "/dashboard");
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (schoolName.trim().length < 3) {
      setError("Please enter your School Name (at least 3 characters).");
      return;
    }
    if (cityState.trim().length < 2) {
      setError("Please enter City / State.");
      return;
    }
    if (adminName.trim().length < 2) {
      setError("Please enter Admin Full Name.");
      return;
    }
    if (regPassword.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    setIsPending(true);
    try {
      const res = await fetch("/api/auth/register-school", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolName: schoolName.trim(),
          cityState: cityState.trim(),
          adminName: adminName.trim(),
          email: regEmail.trim(),
          mobile: regMobile.trim(),
          password: regPassword,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        schoolCode?: string;
        redirectTo?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error || "Registration failed. Please check your details.");
        return;
      }
      setSuccessMsg(
        `School workspace created! Your School Code is ${json.schoolCode}. Redirecting to dashboard...`
      );
      window.setTimeout(() => {
        router.replace(json.redirectTo || "/dashboard");
        router.refresh();
      }, 600);
    } catch {
      setError("Network error during registration. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Mode Switch Tabs */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100/90 p-1 dark:border-slate-700/80 dark:bg-slate-800/80">
        <button
          type="button"
          onClick={() => switchTab("signin")}
          className={`rounded-lg py-2 text-xs font-bold transition ${
            activeTab === "signin"
              ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => switchTab("register")}
          className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-bold transition ${
            activeTab === "register"
              ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Register New School
        </button>
      </div>

      {/* Heading */}
      <div className="space-y-1">
        <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
          {activeTab === "signin"
            ? "Sign in to your workspace"
            : "Start your 14-day free trial"}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
          {activeTab === "signin"
            ? "Use your registered email address or 10-digit mobile number."
            : "Quick setup — add logo, classes & campus details anytime in Settings."}
        </p>
      </div>

      {!isConfigured && !error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Supabase is not configured yet. Add your project keys in{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px] dark:bg-amber-900/60">
              .env.local
            </code>
            .
          </p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="leading-relaxed">{error}</p>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="leading-relaxed">{successMsg}</p>
        </div>
      )}

      {activeTab === "signin" ? (
        <form onSubmit={handleSignIn} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="identifier"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Email Address or Mobile Number
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="identifier"
                name="identifier"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                disabled={isPending}
                placeholder="admin@school.edu.in or 9876543210"
                className="block w-full rounded-xl border border-slate-300 bg-slate-50/70 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-800"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="password"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isPending}
                placeholder="Enter your password"
                className="block w-full rounded-xl border border-slate-300 bg-slate-50/70 py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-800"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={isPending}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-sm font-bold text-white shadow-md shadow-indigo-500/20 transition hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70 dark:focus:ring-offset-slate-900"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      ) : (
        <form onSubmit={handleRegister} className="space-y-3" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="reg-school"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                School Name *
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-school"
                  required
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  disabled={isPending}
                  placeholder="e.g., Sunrise Public School"
                  className="block w-full rounded-xl border border-slate-300 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder-slate-500"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="reg-city"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                City / State *
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-city"
                  required
                  value={cityState}
                  onChange={(e) => setCityState(e.target.value)}
                  disabled={isPending}
                  placeholder="e.g., Indore, MP"
                  className="block w-full rounded-xl border border-slate-300 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder-slate-500"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="reg-admin"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Admin Full Name *
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-admin"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  disabled={isPending}
                  placeholder="Principal / Director"
                  className="block w-full rounded-xl border border-slate-300 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder-slate-500"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="reg-email"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Email Address *
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  disabled={isPending}
                  placeholder="admin@school.com"
                  className="block w-full rounded-xl border border-slate-300 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder-slate-500"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="reg-mobile"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Mobile Number *
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-mobile"
                  type="tel"
                  inputMode="numeric"
                  required
                  value={regMobile}
                  onChange={(e) =>
                    setRegMobile(e.target.value.replace(/[^\d+]/g, "").slice(0, 13))
                  }
                  disabled={isPending}
                  placeholder="10-digit mobile"
                  className="block w-full rounded-xl border border-slate-300 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder-slate-500"
                />
              </div>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="reg-password"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Password * (min 8 characters)
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-password"
                  type={showRegPassword ? "text" : "password"}
                  required
                  minLength={8}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  disabled={isPending}
                  placeholder="Create a strong password"
                  className="block w-full rounded-xl border border-slate-300 bg-slate-50/70 py-2 pl-9 pr-10 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder-slate-500"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPassword((prev) => !prev)}
                  aria-label={showRegPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                >
                  {showRegPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-sm font-bold text-white shadow-md shadow-indigo-500/20 transition hover:opacity-95 disabled:opacity-70"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Creating School Workspace...</span>
              </>
            ) : (
              <>
                <span>Create Free 14-Day Trial</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>

          <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
            Includes up to 100 students · No credit card required · Ready in seconds.
          </p>
        </form>
      )}
    </div>
  );
}
