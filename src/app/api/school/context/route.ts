import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { loadSchoolContextData } from "@/lib/school/context";

export async function GET() {
  const auth = await requireSchoolUser();
  if (!auth.authorized) {
    return auth.response;
  }

  try {
    const context = await loadSchoolContextData(
      auth.supabase,
      auth.school,
      auth.profile,
      auth.subscription,
      auth.sessions
    );
    return NextResponse.json(context, {
      status: 200,
      headers: {
        "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load school context.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
