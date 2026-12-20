import { Building2, Mail, ShieldAlert } from "lucide-react";
import { AppHeader } from "@/components/layout/AppHeader";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { requireSubscriptionLockedUser } from "@/lib/auth/guards";
import { formatDisplayDate } from "@/lib/auth/routing";

export const dynamic = "force-dynamic";

export default async function SubscriptionLockedPage() {
  const { profile, subscription } = await requireSubscriptionLockedUser();

  const schoolName = profile.school?.name ?? "Unlinked School Account";
  const schoolCode = profile.school?.school_code ?? null;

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

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <AppHeader badgeLabel="Access Locked" badgeTone="rose" showLogout={false} />

      <main className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div
              className={`flex h-14 w-14 items-center justify-center rounded-2xl ring-1 ring-inset ${
                isSuspended
                  ? "bg-red-50 text-red-600 ring-red-200"
                  : "bg-amber-50 text-amber-600 ring-amber-200"
              }`}
            >
              <ShieldAlert className="h-7 w-7" />
            </div>

            <span
              className={`mt-4 inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-semibold uppercase tracking-wide ${
                isSuspended
                  ? "border-red-200 bg-red-50 text-red-700"
                  : "border-amber-200 bg-amber-50 text-amber-700"
              }`}
            >
              {statusBadgeText}
            </span>

            <h1 className="mt-3 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {headingText}
            </h1>

            <div className="mt-3 inline-flex flex-wrap items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-700">
              <Building2 className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="font-semibold text-slate-900">{schoolName}</span>
              {schoolCode && (
                <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-xs text-slate-700">
                  {schoolCode}
                </span>
              )}
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              {messageText}
            </p>
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              <div className="space-y-1 text-sm">
                <p className="font-semibold text-slate-900">
                  Contact NeoZyntra Support
                </p>
                <p className="text-slate-600">
                  Please contact your school administrator or NeoZyntra support
                  team to renew or reactivate your subscription
                  {schoolCode ? ` (reference code: ${schoolCode})` : ""}.
                </p>
              </div>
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
