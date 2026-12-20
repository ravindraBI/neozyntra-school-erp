import {
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Hash,
  UserCog,
} from "lucide-react";
import { AppHeader } from "@/components/layout/AppHeader";
import { requireActiveSchoolUser } from "@/lib/auth/guards";
import { formatDisplayDate } from "@/lib/auth/routing";
import { formatRoleLabel } from "@/types/auth";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { profile, subscription } = await requireActiveSchoolUser();
  const schoolName = profile.school?.name ?? "School";
  const schoolCode = profile.school?.school_code ?? "N/A";
  const roleLabel = formatRoleLabel(profile.role);
  const statusLabel =
    subscription.normalizedStatus === "trial" ? "Trial" : "Active";

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader
        badgeLabel={schoolCode}
        badgeTone={subscription.normalizedStatus === "trial" ? "amber" : "emerald"}
      />

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
                <UserCog className="h-3.5 w-3.5" />
                <span>{roleLabel}</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {schoolName}
              </h1>
              <p className="text-sm text-slate-500">
                Signed in as{" "}
                <span className="font-medium text-slate-700">
                  {profile.full_name?.trim() || profile.email || "School User"}
                </span>
                {profile.full_name && profile.email ? ` (${profile.email})` : ""}
              </p>
            </div>

            <div
              className={`inline-flex items-center gap-2 self-start rounded-full border px-3 py-1 text-xs font-medium ${
                subscription.normalizedStatus === "trial"
                  ? "border-amber-200 bg-amber-50 text-amber-700"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Subscription {statusLabel}</span>
            </div>
          </div>

          <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                <Building2 className="h-3.5 w-3.5 text-slate-400" />
                <span>School Name</span>
              </dt>
              <dd className="mt-1.5 text-base font-semibold text-slate-900">
                {schoolName}
              </dd>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                <Hash className="h-3.5 w-3.5 text-slate-400" />
                <span>School Code</span>
              </dt>
              <dd className="mt-1.5">
                <span className="inline-flex rounded-md bg-slate-900 px-2.5 py-0.5 font-mono text-sm font-semibold text-white">
                  {schoolCode}
                </span>
              </dd>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                <UserCog className="h-3.5 w-3.5 text-slate-400" />
                <span>User Role</span>
              </dt>
              <dd className="mt-1.5 text-base font-semibold text-slate-900">
                {roleLabel}
              </dd>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                <CalendarCheck2 className="h-3.5 w-3.5 text-slate-400" />
                <span>Valid Until</span>
              </dt>
              <dd className="mt-1.5 text-base font-semibold text-slate-900">
                {formatDisplayDate(subscription.validUntilDate)}
              </dd>
            </div>
          </dl>

          <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3.5 text-sm text-slate-600">
            Placeholder dashboard ready. Your role, school context, and active
            subscription have been verified server-side. Full ERP modules will
            be added in subsequent steps.
          </div>
        </div>
      </main>
    </div>
  );
}
