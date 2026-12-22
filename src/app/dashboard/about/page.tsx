import { AboutErpView } from "@/components/about/AboutErpView";
import { requireActiveSchoolContext } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { getPublicPlatformSettings } from "@/lib/super-admin/platform-settings";

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const ctx = await requireActiveSchoolContext();
  const supabase = await createClient();

  const [countRes, platformSettings] = await Promise.all([
    supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("school_id", ctx.school.id)
      .eq("status", "active"),
    getPublicPlatformSettings(),
  ]);

  return (
    <AboutErpView
      activeStudentsCount={countRes.count ?? 0}
      platformSettings={platformSettings}
    />
  );
}
