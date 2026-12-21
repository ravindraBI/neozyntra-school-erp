import { AboutErpView } from "@/components/about/AboutErpView";
import { requireActiveSchoolContext } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const ctx = await requireActiveSchoolContext();
  const supabase = await createClient();

  const { count } = await supabase
    .from("students")
    .select("id", { count: "exact", head: true })
    .eq("school_id", ctx.school.id)
    .eq("status", "active");

  return <AboutErpView activeStudentsCount={count ?? 0} />;
}
