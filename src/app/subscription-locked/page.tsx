import { Building2, Mail, Phone, ShieldAlert } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { AppHeader } from "@/components/layout/AppHeader";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { requireSubscriptionLockedUser } from "@/lib/auth/guards";
import { formatDisplayDate } from "@/lib/auth/routing";
import { toTitleCase } from "@/lib/format/text";
import { getPublicPlatformSettings } from "@/lib/super-admin/platform-settings";
import { normalizeWhatsAppDigits } from "@/types/platform";

export const dynamic = "force-dynamic";

export default async function SubscriptionLockedPage() {
  const [{ profile, subscription }, platform] = await Promise.all([
    requireSubscriptionLockedUser(),
    getPublicPlatformSettings(),
  ]);

  const schoolName = profile.school?.name ?? "Unlinked School Account";
  const schoolCode = profile.school?.school_code ?? null;
  const waDigits = normalizeWhatsAppDigits(platform.support_whatsapp);
  const phoneClean = platform.support_phone.trim();
  const emailClean = platform.support_email.trim();

  const isSuspended = subscription.reason === "suspended";
  const isMissingSchool = subscription.reason === "missing_school";
  const isExpired = subscription.reason === "expired";

  const statusBadgeText = isSuspended
    ? "Suspended"
    : isMissingSchool
      ? "School Not Linked"
      : isExpired
        ? "Expired"
        : "Inactive";

  const headingText = isSuspended
    ? "School subscription suspended"
    : isMissingSchool
      ? "No active school linked"
      : isExpired
        ? "School subscription expired"
        : "School subscription inactive";

  const messageText = isSuspended
    ? "Access to this school workspace has been suspended by the platform administrator. Your data remains safe and will become accessible again once reactivated."
    : isMissingSchool
      ? "Your user account is not currently linked to an active school record. Please reach out to support to restore access."
      : isExpired
        ? `This school's subscription expired${
            subscription.validUntilDate
              ? ` on ${formatDisplayDate(subscription.validUntilDate)}`
              : ""
          }. Please renew your plan to restore full ERP access.`
        : "This school's subscription is not currently active. Please contact support to verify your plan status.";

  const waMessage = `Hello ${platform.company_name} Support, please help us renew/reactivate ${toTitleCase(
    schoolName
  )}${schoolCode ? ` (${schoolCode})` : ""}. Current status: ${statusBadgeText}.`;

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F6FB] dark:bg-[#090D16]">
      <AppHeader badgeLabel="Access Locked" badgeTone="rose" showLogout={false} />

      <main className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <div className="w-full max-w-lg rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-[#111827] sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div
              className={`flex h-14 w-14 items-center justify-center rounded-2xl ring-1 ring-inset ${
                isSuspended
                  ? "bg-rose-50 text-rose-600 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-800"
                  : "bg-amber-50 text-amber-600 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-800"
              }`}
            >
              <ShieldAlert className="h-7 w-7" />
            </div>

            <span
              className={`mt-4 inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-bold uppercase tracking-wide ${
                isSuspended
                  ? "border-rose-200 bg-rose-50 text-rose-700"
                  : "border-amber-200 bg-amber-50 text-amber-700"
              }`}
            >
              {statusBadgeText}
            </span>

            <h1 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              {headingText}
            </h1>

            <div className="mt-3 inline-flex flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900">
              <Building2 className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="font-bold text-slate-900 dark:text-white">
                {toTitleCase(schoolName)}
              </span>
              {schoolCode && (
                <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-xs font-bold text-white dark:bg-indigo-600">
                  {schoolCode}
                </span>
              )}
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {messageText}
            </p>
          </div>

          <div className="mt-6 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="space-y-0.5 text-center">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Contact {platform.company_name} Support
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Reach out to renew or reactivate your subscription
                {schoolCode ? ` (Code: ${schoolCode})` : ""}.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {waDigits && (
                <a
                  href={`https://wa.me/${waDigits}?text=${encodeURIComponent(
                    waMessage
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#15803D]"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  <span>Renew on WhatsApp</span>
                </a>
              )}

              {phoneClean && (
                <a
                  href={`tel:${phoneClean.replace(/\s+/g, "")}`}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
                >
                  <Phone className="h-4 w-4 text-sky-600" />
                  <span>Call {phoneClean}</span>
                </a>
              )}

              {emailClean && (
                <a
                  href={`mailto:${emailClean}?subject=${encodeURIComponent(
                    `Subscription Renewal — ${schoolCode ?? schoolName}`
                  )}`}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
                >
                  <Mail className="h-4 w-4 text-indigo-600" />
                  <span>{emailClean}</span>
                </a>
              )}
            </div>
          </div>

          <div className="mt-6">
            <LogoutButton variant="light" fullWidth />
          </div>
        </div>
      </main>
    </div>
  );
}
