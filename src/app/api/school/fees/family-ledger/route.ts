import { NextResponse } from "next/server";
import {
  requireSchoolUser,
  resolvePrefetchedSession,
} from "@/lib/auth/require-school-user";
import { loadFamilyLedgerData } from "@/lib/fees/family-ledger-server";

const FEE_ROLES = ["school_admin", "accountant"] as const;
const PRIVATE_CACHE_HEADERS = {
  "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
};

export async function GET(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = auth.school.id;

  const sessionRes = resolvePrefetchedSession(
    auth.sessions,
    auth.activeSession,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }

  const rawMinDue = searchParams.get("minDue");
  const minDue = rawMinDue ? Number(rawMinDue) : 0;
  const rawLimit = searchParams.get("limit");
  const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : 0;
  const page = Math.max(
    1,
    Number.parseInt(searchParams.get("page") ?? "1", 10) || 1
  );

  try {
    const data = await loadFamilyLedgerData({
      supabase: auth.supabase,
      schoolId,
      sessionId: sessionRes.session?.id ?? null,
      sessionName: sessionRes.session?.name ?? null,
      search: searchParams.get("search") ?? "",
      classId: searchParams.get("classId") ?? "",
      village: searchParams.get("village") ?? "",
      siblingsOnly: searchParams.get("siblingsOnly") === "true",
      status: searchParams.get("status") ?? "",
      minDue: Number.isFinite(minDue) ? minDue : 0,
    });

    if (parsedLimit > 0) {
      const limit = Math.min(200, Math.max(10, parsedLimit));
      const start = (page - 1) * limit;
      return NextResponse.json(
        {
          ...data,
          families: data.families.slice(start, start + limit),
          total: data.families.length,
          page,
          limit,
        },
        { status: 200, headers: PRIVATE_CACHE_HEADERS }
      );
    }

    return NextResponse.json(data, {
      status: 200,
      headers: PRIVATE_CACHE_HEADERS,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load family fee ledger.",
      },
      { status: 500 }
    );
  }
}
