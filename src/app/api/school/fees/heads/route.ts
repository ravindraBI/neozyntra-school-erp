import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { escapeLike } from "@/lib/school/academics-validation";
import { COMMON_FEE_HEADS } from "@/lib/fees/calc";
import { validateFeeHeadCreate } from "@/lib/fees/validation";
import type { FeeHeadRecord } from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;

export async function GET() {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { data, error } = await auth.supabase
    .from("fee_heads")
    .select("id, school_id, name, code, is_optional, is_active, created_at")
    .eq("school_id", auth.school.id)
    .order("is_optional", { ascending: true })
    .order("name", { ascending: true })
    .returns<FeeHeadRecord[]>();

  if (error) {
    return NextResponse.json(
      { error: `Failed to fetch fee heads: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ heads: data ?? [] }, { status: 200 });
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;

  // Quick 1-click "Seed Common Indian School Heads"
  if (
    rawBody &&
    typeof rawBody === "object" &&
    (rawBody as Record<string, unknown>).action === "seed_defaults"
  ) {
    const { data: existing, error: fetchErr } = await auth.supabase
      .from("fee_heads")
      .select("name, code")
      .eq("school_id", schoolId)
      .returns<{ name: string; code: string | null }[]>();

    if (fetchErr) {
      return NextResponse.json(
        { error: `Failed to check existing fee heads: ${fetchErr.message}` },
        { status: 500 }
      );
    }

    const existingNames = new Set(
      (existing ?? []).map((h) => h.name.trim().toLowerCase())
    );
    const existingCodes = new Set(
      (existing ?? [])
        .map((h) => (h.code ?? "").trim().toUpperCase())
        .filter(Boolean)
    );

    const toInsert = COMMON_FEE_HEADS.filter(
      (head) =>
        !existingNames.has(head.name.toLowerCase()) &&
        !existingCodes.has(head.code.toUpperCase())
    ).map((head) => ({
      school_id: schoolId,
      name: head.name,
      code: head.code,
      is_optional: head.is_optional,
      is_active: true,
    }));

    if (toInsert.length === 0) {
      return NextResponse.json(
        {
          inserted: 0,
          skipped: COMMON_FEE_HEADS.length,
          message: "All common Indian school fee heads already exist.",
        },
        { status: 200 }
      );
    }

    const { data: created, error: seedErr } = await auth.supabase
      .from("fee_heads")
      .insert(toInsert)
      .select("id, school_id, name, code, is_optional, is_active, created_at")
      .returns<FeeHeadRecord[]>();

    if (seedErr) {
      return NextResponse.json(
        { error: `Failed to seed default fee heads: ${seedErr.message}` },
        { status: seedErr.code === "23505" ? 409 : 500 }
      );
    }

    const insertedCount = created?.length ?? 0;
    return NextResponse.json(
      {
        inserted: insertedCount,
        skipped: COMMON_FEE_HEADS.length - insertedCount,
        heads: created ?? [],
      },
      { status: 201 }
    );
  }

  const validation = validateFeeHeadCreate(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }
  const input = validation.data;

  const { data: dupName } = await auth.supabase
    .from("fee_heads")
    .select("id")
    .eq("school_id", schoolId)
    .ilike("name", escapeLike(input.name))
    .maybeSingle();

  if (dupName) {
    return NextResponse.json(
      { error: `Fee head "${input.name}" already exists.` },
      { status: 409 }
    );
  }

  const { data: inserted, error: insertError } = await auth.supabase
    .from("fee_heads")
    .insert({
      school_id: schoolId,
      name: input.name,
      code: input.code,
      is_optional: input.is_optional,
      is_active: input.is_active,
    })
    .select("id, school_id, name, code, is_optional, is_active, created_at")
    .single<FeeHeadRecord>();

  if (insertError || !inserted) {
    return NextResponse.json(
      {
        error: `Failed to create fee head: ${
          insertError?.message ?? "Unknown error"
        }`,
      },
      { status: insertError?.code === "23505" ? 409 : 500 }
    );
  }

  return NextResponse.json({ head: inserted }, { status: 201 });
}
