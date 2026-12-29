import { NextResponse } from "next/server";
import {
  requireSchoolUser,
  resolvePrefetchedSession,
} from "@/lib/auth/require-school-user";
import {
  fetchIdCardPeopleBatch,
  parseIdCardBatchBody,
} from "@/lib/id-cards/batch";

/**
 * Authenticated, school-scoped, RLS-enforced POST endpoint for batched ID card
 * loading (max 100 records per call). Never uses SUPABASE_SERVICE_ROLE_KEY.
 */
export async function POST(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = parseIdCardBatchBody(rawBody);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const sessionRes = resolvePrefetchedSession(
    auth.sessions,
    auth.activeSession,
    parsed.value.sessionId
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }

  const result = await fetchIdCardPeopleBatch({
    supabase: auth.supabase,
    schoolId: auth.school.id,
    activeSessionId: sessionRes.session?.id ?? null,
    params: parsed.value,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status }
    );
  }

  return NextResponse.json(result.data, { status: 200 });
}
