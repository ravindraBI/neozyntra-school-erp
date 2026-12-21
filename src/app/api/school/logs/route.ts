import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidIsoDate } from "@/lib/super-admin/validation";

export async function GET(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const action = (searchParams.get("action") ?? "all").trim();
  const dateFrom = (searchParams.get("from") ?? "").trim();
  const dateTo = (searchParams.get("to") ?? "").trim();
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  const pageSize = 50;

  let query = auth.supabase
    .from("audit_logs")
    .select("id, user_id, action, entity_type, details, created_at")
    .eq("school_id", auth.school.id)
    .order("created_at", { ascending: false })
    .limit(300);

  if (action !== "all" && action) {
    query = query.eq("action", action);
  }
  if (dateFrom && isValidIsoDate(dateFrom)) {
    query = query.gte("created_at", `${dateFrom}T00:00:00+05:30`);
  }
  if (dateTo && isValidIsoDate(dateTo)) {
    query = query.lte("created_at", `${dateTo}T23:59:59+05:30`);
  }

  const [logsRes, profilesRes] = await Promise.all([
    query.returns<
      {
        id: string;
        user_id: string | null;
        action: string;
        entity_type: string | null;
        details: Record<string, unknown> | null;
        created_at: string;
      }[]
    >(),
    auth.supabase
      .from("user_profiles")
      .select("id, full_name, role")
      .eq("school_id", auth.school.id)
      .returns<{ id: string; full_name: string; role: string }[]>(),
  ]);

  if (logsRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch audit logs: ${logsRes.error.message}` },
      { status: 500 }
    );
  }

  const profileMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.id, p])
  );

  const actionSet = new Set<string>();
  const enriched = (logsRes.data ?? [])
    .map((l) => {
      actionSet.add(l.action);
      const actor = l.user_id ? profileMap.get(l.user_id) : undefined;
      return {
        ...l,
        details: l.details ?? {},
        actor_name: actor?.full_name ?? "System / Super Admin",
        actor_role: actor?.role ?? null,
      };
    })
    .filter((l) => {
      if (!search) return true;
      const hay = `${l.action} ${l.entity_type ?? ""} ${l.actor_name} ${JSON.stringify(l.details)}`.toLowerCase();
      return hay.includes(search);
    });

  const start = (page - 1) * pageSize;
  const paged = enriched.slice(start, start + pageSize);

  return NextResponse.json(
    {
      logs: paged,
      total: enriched.length,
      page,
      pageSize,
      actions: Array.from(actionSet).sort(),
    },
    { status: 200 }
  );
}
