import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import {
  ArrowRight,
  Award,
  BookOpenText,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  IndianRupee,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { getPublicPlatformSettings } from "@/lib/super-admin/platform-settings";
import {
  DEFAULT_APK_DOWNLOAD_URL,
  DOWNLOAD_PAGE_URL,
  normalizeWhatsAppDigits,
  sanitizeHttpUrl,
} from "@/types/platform";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Download EduZyntra App (Android APK)",
  description:
    "Download the official EduZyntra School ERP Android app for Principals, Admins & Teachers.",
};

const ADMIN_FEATURES = [
  "Live Period Command Grid & absent teacher alerts",
  "Fee Collection Counter, receipts & defaulter reminders",
  "Daily Attendance overview & WhatsApp parent alerts",
  "Smart Substitutes allocator & clash-free timetable",
  "Reports Hub, Cashbook, ID Cards & 41 ERP modules",
];

const TEACHER_FEATURES = [
  "Today's Lectures schedule & amber PROXY badges",
  "1-Tap Student Attendance with absentee WhatsApp alerts",
  "Touch-friendly Exam Marks Entry with auto grades",
  "Daily Logbook (CW/HW) & Lesson Plans tracking",
  "My Students directory (Call/WhatsApp) & class notices",
];

export default async function DownloadPage() {
  const [platform, qrDataUrl] = await Promise.all([
    getPublicPlatformSettings(),
    QRCode.toDataURL(DOWNLOAD_PAGE_URL, {
      width: 240,
      margin: 2,
      color: {
        dark: "#0B1120",
        light: "#FFFFFF",
      },
    }),
  ]);

  const apkUrl =
    sanitizeHttpUrl(platform.apk_download_url) || DEFAULT_APK_DOWNLOAD_URL;
  const apkBadge = `${platform.apk_version} · Android APK`;
  const waDigits = normalizeWhatsAppDigits(platform.support_whatsapp);

  const installSteps = [
    {
      step: "1",
      title: "Tap Download APK",
      desc: `Download the verified ${platform.apk_version} APK file directly to your Android phone.`,
    },
    {
      step: "2",
      title: "Allow Unknown Sources (if prompted)",
      desc: "Open the downloaded file and allow 'Install from this source' in Android Settings.",
    },
    {
      step: "3",
      title: "Login with School Credentials",
      desc: "Sign in using your registered email & password. Principals and Teachers land on their own workspace automatically.",
    },
  ];

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100">
      {/* Ambient Radial Glows */}
      <div className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 left-1/2 h-96 w-[600px] -translate-x-1/2 rounded-full bg-indigo-600/25 blur-[120px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[-120px] top-64 h-80 w-80 rounded-full bg-violet-600/15 blur-[100px]"
        />

        <main className="relative mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-16">
          {/* Top Brand Strip */}
          <div className="mb-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/eduzyntra-icon.png"
                alt={`${platform.brand_name} logo`}
                className="h-9 w-9 rounded-xl shadow-lg ring-1 ring-white/15"
              />
              <div>
                <p className="text-sm font-bold tracking-tight text-white">
                  {platform.brand_name}
                </p>
                <p className="text-[10px] font-medium uppercase tracking-wider text-indigo-300">
                  {platform.company_name}
                </p>
              </div>
            </div>

            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 backdrop-blur transition hover:bg-white/10"
            >
              <span>Web Login</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Hero Section */}
          <section className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#0F172A]/90 via-[#111827]/90 to-[#1E1B4B]/80 p-6 shadow-2xl shadow-black/40 backdrop-blur sm:p-10">
            <div className="grid items-center gap-8 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-8">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-bold text-emerald-300 ring-1 ring-inset ring-emerald-400/30">
                    <Sparkles className="h-3 w-3" />
                    {apkBadge}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/15 px-3 py-1 text-[11px] font-semibold text-indigo-200 ring-1 ring-inset ring-indigo-400/25">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Fullscreen Trusted Web App
                  </span>
                </div>

                <div className="flex items-start gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/brand/eduzyntra-icon.png"
                    alt={`${platform.brand_name} icon`}
                    className="hidden h-16 w-16 shrink-0 rounded-2xl shadow-xl ring-2 ring-indigo-400/30 sm:block"
                  />
                  <div>
                    <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                      {platform.brand_name}
                    </h1>
                    <p className="mt-1.5 text-sm font-medium text-indigo-200 sm:text-base">
                      One App for Principals, Admins &amp; Teachers
                    </p>
                  </div>
                </div>

                <p className="max-w-xl text-sm leading-relaxed text-slate-300">
                  {platform.tagline}. Run your entire school from your pocket —
                  live period command grid, instant fee collection, 1-tap
                  attendance with WhatsApp alerts, marks entry, CW/HW diary, and
                  real-time cloud sync.
                </p>

                <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                  <a
                    href={apkUrl}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-600 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-600/30 transition hover:from-indigo-400 hover:to-violet-500 active:scale-[0.98]"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download Android APK</span>
                  </a>

                  <Link
                    href="/login"
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10"
                  >
                    <ExternalLink className="h-4 w-4 text-indigo-300" />
                    <span>Open Web App</span>
                  </Link>

                  {waDigits && (
                    <a
                      href={`https://wa.me/${waDigits}?text=${encodeURIComponent(
                        `Hello ${platform.company_name}, I need help installing the ${platform.brand_name} Android App.`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#16A34A] px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#15803D]"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                      <span>Install Help</span>
                    </a>
                  )}
                </div>

                <p className="text-[11px] text-slate-400">
                  Android 8.0+ recommended · Signed APK · Always syncs live with
                  your school database.
                </p>
              </div>

              {/* Scannable QR Card */}
              <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-center lg:col-span-4">
                <div className="overflow-hidden rounded-2xl bg-white p-2.5 shadow-xl">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt={`Scan to open ${platform.brand_name} download page`}
                    className="h-40 w-40"
                  />
                </div>
                <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-white">
                  <Smartphone className="h-3.5 w-3.5 text-indigo-400" />
                  Scan to Download
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Point your phone camera at this QR code to open this page directly.
                </p>
              </div>
            </div>
          </section>

          {/* Role Feature Preview */}
          <section className="mt-10 grid gap-5 md:grid-cols-2">
            <div className="rounded-3xl border border-white/10 bg-[#0F172A]/80 p-6 backdrop-blur">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 ring-1 ring-inset ring-indigo-400/25">
                  <CalendarClock className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-white">
                    For Principals &amp; Admins
                  </h2>
                  <p className="text-xs text-slate-400">
                    Full school command center on mobile &amp; desktop
                  </p>
                </div>
              </div>
              <ul className="mt-5 space-y-2.5 text-xs text-slate-300 sm:text-sm">
                {ADMIN_FEATURES.map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex flex-wrap gap-2 text-[10px] font-semibold text-indigo-200">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1">
                  <IndianRupee className="h-3 w-3 text-emerald-400" />
                  Fees &amp; Receipts
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1">
                  <ClipboardCheck className="h-3 w-3 text-sky-400" />
                  Live Attendance
                </span>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-[#0F172A]/80 p-6 backdrop-blur">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 ring-1 ring-inset ring-emerald-400/25">
                  <BookOpenText className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-white">
                    For Teachers
                  </h2>
                  <p className="text-xs text-slate-400">
                    Dedicated fast mobile workspace with 5-tab navigation
                  </p>
                </div>
              </div>
              <ul className="mt-5 space-y-2.5 text-xs text-slate-300 sm:text-sm">
                {TEACHER_FEATURES.map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex flex-wrap gap-2 text-[10px] font-semibold text-emerald-200">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1">
                  <Award className="h-3 w-3 text-amber-400" />
                  Marks Entry
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1">
                  <ClipboardCheck className="h-3 w-3 text-emerald-400" />
                  1-Tap Roll Call
                </span>
              </div>
            </div>
          </section>

          {/* 3-Step Quick Install Guide */}
          <section className="mt-10 rounded-3xl border border-white/10 bg-[#0F172A]/75 p-6 sm:p-8">
            <h2 className="text-lg font-bold text-white">
              Quick Install Guide (3 Simple Steps)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Takes under 60 seconds on any Android smartphone.
            </p>
            <div className="mt-5 grid gap-4 md:grid-cols-3">
              {installSteps.map((item) => (
                <div
                  key={item.step}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                >
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-sm font-black text-white">
                    {item.step}
                  </span>
                  <h3 className="mt-3 text-sm font-bold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Footer */}
          <footer className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-white/10 pt-6 text-center text-xs text-slate-500 sm:flex-row sm:text-left">
            <p>
              &copy; {new Date().getFullYear()} {platform.brand_name} · Powered
              by {platform.company_name}
            </p>
            <div className="flex items-center gap-4">
              <Link href="/login" className="hover:text-indigo-300">
                Sign In
              </Link>
              <a href={apkUrl} className="hover:text-indigo-300">
                Direct APK Link
              </a>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
