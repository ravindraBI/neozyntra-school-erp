import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { validatePeriodPayload } from "@/lib/timetable/validation";
import type { SchoolPeriodRecord } from "@/types/timetable";

export async function GET() {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { data, error } = await auth.supabase
    .from("school_periods")
    .select(
      "id, school_id, wing, period_number, name, start_time, end_time, is_break, is_active, created_at"
    )
    .eq("school_id", auth.school.id)
    .order("period_number", { ascending: true })
    .order("start_time", { ascending: true })
    .returns<SchoolPeriodRecord[]>();

  if (error) {
    return NextResponse.json(
      { error: `Failed to fetch bell schedule: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ periods: data ?? [] }, { status: 200 });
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

  const validation = validatePeriodPayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  const { data: existing } = await auth.supabase
    .from("school_periods")
    .select("id")
    .eq("school_id", schoolId)
    .eq("wing", input.wing)
    .eq("period_number", input.period_number)
    .maybeSingle<{ id: string }>();

  if (existing) {
    const { data: updated, error: updateErr } = await auth.supabase
      .from("school_periods")
      .update({
        name: input.name,
        start_time: input.start_time,
        end_time: input.end_time,
        is_break: input.is_break,
        is_active: input.is_active,
      })
      .eq("id", existing.id)
      .eq("school_id", schoolId)
      .select(
        "id, school_id, wing, period_number, name, start_time, end_time, is_break, is_active, created_at"
      )
      .single<SchoolPeriodRecord>();

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: `Failed to update period: ${updateErr?.message ?? "Unknown error"}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ period: updated, action: "updated" }, { status: 200 });
  }

  const { data: inserted, error: insertErr } = await auth.supabase
    .from("school_periods")
    .insert({
      school_id: schoolId,
      wing: input.wing,
      period_number: input.period_number,
      name: input.name,
      start_time: input.start_time,
      end_time: input.end_time,
      is_break: input.is_break,
      is_active: input.is_active,
    })
    .select(
      "id, school_id, wing, period_number, name, start_time, end_time, is_break, is_active, created_at"
    )
    .single<SchoolPeriodRecord>();

  if (insertErr || !inserted) {
    return NextResponse.json(
      { error: `Failed to create period: ${insertErr?.message ?? "Unknown error"}` },
      { status: insertErr?.code === "23505" ? 409 : 500 }
    );
  }

  return NextResponse.json({ period: inserted, action: "created" }, { status: 201 });
}
