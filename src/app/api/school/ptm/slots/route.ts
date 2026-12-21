import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  generatePtmTimeLabels,
  parseTimeToMinutes,
  type PtmSlotItem,
} from "@/types/sprint4c";

interface SlotRow {
  id: string;
  title: string;
  ptm_date: string;
  start_time: string;
  end_time: string;
  slot_duration_mins: number;
  class_id: string | null;
  teacher_id: string | null;
  room_no: string | null;
  status: string;
  created_at: string;
}

interface BookingCountRow {
  slot_id: string;
  status: string;
}

const TIME_RE = /^\d{2}:\d{2}(:\d{2})?$/;

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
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
  const sessionId = sessionRes.session?.id ?? null;

  let slotsQuery = auth.supabase
    .from("ptm_slots")
    .select(
      "id, title, ptm_date, start_time, end_time, slot_duration_mins, class_id, teacher_id, room_no, status, created_at"
    )
    .eq("school_id", schoolId)
    .order("ptm_date", { ascending: false })
    .order("start_time", { ascending: true });

  let bookingsQuery = auth.supabase
    .from("ptm_bookings")
    .select("slot_id, status")
    .eq("school_id", schoolId);

  if (sessionId) {
    slotsQuery = slotsQuery.eq("academic_session_id", sessionId);
    bookingsQuery = bookingsQuery.eq("academic_session_id", sessionId);
  }

  const [slotsRes, bookingsRes, classesRes, teachersRes] = await Promise.all([
    slotsQuery.returns<SlotRow[]>(),
    bookingsQuery.returns<BookingCountRow[]>(),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
    auth.supabase
      .from("teachers")
      .select("id, full_name")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("full_name", { ascending: true })
      .returns<{ id: string; full_name: string }[]>(),
  ]);

  if (slotsRes.error) {
    return NextResponse.json(
      { error: `Failed to load PTM sessions: ${slotsRes.error.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );
  const teacherMap = new Map(
    (teachersRes.data ?? []).map((t) => [t.id, t.full_name])
  );

  const countsMap = new Map<
    string,
    { booked: number; attended: number; noShow: number }
  >();
  for (const b of bookingsRes.data ?? []) {
    if (b.status === "cancelled") continue;
    const cur = countsMap.get(b.slot_id) ?? {
      booked: 0,
      attended: 0,
      noShow: 0,
    };
    cur.booked += 1;
    if (b.status === "attended") cur.attended += 1;
    if (b.status === "no_show") cur.noShow += 1;
    countsMap.set(b.slot_id, cur);
  }

  const slots: PtmSlotItem[] = (slotsRes.data ?? []).map((s) => {
    const cnt = countsMap.get(s.id) ?? { booked: 0, attended: 0, noShow: 0 };
    return {
      ...s,
      class_label: s.class_id ? classMap.get(s.class_id) ?? "Class" : null,
      teacher_name: s.teacher_id
        ? teacherMap.get(s.teacher_id) ?? "Teacher"
        : null,
      total_capacity: generatePtmTimeLabels(
        s.start_time,
        s.end_time,
        s.slot_duration_mins
      ).length,
      booked_count: cnt.booked,
      attended_count: cnt.attended,
      no_show_count: cnt.noShow,
    };
  });

  return NextResponse.json(
    {
      slots,
      classes: classesRes.data ?? [],
      teachers: teachersRes.data ?? [],
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const title = String(body.title ?? "").trim().slice(0, 140);
  const ptmDate = String(body.ptm_date ?? "").trim();
  const startTime = String(body.start_time ?? "").trim();
  const endTime = String(body.end_time ?? "").trim();
  const durationMins = Math.floor(Number(body.slot_duration_mins) || 10);
  const rawClassId = String(body.class_id ?? "").trim();
  const rawTeacherId = String(body.teacher_id ?? "").trim();
  const roomNo = String(body.room_no ?? "").trim().slice(0, 40) || null;

  if (title.length < 3) {
    return NextResponse.json(
      { error: "PTM title is required (min 3 characters)." },
      { status: 400 }
    );
  }
  if (!isValidIsoDate(ptmDate)) {
    return NextResponse.json(
      { error: "Valid PTM date is required." },
      { status: 400 }
    );
  }
  if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime)) {
    return NextResponse.json(
      { error: "Valid start and end times (HH:MM) are required." },
      { status: 400 }
    );
  }
  if (durationMins < 5 || durationMins > 60) {
    return NextResponse.json(
      { error: "Slot duration must be between 5 and 60 minutes." },
      { status: 400 }
    );
  }
  if (parseTimeToMinutes(endTime) <= parseTimeToMinutes(startTime)) {
    return NextResponse.json(
      { error: "End time must be after start time." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    typeof body.academic_session_id === "string"
      ? body.academic_session_id
      : null
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }

  const classId = rawClassId && isValidUuid(rawClassId) ? rawClassId : null;
  const teacherId =
    rawTeacherId && isValidUuid(rawTeacherId) ? rawTeacherId : null;

  if (classId) {
    const { data: cls } = await auth.supabase
      .from("classes")
      .select("id")
      .eq("id", classId)
      .eq("school_id", schoolId)
      .maybeSingle();
    if (!cls) {
      return NextResponse.json({ error: "Class not found." }, { status: 404 });
    }
  }
  if (teacherId) {
    const { data: tch } = await auth.supabase
      .from("teachers")
      .select("id")
      .eq("id", teacherId)
      .eq("school_id", schoolId)
      .maybeSingle();
    if (!tch) {
      return NextResponse.json({ error: "Teacher not found." }, { status: 404 });
    }
  }

  const { data: inserted, error } = await auth.supabase
    .from("ptm_slots")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionRes.session.id,
      title,
      ptm_date: ptmDate,
      start_time: startTime.length === 5 ? `${startTime}:00` : startTime,
      end_time: endTime.length === 5 ? `${endTime}:00` : endTime,
      slot_duration_mins: durationMins,
      class_id: classId,
      teacher_id: teacherId,
      room_no: roomNo,
      status: "open",
      created_by: auth.profile.id,
    })
    .select(
      "id, title, ptm_date, start_time, end_time, slot_duration_mins, class_id, teacher_id, room_no, status, created_at"
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to create PTM session: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ slot: inserted }, { status: 201 });
}
