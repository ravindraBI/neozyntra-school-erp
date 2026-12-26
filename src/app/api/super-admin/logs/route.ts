import { NextResponse } from "next/server";
import { requireSuperAdminApi } from "@/lib/auth/require-super-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";
import type {
  PlatformAuditLogItem,
  PlatformLogsResponse,
} from "@/types/platform";

interface RawLogRow {
  id: string;
  school_id: string | null;
  user_id: string | null;
  action: string;
  entity_type: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export async function GET(request: Request) {
  const auth = await requireSuperAdminApi();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = (searchParams.get("schoolId") ?? "").trim();
  const actionFilter = (searchParams.get("action") ?? "").trim();
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  const pageSize = Math.min(
    100,
    Math.max(10, Number(searchParams.get("pageSize") ?? "30") || 30)
  );
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  try {
    const supabaseAdmin = createAdminClient();
    let query = supabaseAdmin
      .from("audit_logs")
      .select("id, school_id, user_id, action, entity_type, details, created_at", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (schoolId === "platform") {
      query = query.is("school_id", null);
    } else if (schoolId && isValidUuid(schoolId)) {
      query = query.eq("school_id", schoolId);
    }

    if (actionFilter && actionFilter !== "all") {
      query = query.eq("action", actionFilter);
    }

    const [logsRes, schoolsRes, actionsRes] = await Promise.all([
      query.returns<RawLogRow[]>(),
      supabaseAdmin
        .from("schools")
        .select("id, name, school_code")
        .returns<{ id: string; name: string; school_code: string }[]>(),
      supabaseAdmin
        .from("audit_logs")
        .select("action")
        .order("created_at", { ascending: false })
        .limit(500)
        .returns<{ action: string }[]>(),
    ]);

    if (logsRes.error) {
      return NextResponse.json(
        { error: `Failed to fetch audit logs: ${logsRes.error.message}` },
        { status: 500 }
      );
    }

    const rows = logsRes.data ?? [];
    const userIds = Array.from(
      new Set(rows.map((r) => r.user_id).filter((id): id is string => Boolean(id)))
    );

    const actorsMap = new Map<string, { name: string; email: string }>();
    if (userIds.length > 0) {
      const { data: profiles } = await supabaseAdmin
        .from("user_profiles")
        .select("id, full_name, email")
        .in("id", userIds)
        .returns<{ id: string; full_name: string; email: string }[]>();
      for (const p of profiles ?? []) {
        actorsMap.set(p.id, { name: p.full_name, email: p.email });
      }
    }

    const schoolsMap = new Map(
      (schoolsRes.data ?? []).map((s) => [s.id, { name: s.name, code: s.school_code }])
    );

    const logs: PlatformAuditLogItem[] = rows.map((row) => {
      const sch = row.school_id ? schoolsMap.get(row.school_id) : undefined;
      const actor = row.user_id ? actorsMap.get(row.user_id) : undefined;
      return {
        id: row.id,
        school_id: row.school_id,
        school_name: sch?.name ?? null,
        school_code: sch?.code ?? null,
        user_id: row.user_id,
        actor_name: actor?.name ?? null,
        actor_email: actor?.email ?? null,
        action: row.action,
        entity_type: row.entity_type,
        details: row.details ?? {},
        created_at: row.created_at,
      };
    });

    const availableActions = Array.from(
      new Set((actionsRes.data ?? []).map((a) => a.action).filter(Boolean))
    ).sort();

    const payload: PlatformLogsResponse = {
      logs,
      total: logsRes.count ?? logs.length,
      page,
      pageSize,
      availableActions,
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load audit logs.",
      },
      { status: 500 }
    );
  }
}
