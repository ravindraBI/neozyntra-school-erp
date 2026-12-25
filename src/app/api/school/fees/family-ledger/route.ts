import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { loadFamilyLedgerData } from "@/lib/fees/family-ledger-server";

const FEE_ROLES = ["school_admin", "accountant"] as const;

export async function GET(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }

  const rawMinDue = searchParams.get("minDue");
  const minDue = rawMinDue ? Number(rawMinDue) : 0;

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
    return NextResponse.json(data, { status: 200 });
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
