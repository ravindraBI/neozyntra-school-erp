import { CheckCircle2, Mail, ShieldCheck, UserCheck } from "lucide-react";
import { AppHeader } from "@/components/layout/AppHeader";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { formatRoleLabel } from "@/types/auth";

export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  const profile = await requireSuperAdmin();
  const displayName =
    profile.full_name?.trim() || profile.email || "Super Admin";

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader badgeLabel="Super Admin" badgeTone="indigo" />

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{formatRoleLabel(profile.role)}</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Welcome, {displayName}
              </h1>
              <p className="text-sm text-slate-500">
                Platform-level control center for NeoZyntra School ERP.
              </p>
            </div>

            <div className="inline-flex items-center gap-2 self-start rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Authenticated</span>
            </div>
          </div>

          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                <span>Super Admin Name</span>
              </dt>
              <dd className="mt-1.5 text-base font-semibold text-slate-900">
                {displayName}
              </dd>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <dt className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                <Mail className="h-3.5 w-3.5 text-slate-400" />
                <span>Email Address</span>
              </dt>
              <dd className="mt-1.5 break-all text-base font-semibold text-slate-900">
                {profile.email ?? "Unavailable"}
              </dd>
            </div>
          </dl>

          <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3.5 text-sm text-slate-600">
            Placeholder workspace ready. Super Admin school onboarding,
            subscriptions, and user management CRUD will be built in the next
            step.
          </div>
        </div>
      </main>
    </div>
  );
}
