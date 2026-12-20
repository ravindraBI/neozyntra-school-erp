"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  GraduationCap,
  IndianRupee,
  Settings,
  Sparkles,
  Users,
} from "lucide-react";
import { useSchoolContext } from "./SchoolContextProvider";
import { formatShortDate, getPlanMeta } from "@/components/super-admin/helpers";

interface IstClockState {
  greeting: string;
  dateLabel: string;
  timeLabel: string;
}

function readIstClock(): IstClockState {
  const now = new Date();
  const hourStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  }).format(now);
  const hour = Number(hourStr);
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const dateLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(now);

  const timeLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  })
    .format(now)
    .toUpperCase();

  return { greeting, dateLabel, timeLabel };
}

export function DashboardHome() {
  const { school, settings, sessions, activeSession, profile, subscription } =
    useSchoolContext();
  const [clock, setClock] = useState<IstClockState | null>(null);

  useEffect(() => {
    setClock(readIstClock());
    const id = window.setInterval(() => setClock(readIstClock()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const planMeta = getPlanMeta(school.plan_type);
  const firstName =
    (profile.full_name || profile.email || "Admin").trim().split(/\s+/)[0] ||
    "Admin";

  const logoUploaded = Boolean(school.logo_url);
  const addressAndTimingsDone = Boolean(
    school.address?.trim() &&
      settings?.school_start_time &&
      settings?.school_end_time
  );
  const currentSessionActive = sessions.some((s) => s.is_current);
  const readyForBulkImport = addressAndTimingsDone && currentSessionActive;

  const checklistItems = [
    {
      id: "logo",
      title: "School Logo Uploaded",
      description: logoUploaded
        ? "Your logo is live in the ERP sidebar."
        : "Upload a PNG/JPG/WEBP logo (max 2 MB) to brand your portal.",
      done: logoUploaded,
      href: "/dashboard/settings?tab=branding",
      cta: logoUploaded ? "Change Logo" : "Upload Logo",
    },
    {
      id: "timings",
      title: "Address & Timings Configured",
      description: addressAndTimingsDone
        ? `${settings?.school_start_time.slice(0, 5)} – ${settings?.school_end_time.slice(0, 5)} · Prefixes ${settings?.receipt_prefix ?? "REC"} / ${settings?.tc_prefix ?? "TC"}`
        : "Add your school address, operating hours, and receipt/TC prefixes.",
      done: addressAndTimingsDone,
      href: "/dashboard/settings?tab=branding",
      cta: addressAndTimingsDone ? "Review" : "Configure",
    },
    {
      id: "session",
      title: "Current Academic Session Active",
      description: currentSessionActive
        ? `Current session: ${sessions.find((s) => s.is_current)?.name}`
        : "Create or mark one academic session as current.",
      done: currentSessionActive,
      href: "/dashboard/settings?tab=sessions",
      cta: currentSessionActive ? "Manage" : "Set Session",
    },
    {
      id: "import",
      title: "Ready for Bulk Import",
      description: readyForBulkImport
        ? "Templates for Classes, Teachers & Students are ready to validate."
        : "Complete address/timings & current session, or test templates now.",
      done: readyForBulkImport,
      href: "/dashboard/import",
      cta: "Open Import",
    },
  ];

  const completedCount = checklistItems.filter((item) => item.done).length;
  const progressPercent = Math.round(
    (completedCount / checklistItems.length) * 100
  );

  const kpiCards = [
    {
      label: "Active Students",
      value: "0",
      icon: GraduationCap,
      iconClass: "bg-indigo-50 text-indigo-600 ring-indigo-200",
    },
    {
      label: "Teachers",
      value: "0",
      icon: Users,
      iconClass: "bg-sky-50 text-sky-600 ring-sky-200",
    },
    {
      label: "Today's Attendance",
      value: "0",
      icon: ClipboardCheck,
      iconClass: "bg-emerald-50 text-emerald-600 ring-emerald-200",
    },
    {
      label: "Fee Collection",
      value: "0",
      icon: IndianRupee,
      iconClass: "bg-amber-50 text-amber-600 ring-amber-200",
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Greeting & Live IST Clock */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                <CalendarCheck2 className="h-3.5 w-3.5" />
                <span>
                  Session: {activeSession ? activeSession.name : "Not Set"}
                </span>
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                <span className="tabular-nums">
                  {clock
                    ? `${clock.dateLabel} · ${clock.timeLabel} IST`
                    : "Loading IST time..."}
                </span>
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {clock ? clock.greeting : "Welcome"}, {firstName}
            </h1>
            <p className="text-sm text-slate-500">
              {school.name}{" "}
              <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                {school.school_code}
              </span>
            </p>
          </div>

          {/* Subscription Summary Pill */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Plan
              </p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {planMeta.label}
                {subscription.normalizedStatus === "trial" ? " (Trial)" : ""}
              </p>
            </div>
            <div className="h-7 w-px bg-slate-200" />
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Valid Until
              </p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {formatShortDate(subscription.validUntilDate)}
              </p>
            </div>
            <div className="h-7 w-px bg-slate-200" />
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Max Students
              </p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {school.max_students.toLocaleString("en-IN")}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* KPI Placeholders */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {card.label}
                </span>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ring-1 ring-inset ${card.iconClass}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
                {card.value}
              </p>
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                <Sparkles className="h-3 w-3" />
                <span>Activates in Phase 2</span>
              </p>
            </div>
          );
        })}
      </section>

      {/* School Onboarding Checklist */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              School Onboarding Checklist
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Phase 1 readiness for {school.name}. Complete these steps before
              launching Phase 2 records.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-slate-700">
              {completedCount} of {checklistItems.length} complete
            </span>
            <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>

        <ul className="mt-5 divide-y divide-slate-100">
          {checklistItems.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                {item.done ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
                ) : (
                  <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" />
                )}
                <div>
                  <p
                    className={`text-sm font-semibold ${
                      item.done ? "text-slate-900" : "text-slate-800"
                    }`}
                  >
                    {item.title}
                  </p>
                  <p className="text-xs text-slate-500">{item.description}</p>
                </div>
              </div>

              <Link
                href={item.href}
                className={`inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:self-center ${
                  item.done
                    ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    : "bg-[#0F172A] text-white hover:bg-slate-800"
                }`}
              >
                <span>{item.cta}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-wrap gap-3 border-t border-slate-100 pt-5">
          <Link
            href="/dashboard/settings"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-4 w-4 text-slate-500" />
            <span>Open School Settings</span>
          </Link>
          <Link
            href="/dashboard/import"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Open Bulk Import Wizard</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
