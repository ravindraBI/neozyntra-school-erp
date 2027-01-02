import Link from "next/link";
import {
  Building2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { LoginForm, LoginThemeToggle } from "@/components/auth/LoginForm";
import { getAuthErrorMessage } from "@/lib/auth/routing";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getPublicPlatformSettings } from "@/lib/super-admin/platform-settings";

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<{ error?: string | string[] }>;
}

const HIGHLIGHTS = [
  {
    icon: Building2,
    title: "Multi-Tenant Isolation",
    description: "Strict school-level data separation enforced with PostgreSQL RLS.",
  },
  {
    icon: ShieldCheck,
    title: "Unified School Suite",
    description:
      "Fees, Attendance, GPS Teacher Check-In, Exams, AI Paper Scanner & Parent Portal.",
  },
  {
    icon: Sparkles,
    title: "14-Day Free School Trial",
    description:
      "Self-onboard your school in 30 seconds — zero setup hassle or credit card needed.",
  },
] as const;

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const rawError = Array.isArray(params.error) ? params.error[0] : params.error;
  const initialError = getAuthErrorMessage(rawError);
  const configured = isSupabaseConfigured();
  const platform = await getPublicPlatformSettings();

  return (
    <main className="relative grid min-h-screen bg-slate-50 transition-colors dark:bg-[#0B1120] lg:grid-cols-12">
      {/* Top-right Theme Toggle */}
      <div className="fixed right-4 top-4 z-30">
        <LoginThemeToggle />
      </div>

      {/* Left Brand Panel — Cohesive in BOTH Light & Dark Modes */}
      <section className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#172554] to-[#1E1B4B] px-6 py-8 text-white sm:px-10 lg:col-span-5 lg:px-12 lg:py-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-indigo-500/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-sky-500/15 blur-3xl"
        />

        <div className="relative z-10 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/eduzyntra-icon.png"
            alt={platform.brand_name}
            className="h-11 w-11 shrink-0 rounded-xl shadow-lg shadow-indigo-950/40 ring-1 ring-white/20"
          />
          <div>
            <p className="text-lg font-extrabold tracking-tight text-white">
              {platform.brand_name}
            </p>
            <p className="text-xs text-indigo-200/80">
              School ERP · by {platform.company_name}
            </p>
          </div>
        </div>

        <div className="relative z-10 my-8 space-y-6 lg:my-0">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-indigo-100 ring-1 ring-inset ring-white/15">
              <Sparkles className="h-3 w-3 text-amber-300" />
              Next-Gen Indian School ERP
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Unified school operations, built for speed &amp; trust.
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-slate-300">
              {platform.tagline}. Sign in with Email or Mobile Number, or launch
              a brand-new school workspace in seconds.
            </p>
          </div>

          <ul className="hidden space-y-4 sm:block">
            {HIGHLIGHTS.map(({ icon: Icon, title, description }) => (
              <li key={title} className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-indigo-200 ring-1 ring-inset ring-white/15">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">{title}</p>
                  <p className="text-xs leading-relaxed text-slate-300/90">
                    {description}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          &copy; {new Date().getFullYear()} {platform.brand_name} · Powered by{" "}
          {platform.company_name}
        </p>
      </section>

      {/* Right Auth Panel — Seamlessly Matched Light/Dark Surface */}
      <section className="relative flex items-center justify-center bg-gradient-to-br from-slate-50 via-indigo-50/30 to-slate-100/70 px-4 py-10 dark:from-[#0B1120] dark:via-[#0F172A] dark:to-[#111827] sm:px-6 lg:col-span-7 lg:px-12">
        <div className="w-full max-w-md rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-[#111827] dark:shadow-black/30 sm:p-8">
          <LoginForm initialError={initialError} isConfigured={configured} />

          <div className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-center dark:border-slate-800">
            <Link
              href="/portal/login"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
            >
              Parent Portal Login &rarr;
            </Link>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Staff &amp; teacher accounts are provisioned by your school admin.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
