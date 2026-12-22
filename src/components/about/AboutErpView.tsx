"use client";

import Link from "next/link";
import {
  Award,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  Database,
  Globe,
  GraduationCap,
  Headphones,
  IdCard,
  IndianRupee,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wallet,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatShortDate, getPlanMeta } from "@/components/super-admin/helpers";
import { toTitleCase } from "@/lib/format/text";
import {
  normalizeWhatsAppDigits,
  sanitizeHttpUrl,
  type PlatformSettings,
} from "@/types/platform";

interface AboutErpViewProps {
  activeStudentsCount: number;
  platformSettings: PlatformSettings;
}

const MODULES = [
  {
    title: "Academics & Admissions",
    desc: "Smart admissions, sibling/family linking, classes, subjects, faculty & bulk Excel imports.",
    href: "/dashboard/admissions",
    icon: GraduationCap,
    color: "bg-indigo-50 text-indigo-600",
  },
  {
    title: "Smart Fees & Cashbook",
    desc: "Fee heads, structures, concessions, family ledger, A4/thermal receipts, defaulters & daily cashbook.",
    href: "/dashboard/fees",
    icon: IndianRupee,
    color: "bg-emerald-50 text-emerald-600",
  },
  {
    title: "Daily Attendance & WhatsApp",
    desc: "Fast daily roll call, staff attendance, absentee WhatsApp alerts & monthly register.",
    href: "/dashboard/attendance",
    icon: ClipboardCheck,
    color: "bg-sky-50 text-sky-600",
  },
  {
    title: "Live Timetable & Substitutes",
    desc: "Bell schedule, clash-free matrix, smart proxy allocator & live period command grid.",
    href: "/dashboard/timetable",
    icon: CalendarClock,
    color: "bg-violet-50 text-violet-600",
  },
  {
    title: "Exams, Hall Tickets & Results",
    desc: "Date sheets, marks entry, CBSE/MP-Board grading, broadsheet, admit cards & report cards.",
    href: "/dashboard/exams",
    icon: Award,
    color: "bg-amber-50 text-amber-600",
  },
  {
    title: "WYSIWYG ID Card Studio & TC",
    desc: "Live-preview QR ID cards (6/8/10 per A4), TC, Bonafide & Character certificates.",
    href: "/dashboard/id-cards",
    icon: IdCard,
    color: "bg-rose-50 text-rose-600",
  },
  {
    title: "Student Life & Conduct",
    desc: "Discipline tracker with parent alerts, term conduct ratings & co-curricular achievements.",
    href: "/dashboard/student-life",
    icon: ShieldAlert,
    color: "bg-amber-50 text-amber-700",
  },
  {
    title: "Support & Grievance Desk",
    desc: "Complaints box with sequential tracking numbers & internal IT/maintenance helpdesk tickets.",
    href: "/dashboard/support",
    icon: Headphones,
    color: "bg-sky-50 text-sky-700",
  },
  {
    title: "Assets & Inventory Hub",
    desc: "Fixed asset valuation, repair logs, store consumables & low-stock alerts with movement ledger.",
    href: "/dashboard/inventory",
    icon: Boxes,
    color: "bg-emerald-50 text-emerald-700",
  },
  {
    title: "Accounts, Vault & Audit Logs",
    desc: "Unified income/expense cashbook, document vault, Excel reports hub & immutable audit trail.",
    href: "/dashboard/accounts",
    icon: Wallet,
    color: "bg-slate-100 text-slate-700",
  },
];

