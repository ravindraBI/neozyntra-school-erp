import { NextResponse } from "next/server";
import { requirePortalSession } from "@/lib/auth/portal-session";
import { getTodayIstString } from "@/lib/attendance/format";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import type { PortalPtmBookingItem, PortalPtmResponse } from "@/types/portal";

const NO_CACHE = { "Cache-Control": "private, no-store" };

interface RawPtmRow {
  id: string;
  student_id: string;
  teacher_id: string | null;
  requested_date: string;
  time_slot: string;
  topic: string;
  status: string;
  teacher_notes: string | null;
  created_at: string;
  updated_at: string;
}

export async function GET() {
  const auth = await requirePortalSession();
  if (!auth.authorized) return auth.response;

  const { supabaseAdmin, session, school, family, children } = auth.ctx;

  let query = supabaseAdmin
    .from("parent_ptm_bookings")
    .select(
      "id, student_id, teacher_id, requested_date, time_slot, topic, status, teacher_notes, created_at, updated_at"
    )
    .eq("school_id", school.id)
    .eq("family_id", family.id)
    .order("requested_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (session.mode === "student" && session.studentId) {
    query = query.eq("student_id", session.studentId);
  }

  const [bookingsRes, teachersRes] = await Promise.all([
    query.returns<RawPtmRow[]>(),
    supabaseAdmin
      .from("teachers")
      .select("id, full_name")
      .eq("school_id", school.id)
      .returns<{ id: string; full_name: string }[]>(),
  ]);

  if (bookingsRes.error) {
    return NextResponse.json(
      { error: "Unable to load PTM bookings right now." },
      { status: 500 }
    );
  }

  const childMap = new Map(children.map((c) => [c.id, c]));
  const teacherMap = new Map((teachersRes.data ?? []).map((t) => [t.id, t.full_name]));

  const bookings: PortalPtmBookingItem[] = (bookingsRes.data ?? []).map((b) => {
    const c = childMap.get(b.student_id);
    return {
      id: b.id,
      student_id: b.student_id,
      student_name: c?.full_name ?? "Student",
      class_label: c?.class_label ?? "-",
      teacher_id: b.teacher_id,
      teacher_name: b.teacher_id ? teacherMap.get(b.teacher_id) ?? null : null,
      requested_date: b.requested_date,
      time_slot: b.time_slot,
      topic: b.topic,
      status: b.status,
      teacher_notes: b.teacher_notes,
      created_at: b.created_at,
      updated_at: b.updated_at,
    };
  });

  const payload: PortalPtmResponse = {
    mode: session.mode,
    bookings,
    children: children.map((c) => ({
      id: c.id,
      full_name: c.full_name,
      class_label: c.class_label,
      class_teacher_name: c.class_teacher_name,
    })),
  };

  return NextResponse.json(payload, { status: 200, headers: NO_CACHE });
}

export async function POST(request: Request) {
  const auth = await requirePortalSession({ parentOnly: true });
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

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const studentId = String(body.student_id ?? "").trim();
  const requestedDate = String(body.requested_date ?? "").trim();
  const timeSlot = String(body.time_slot ?? "").trim().slice(0, 60);
  const topic = String(body.topic ?? "").trim().slice(0, 500);

  if (!isValidUuid(studentId)) {
    return NextResponse.json(
      { error: "Please select a student." },
      { status: 400 }
    );
  }

  const { supabaseAdmin, school, family, activeSession, children } = auth.ctx;
  const child = children.find((c) => c.id === studentId);
  if (!child) {
    return NextResponse.json(
      { error: "Forbidden: Selected student does not belong to your family." },
      { status: 403 }
    );
  }

  if (!isValidIsoDate(requestedDate)) {
    return NextResponse.json(
      { error: "Please choose a valid meeting date." },
      { status: 400 }
    );
  }
  const todayIst = getTodayIstString();
  if (requestedDate < todayIst) {
    return NextResponse.json(
      { error: "Requested PTM date cannot be in the past." },
      { status: 400 }
    );
  }
  if (!timeSlot) {
    return NextResponse.json(
      { error: "Please choose a preferred time slot." },
      { status: 400 }
    );
  }
  if (topic.length < 3) {
    return NextResponse.json(
      { error: "Please enter a brief topic for discussion (min 3 characters)." },
      { status: 400 }
    );
  }

  // Auto-assign the child's class teacher (if assigned in the active session)
  let teacherId: string | null = null;
  if (activeSession && child.class_id) {
    const { data: ctAssign } = await supabaseAdmin
      .from("teacher_assignments")
      .select("teacher_id")
      .eq("school_id", school.id)
      .eq("academic_session_id", activeSession.id)
      .eq("class_id", child.class_id)
      .eq("is_class_teacher", true)
      .limit(1)
      .maybeSingle<{ teacher_id: string }>();
    teacherId = ctAssign?.teacher_id ?? null;
  }

  const { data: inserted, error } = await supabaseAdmin
    .from("parent_ptm_bookings")
    .insert({
      school_id: school.id,
      family_id: family.id,
      student_id: child.id,
      teacher_id: teacherId,
      requested_date: requestedDate,
      time_slot: timeSlot,
      topic,
      status: "pending",
    })
    .select(
      "id, student_id, teacher_id, requested_date, time_slot, topic, status, teacher_notes, created_at, updated_at"
    )
    .single<RawPtmRow>();

  if (error || !inserted) {
    return NextResponse.json(
      { error: `Failed to submit PTM booking: ${error?.message ?? "Unknown error"}` },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      booking: {
        ...inserted,
        student_name: child.full_name,
        class_label: child.class_label,
        teacher_name: child.class_teacher_name,
      },
    },
    { status: 201 }
  );
}
