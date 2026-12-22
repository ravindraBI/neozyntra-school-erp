import { AlertCircle } from "lucide-react";
import { SuperAdminWorkspace } from "@/components/super-admin/SuperAdminWorkspace";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPublicPlatformSettings } from "@/lib/super-admin/platform-settings";
import { getSchoolsDirectory } from "@/lib/super-admin/schools-data";

export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  // Always verify Super Admin role via session cookies before touching admin client.
  const profile = await requireSuperAdmin();
  const displayName =
    profile.full_name?.trim() || profile.email || "Super Admin";

  let initialData = null;
  let initialSettings = null;
  let loadError: string | null = null;

  try {
    const supabaseAdmin = createAdminClient();
    const [schoolsData, platformSettings] = await Promise.all([
      getSchoolsDirectory(supabaseAdmin),
      getPublicPlatformSettings(),
    ]);
    initialData = schoolsData;
    initialSettings = platformSettings;
  } catch (err) {
    loadError =
      err instanceof Error
        ? err.message
        : "Unable to load Super Admin Control Room from Supabase.";
  }

  if (loadError || !initialData || !initialSettings) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6FB] p-6 dark:bg-[#090D16]">
        <div
          role="alert"
          className="flex max-w-xl items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800 shadow-sm dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
          <div className="space-y-1">
            <h1 className="text-base font-bold">
              Failed to load Super Admin Control Room
            </h1>
            <p className="text-sm opacity-90">
              {loadError ?? "Unknown database error."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <SuperAdminWorkspace
      initialSchoolsData={initialData}
      initialPlatformSettings={initialSettings}
      superAdminName={displayName}
      superAdminEmail={profile.email ?? ""}
    />
  );
}
