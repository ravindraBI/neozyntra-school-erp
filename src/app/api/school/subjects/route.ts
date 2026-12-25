import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import {
  escapeLike,
  validateSubjectCreate,
} from "@/lib/school/academics-validation";
import type { SubjectRecord } from "@/types/academics";

export async function GET() {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { data, error } = await auth.supabase
    .from("subjects")
    .select(
      "id, school_id, name, code, has_practical, is_active, include_in_total, include_in_percentage, include_in_result, created_at"
    )
    .eq("school_id", auth.school.id)
    .order("name", { ascending: true })
    .returns<SubjectRecord[]>();

  if (error) {
    return NextResponse.json(
      { error: `Failed to fetch subjects: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ subjects: data ?? [] }, { status: 200 });
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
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

  const validation = validateSubjectCreate(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  const { data: dupName } = await auth.supabase
    .from("subjects")
    .select("id")
    .eq("school_id", schoolId)
    .ilike("name", escapeLike(input.name))
    .maybeSingle();

  if (dupName) {
    return NextResponse.json(
      { error: `Subject "${input.name}" already exists.` },
      { status: 409 }
    );
  }

  if (input.code) {
    const { data: dupCode } = await auth.supabase
      .from("subjects")
      .select("id")
      .eq("school_id", schoolId)
      .ilike("code", escapeLike(input.code))
      .maybeSingle();

    if (dupCode) {
      return NextResponse.json(
        { error: `Subject code "${input.code}" is already in use.` },
        { status: 409 }
      );
    }
  }

  const { data: inserted, error: insertError } = await auth.supabase
    .from("subjects")
    .insert({
      school_id: schoolId,
      name: input.name,
      code: input.code,
      has_practical: input.has_practical,
      is_active: input.is_active,
      include_in_total: input.include_in_total,
      include_in_percentage: input.include_in_percentage,
      include_in_result: input.include_in_result,
    })
    .select(
      "id, school_id, name, code, has_practical, is_active, include_in_total, include_in_percentage, include_in_result, created_at"
    )
    .single<SubjectRecord>();

  if (insertError || !inserted) {
    return NextResponse.json(
      { error: `Failed to create subject: ${insertError?.message ?? "Unknown error"}` },
      { status: insertError?.code === "23505" ? 409 : 500 }
    );
  }

  return NextResponse.json({ subject: inserted }, { status: 201 });
}