export function AboutErpView({
  activeStudentsCount,
  platformSettings,
}: AboutErpViewProps) {
  const { school, activeSession, subscription } = useSchoolContext();
  const planMeta = getPlanMeta(school.plan_type);
  const quotaPct =
    school.max_students > 0
      ? Math.min(
          100,
          Math.round((activeStudentsCount / school.max_students) * 100)
        )
      : 0;

  const waDigits = normalizeWhatsAppDigits(platformSettings.support_whatsapp);
  const phoneClean = platformSettings.support_phone.trim();
  const emailClean = platformSettings.support_email.trim();
  const safeWebsite = sanitizeHttpUrl(platformSettings.website_url);
  const addressClean = platformSettings.office_address.trim();

  const initials = platformSettings.brand_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "NZ";

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Hero Card */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B1120] via-[#0F172A] to-[#1E1B4B] p-6 text-white shadow-xl sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-indigo-500/25 blur-3xl"
        />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-xl font-black text-white shadow-lg ring-2 ring-white/20">
              {initials}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                  {platformSettings.brand_name}
                </h1>
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-300 ring-1 ring-inset ring-emerald-400/30">
                  {platformSettings.app_version}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-300">
                {platformSettings.tagline}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-indigo-200">
                  <Cloud className="h-3 w-3" />
                  Mumbai (ap-south-1)
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-emerald-200">
                  <ShieldCheck className="h-3 w-3" />
                  Row-Level Security
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-sky-200">
                  <Lock className="h-3 w-3" />
                  SSL Encrypted
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-amber-200">
                  <Database className="h-3 w-3" />
                  APK {platformSettings.apk_version}
                </span>
              </div>
            </div>
          </div>

          <Link
            href="/download"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-xs font-bold text-slate-900 shadow-lg transition hover:bg-indigo-50"
          >
            <Smartphone className="h-4 w-4 text-indigo-600" />
            <span>Download Android App</span>
          </Link>
        </div>
      </section>

      {/* Active School & License Summary */}
      <section className="erp-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Active School &amp; License Summary
            </h2>
            <p className="text-xs text-slate-500">
              Live subscription details from your tenant record
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {subscription.normalizedStatus.toUpperCase()}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-[11px] font-medium text-slate-500">School Name</p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">
              {toTitleCase(school.name)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">School Code</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-indigo-700">
              {school.school_code}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">
              Active Session
            </p>
            <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">
              {activeSession?.name ?? "Not Set"}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">
              Plan &amp; Validity
            </p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">
              {planMeta.label} ·{" "}
              <span className="tabular-nums text-slate-600">
                {formatShortDate(subscription.validUntilDate)}
              </span>
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-xl bg-slate-50 p-3.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-slate-700">Active Students / Max Quota</span>
            <span className="font-mono tabular-nums text-slate-900">
              {activeStudentsCount} / {school.max_students} ({quotaPct}%)
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                quotaPct >= 95
                  ? "bg-rose-500"
                  : quotaPct >= 80
                    ? "bg-amber-500"
                    : "bg-gradient-to-r from-indigo-500 to-emerald-500"
              }`}
              style={{ width: `${quotaPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Installed Modules Grid */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Installed ERP Modules
          </h2>
          <p className="text-xs text-slate-500">
            Complete suite enabled for your school workspace
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.title}
                href={m.href}
                className="erp-card erp-card-interactive flex items-start gap-3 rounded-2xl p-4"
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${m.color}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">{m.title}</h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                    {m.desc}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Support & Changelog */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="erp-card space-y-4 rounded-2xl p-5 lg:col-span-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {platformSettings.company_name}
            </h2>
            <p className="text-xs text-slate-500">
              Dedicated onboarding, plan upgrades &amp; technical support
            </p>
            {(addressClean || safeWebsite) && (
              <div className="mt-2.5 space-y-1 text-xs text-slate-600">
                {addressClean && (
                  <p className="flex items-start gap-1.5">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span>{addressClean}</span>
                  </p>
                )}
                {safeWebsite && (
                  <a
                    href={safeWebsite}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 font-medium text-indigo-600 hover:underline"
                  >
                    <Globe className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{safeWebsite}</span>
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2.5 text-xs">
            {waDigits && (
              <a
                href={`https://wa.me/${waDigits}?text=${encodeURIComponent(
                  `Hello ${platformSettings.company_name} Support, I need assistance with ${toTitleCase(
                    school.name
                  )} (${school.school_code}).`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 font-semibold text-white shadow-sm hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp Support
              </a>
            )}
            {emailClean && (
              <a
                href={`mailto:${emailClean}?subject=${encodeURIComponent(
                  `ERP Support — ${school.school_code}`
                )}`}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Mail className="h-4 w-4 text-indigo-600" />
                {emailClean}
              </a>
            )}
            {phoneClean && (
              <a
                href={`tel:${phoneClean.replace(/\s+/g, "")}`}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Phone className="h-4 w-4 text-sky-600" />
                Call {phoneClean}
              </a>
            )}
            {!waDigits && !emailClean && !phoneClean && (
              <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-center text-xs text-slate-500">
                Support contact details can be configured by your Super Admin in{" "}
                <strong>About, Support &amp; App</strong> settings.
              </p>
            )}
          </div>
        </section>

        <section className="erp-card space-y-4 rounded-2xl p-5 lg:col-span-7">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">
              What&apos;s New / Changelog
            </h2>
          </div>

          <div className="space-y-4">
            {platformSettings.changelog.map((rel) => (
              <div
                key={`${rel.version}-${rel.date}`}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-md bg-indigo-600 px-2 py-0.5 font-mono text-xs font-bold text-white">
                    {rel.version}
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    {rel.date}
                  </span>
                </div>
                <ul className="mt-2.5 space-y-1.5 text-xs text-slate-700">
                  {rel.items.map((line) => (
                    <li key={line} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
