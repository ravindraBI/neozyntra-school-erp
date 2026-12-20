import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { STANDARD_INDIAN_PERIODS } from "@/lib/timetable/helpers";
import type { SchoolPeriodRecord } from "@/types/timetable";

export async function POST() {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const schoolId = auth.school.id;

  const { data: existing, error: fetchErr } = await auth.supabase
    .from("school_periods")
    .select("wing, period_number, name")
    .eq("school_id", schoolId)
    .returns<{ wing: string; period_number: number; name: string }[]>();

  if (fetchErr) {
    return NextResponse.json(
      { error: `Failed to check existing periods: ${fetchErr.message}` },
      { status: 500 }
    );
  }

  const existingKeys = new Set(
    (existing ?? []).map((p) => `${p.wing.toLowerCase()}||${p.period_number}`)
  );
  const existingNames = new Set(
    (existing ?? []).map((p) => p.name.trim().toLowerCase())
  );

  const toInsert = STANDARD_INDIAN_PERIODS.filter(
    (p) =>
      !existingKeys.has(`${p.wing.toLowerCase()}||${p.period_number}`) &&
      !existingNames.has(p.name.toLowerCase())
  ).map((p) => ({
    school_id: schoolId,
    wing: p.wing,
    period_number: p.period_number,
    name: p.name,
    start_time: p.start_time,
    end_time: p.end_time,
    is_break: p.is_break,
    is_active: true,
  }));

  if (toInsert.length === 0) {
    return NextResponse.json(
      {
        inserted: 0,
        skipped: STANDARD_INDIAN_PERIODS.length,
        message: "Standard bell schedule periods already exist.",
      },
      { status: 200 }
    );
  }

  const { data: inserted, error: insertErr } = await auth.supabase
    .from("school_periods")
    .insert(toInsert)
    .select(
      "id, school_id, wing, period_number, name, start_time, end_time, is_break, is_active, created_at"
    )
    .returns<SchoolPeriodRecord[]>();

  if (insertErr) {
    return NextResponse.json(
      { error: `Failed to seed bell schedule: ${insertErr.message}` },
      { status: insertErr.code === "23505" ? 409 : 500 }
    );
  }

  const insertedCount = inserted?.length ?? 0;
  return NextResponse.json(
    {
      inserted: insertedCount,
      skipped: STANDARD_INDIAN_PERIODS.length - insertedCount,
      periods: inserted ?? [],
    },
    { status: 201 }
  );
}
