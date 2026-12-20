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
      auth.subscription
    );
    return NextResponse.json(context, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load school context.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
