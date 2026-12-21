import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";

const SAMPLE_EVENTS_2026_27 = [
  {
    title: "New Session Orientation",
    event_type: "event",
    start_date: "2026-04-02",
    end_date: "2026-04-02",
    description: "Editable sample milestone — adjust per school schedule.",
  },
  {
    title: "Summer Vacation",
    event_type: "vacation",
    start_date: "2026-05-15",
    end_date: "2026-06-25",
    description: "Editable sample vacation window.",
  },
  {
    title: "Independence Day Celebration",
    event_type: "holiday",
    start_date: "2026-08-15",
    end_date: "2026-08-15",
    description: "Flag hoisting ceremony followed by cultural program.",
  },
  {
    title: "Teachers' Day Celebration",
    event_type: "event",
    start_date: "2026-09-05",
    end_date: "2026-09-05",
    description: "Editable sample school celebration.",
  },
  {
    title: "Gandhi Jayanti",
    event_type: "holiday",
    start_date: "2026-10-02",
    end_date: "2026-10-02",
    description: "National holiday.",
  },
  {
    title: "Diwali Break (Editable Lunar Dates)",
    event_type: "vacation",
    start_date: "2026-11-06",
    end_date: "2026-11-11",
    description: "Confirm exact lunar festival dates before publishing.",
  },
  {
    title: "Children's Day & Sports Meet",
    event_type: "event",
    start_date: "2026-11-14",
    end_date: "2026-11-14",
    description: "Editable sample milestone.",
  },
  {
    title: "Christmas Holiday",
    event_type: "holiday",
    start_date: "2026-12-25",
    end_date: "2026-12-25",
    description: "Public holiday.",
  },
  {
    title: "Winter Break",
    event_type: "vacation",
    start_date: "2026-12-28",
    end_date: "2027-01-04",
    description: "Editable sample winter vacation.",
  },
  {
    title: "Annual Day Function",
    event_type: "event",
    start_date: "2027-01-16",
    end_date: "2027-01-16",
    description: "Editable sample annual cultural function.",
  },
  {
    title: "Republic Day Celebration",
    event_type: "holiday",
    start_date: "2027-01-26",
    end_date: "2027-01-26",
    description: "National holiday — flag hoisting ceremony.",
  },
  {
    title: "Final Examination Window (Editable)",
    event_type: "exam",
    start_date: "2027-03-01",
    end_date: "2027-03-18",
    description: "Editable sample window. Actual exams sync automatically from Exams module.",
  },
];

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  let sessionIdParam: string | null = null;
  try {
    const body = (await request.json()) as { academic_session_id?: string };
    if (typeof body?.academic_session_id === "string") {
      sessionIdParam = body.academic_session_id;
    }
  } catch {
    // optional body
  }

  const schoolId = auth.school.id;
  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    sessionIdParam
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  const sessionId = sessionRes.session.id;

  const { data: existing } = await auth.supabase
    .from("school_calendar")
    .select("title")
    .eq("school_id", schoolId)
    .eq("academic_session_id", sessionId)
    .returns<{ title: string }[]>();

  const existingTitles = new Set(
    (existing ?? []).map((e) => e.title.trim().toLowerCase())
  );

  const toInsert = SAMPLE_EVENTS_2026_27.filter(
    (e) => !existingTitles.has(e.title.trim().toLowerCase())
  ).map((e) => ({
    school_id: schoolId,
    academic_session_id: sessionId,
    title: e.title,
    event_type: e.event_type,
    start_date: e.start_date,
    end_date: e.end_date,
    audience: "all",
    description: e.description,
    created_by: auth.profile.id,
  }));

  if (toInsert.length === 0) {
    return NextResponse.json(
      { inserted: 0, skipped: SAMPLE_EVENTS_2026_27.length },
      { status: 200 }
    );
  }

  const { error } = await auth.supabase.from("school_calendar").insert(toInsert);
  if (error) {
    return NextResponse.json(
      { error: `Failed to seed sample events: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      inserted: toInsert.length,
      skipped: SAMPLE_EVENTS_2026_27.length - toInsert.length,
    },
    { status: 201 }
  );
}
