import { AlertCircle } from "lucide-react";
import { AppHeader } from "@/components/layout/AppHeader";
import { SuperAdminConsole } from "@/components/super-admin/SuperAdminConsole";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSchoolsDirectory } from "@/lib/super-admin/schools-data";

export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  // Always verify Super Admin role via session cookies before touching admin client.
  const profile = await requireSuperAdmin();
  const displayName =
    profile.full_name?.trim() || profile.email || "Super Admin";

  let initialData = null;
  let loadError: string | null = null;

  try {
    const supabaseAdmin = createAdminClient();
    initialData = await getSchoolsDirectory(supabaseAdmin);
  } catch (err) {
    loadError =
      err instanceof Error
        ? err.message
        : "Unable to load schools directory from Supabase.";
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader
        badgeLabel="Super Admin"
        badgeTone="indigo"
        maxWidthClass="max-w-7xl"
      />

      {loadError || !initialData ? (
        <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800 shadow-xs"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="space-y-1">
              <h1 className="text-base font-semibold text-red-900">
                Failed to load Super Admin Control Room
              </h1>
              <p className="text-sm text-red-700">
                {loadError ?? "Unknown database error."}
              </p>
            </div>
          </div>
        </main>
      ) : (
        <SuperAdminConsole
          initialData={initialData}
          superAdminName={displayName}
        />
      )}
    </div>
  );
}
