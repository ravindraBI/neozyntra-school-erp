import Link from "next/link";
import {
  Building2,
  GraduationCap,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { LoginForm } from "@/components/auth/LoginForm";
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
    title: "Multi-Tenant Architecture",
    description: "Strict school-level isolation powered by Row Level Security.",
  },
  {
    icon: ShieldCheck,
    title: "Role-Based Access Control",
    description:
      "Dedicated routing for Super Admins, School Admins, Teachers, Accountants, and Staff.",
  },
  {
    icon: Sparkles,
    title: "Live Subscription Guard",
    description:
      "Automatic server-side verification of school plan status and validity.",
  },
] as const;

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const rawError = Array.isArray(params.error) ? params.error[0] : params.error;
  const initialError = getAuthErrorMessage(rawError);
  const configured = isSupabaseConfigured();
  const platform = await getPublicPlatformSettings();

  return (
    <main className="grid min-h-screen bg-slate-50 lg:grid-cols-12">
      {/* Left Brand Panel */}
      <section className="relative flex flex-col justify-between overflow-hidden bg-[#0F172A] px-6 py-10 text-white sm:px-10 lg:col-span-5 lg:px-12 lg:py-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-indigo-500/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-sky-500/10 blur-3xl"
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 ring-1 ring-inset ring-indigo-400/30">
            <GraduationCap className="h-6 w-6" />
          </div>
          <div>
            <p className="text-base font-semibold tracking-tight text-white">
              {platform.brand_name}
            </p>
            <p className="text-xs text-slate-400">{platform.company_name}</p>
          </div>
        </div>

        <div className="relative z-10 my-10 space-y-6 lg:my-0">
          <div className="space-y-3">
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Unified school operations, built for reliability.
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-slate-300">
              {platform.tagline}. Sign in with your school or platform
              credentials to access your dedicated workspace.
            </p>
          </div>

          <ul className="hidden space-y-4 sm:block">
            {HIGHLIGHTS.map(({ icon: Icon, title, description }) => (
              <li key={title} className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800/90 text-indigo-300 ring-1 ring-inset ring-slate-700">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-100">{title}</p>
                  <p className="text-xs leading-relaxed text-slate-400">
                    {description}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-slate-500">
          &copy; {new Date().getFullYear()} {platform.brand_name} ·{" "}
          {platform.company_name}
        </p>
      </section>

      {/* Right Sign-In Panel */}
      <section className="flex items-center justify-center px-4 py-12 sm:px-6 lg:col-span-7 lg:px-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-7 space-y-1.5">
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Sign in to your account
            </h2>
            <p className="text-sm text-slate-500">
              Enter your registered email and password to continue.
            </p>
          </div>

          <LoginForm initialError={initialError} isConfigured={configured} />

          <div className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-center">
            <Link
              href="/portal/login"
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-4 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              Parent / Student Portal &rarr;
            </Link>
            <p className="text-xs text-slate-500">
              Accounts are provisioned by your school administrator or NeoZyntra
              Super Admin.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
