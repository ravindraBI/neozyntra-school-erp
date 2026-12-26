import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import type { SchoolAuditLogItem } from "@/types/school";

interface RawAuditLogRow {
  id: string;
  school_id: string | null;
  user_id: string | null;
  action: string;
  entity_type: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

interface ActorProfileRow {
  id: string;
  full_name: string;
  role: string;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const { searchParams } = new URL(request.url);
  const page = Math.max(
    1,
    Number.parseInt(searchParams.get("page") ?? "1", 10) || 1
  );
  const limit = Math.min(
    100,
    Math.max(
      10,
      Number.parseInt(searchParams.get("limit") ?? "50", 10) || 50
    )
  );
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  // Uses session-scoped anon client (RLS enforced), strictly filtered by school_id.
  const {
    data: logs,
    count,
    error: logsError,
  } = await auth.supabase
    .from("audit_logs")
    .select("id, school_id, user_id, action, entity_type, details, created_at", {
      count: "exact",
    })
    .eq("school_id", auth.school.id)
    .order("created_at", { ascending: false })
    .range(from, to)
    .returns<RawAuditLogRow[]>();

  if (logsError) {
    return NextResponse.json(
      { error: `Failed to fetch audit logs: ${logsError.message}` },
      { status: 500 }
    );
  }

  const rows = logs ?? [];
  const actorIds = Array.from(
    new Set(rows.map((r) => r.user_id).filter((v): v is string => Boolean(v)))
  );

  const actorMap = new Map<string, ActorProfileRow>();
  if (actorIds.length > 0) {
    const { data: actors } = await auth.supabase
      .from("user_profiles")
      .select("id, full_name, role")
      .in("id", actorIds)
      .returns<ActorProfileRow[]>();

    for (const actor of actors ?? []) {
      actorMap.set(actor.id, actor);
    }
  }

  const items: SchoolAuditLogItem[] = rows.map((row) => {
    const actor = row.user_id ? actorMap.get(row.user_id) : undefined;
    return {
      ...row,
      details: row.details ?? {},
      actor_name:
        actor?.full_name ?? (row.user_id ? "Platform / External User" : "System"),
      actor_role: actor?.role ?? null,
    };
  });

  return NextResponse.json(
    { logs: items, total: count ?? items.length, page, limit },
    {
      status: 200,
      headers: {
        "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
      },
    }
  );
}
