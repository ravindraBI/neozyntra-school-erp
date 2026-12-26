import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate } from "@/lib/super-admin/validation";
import {
  CALENDAR_EVENT_TYPES,
  type CalendarEventItem,
  type CalendarEventType,
} from "@/types/sprint4c";

interface CalendarRow {
  id: string;
  title: string;
  event_type: string;
  start_date: string;
  end_date: string;
  audience: string;
  description: string | null;
}

interface ExamRow {
  id: string;
  name: string;
  exam_type: string;
  start_date: string | null;
  end_date: string | null;
  status: string;
}

const MONTH_RE = /^\d{4}-\d{2}$/;

function getMonthBounds(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${month}-01`,
    end: `${month}-${String(lastDay).padStart(2, "0")}`,
  };
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const monthParam = (searchParams.get("month") ?? "").trim();
  const typeParam = (searchParams.get("type") ?? "all").trim().toLowerCase();
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  const sessionId = sessionRes.session?.id ?? null;

  let calQuery = auth.supabase
    .from("school_calendar")
    .select("id, title, event_type, start_date, end_date, audience, description")
    .eq("school_id", schoolId)
    .order("start_date", { ascending: true });

  let examQuery = auth.supabase
    .from("exams")
    .select("id, name, exam_type, start_date, end_date, status")
    .eq("school_id", schoolId)
    .order("start_date", { ascending: true });

  if (sessionId) {
    calQuery = calQuery.eq("academic_session_id", sessionId);
    examQuery = examQuery.eq("academic_session_id", sessionId);
  }

  if (MONTH_RE.test(monthParam)) {
    const { start, end } = getMonthBounds(monthParam);
    calQuery = calQuery.lte("start_date", end).gte("end_date", start);
    examQuery = examQuery
      .not("start_date", "is", null)
      .lte("start_date", end);
  }

  const [calRes, examsRes] = await Promise.all([
    calQuery.returns<CalendarRow[]>(),
    examQuery.returns<ExamRow[]>(),
  ]);

  if (calRes.error) {
    return NextResponse.json(
      { error: `Failed to load calendar: ${calRes.error.message}` },
      { status: 500 }
    );
  }

  const events: CalendarEventItem[] = (calRes.data ?? []).map((c) => ({
    ...c,
    source: "calendar",
    editable: true,
  }));

  const monthBounds = MONTH_RE.test(monthParam)
    ? getMonthBounds(monthParam)
    : null;

  for (const ex of examsRes.data ?? []) {
    if (!ex.start_date) continue;
    const endDate = ex.end_date || ex.start_date;
    if (monthBounds && endDate < monthBounds.start) continue;
    events.push({
      id: `exam-${ex.id}`,
      source: "exam",
      title: ex.name,
      event_type: "exam",
      start_date: ex.start_date,
      end_date: endDate,
      audience: "all",
      description: `Auto-synced from Exams module (${ex.exam_type} · ${ex.status})`,
      editable: false,
    });
  }

  let filtered = events;
  if (CALENDAR_EVENT_TYPES.includes(typeParam as CalendarEventType)) {
    filtered = filtered.filter((e) => e.event_type === typeParam);
  }

  filtered.sort((a, b) => a.start_date.localeCompare(b.start_date));

  return NextResponse.json({ events: filtered }, { status: 200 });
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin", "supervisor"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const title = String(body.title ?? "").trim().slice(0, 140);
  const eventType = String(body.event_type ?? "event").trim().toLowerCase();
  const startDate = String(body.start_date ?? "").trim();
  const endDate = String(body.end_date ?? startDate).trim() || startDate;
  const audience = String(body.audience ?? "all").trim().toLowerCase() || "all";
  const description = String(body.description ?? "").trim().slice(0, 600) || null;

  if (title.length < 2) {
    return NextResponse.json(
      { error: "Event title is required (min 2 chars)." },
      { status: 400 }
    );
  }
  if (!CALENDAR_EVENT_TYPES.includes(eventType as CalendarEventType)) {
    return NextResponse.json({ error: "Invalid event type." }, { status: 400 });
  }
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
    return NextResponse.json(
      { error: "Valid start and end dates are required." },
      { status: 400 }
    );
  }
  if (endDate < startDate) {
    return NextResponse.json(
      { error: "End date cannot be earlier than start date." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    typeof body.academic_session_id === "string" ? body.academic_session_id : null
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }

  const { data: inserted, error } = await auth.supabase
    .from("school_calendar")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionRes.session.id,
      title,
      event_type: eventType,
      start_date: startDate,
      end_date: endDate,
      audience,
      description,
      created_by: auth.profile.id,
    })
    .select("id, title, event_type, start_date, end_date, audience, description")
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to create event: ${error.message}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "CALENDAR_EVENT_CREATED",
    entity_type: "school_calendar",
    details: { event_id: inserted.id, title, eventType, startDate, endDate },
  });

  return NextResponse.json(
    { event: { ...inserted, source: "calendar", editable: true } },
    { status: 201 }
  );
}
