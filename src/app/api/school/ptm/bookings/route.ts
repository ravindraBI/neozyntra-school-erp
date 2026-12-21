import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidUuid } from "@/lib/super-admin/validation";
import { generatePtmTimeLabels, type PtmBookingItem } from "@/types/sprint4c";

interface SlotRow {
  id: string;
  academic_session_id: string;
  title: string;
  ptm_date: string;
  start_time: string;
  end_time: string;
  slot_duration_mins: number;
  class_id: string | null;
  teacher_id: string | null;
  room_no: string | null;
  status: string;
}

interface BookingRow {
  id: string;
  slot_id: string;
  student_id: string;
  family_id: string | null;
  parent_name: string;
  parent_phone: string;
  time_label: string;
  discussion_notes: string | null;
  status: string;
  created_at: string;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const slotId = (searchParams.get("slotId") ?? "").trim();
  if (!isValidUuid(slotId)) {
    return NextResponse.json(
      { error: "Valid PTM slotId is required." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;

  const [slotRes, bookingsRes] = await Promise.all([
    auth.supabase
      .from("ptm_slots")
      .select(
        "id, academic_session_id, title, ptm_date, start_time, end_time, slot_duration_mins, class_id, teacher_id, room_no, status"
      )
      .eq("id", slotId)
      .eq("school_id", schoolId)
      .maybeSingle()
      .returns<SlotRow | null>(),
    auth.supabase
      .from("ptm_bookings")
      .select(
        "id, slot_id, student_id, family_id, parent_name, parent_phone, time_label, discussion_notes, status, created_at"
      )
      .eq("slot_id", slotId)
      .eq("school_id", schoolId)
      .order("created_at", { ascending: true })
      .returns<BookingRow[]>(),
  ]);

  if (slotRes.error || !slotRes.data) {
    return NextResponse.json(
      { error: slotRes.error?.message ?? "PTM session not found." },
      { status: slotRes.error ? 500 : 404 }
    );
  }

  const slot = slotRes.data;
  const studentIds = Array.from(
    new Set((bookingsRes.data ?? []).map((b) => b.student_id))
  );

  const [studentsRes, enrollRes, classesRes] = await Promise.all([
    studentIds.length > 0
      ? auth.supabase
          .from("students")
          .select("id, full_name, admission_no")
          .eq("school_id", schoolId)
          .in("id", studentIds)
          .returns<{ id: string; full_name: string; admission_no: string }[]>()
      : Promise.resolve({
          data: [] as { id: string; full_name: string; admission_no: string }[],
          error: null,
        }),
    studentIds.length > 0
      ? auth.supabase
          .from("student_enrollments")
          .select("student_id, class_id")
          .eq("school_id", schoolId)
          .eq("academic_session_id", slot.academic_session_id)
          .in("student_id", studentIds)
          .returns<{ student_id: string; class_id: string }[]>()
      : Promise.resolve({
          data: [] as { student_id: string; class_id: string }[],
          error: null,
        }),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string; section: string }[]>(),
  ]);

  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );
  const enrollMap = new Map(
    (enrollRes.data ?? []).map((e) => [e.student_id, e.class_id])
  );
  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));

  const bookings: PtmBookingItem[] = (bookingsRes.data ?? []).map((b) => {
    const st = studentMap.get(b.student_id);
    const cid = enrollMap.get(b.student_id);
    return {
      ...b,
      student_name: st?.full_name ?? "Student",
      admission_no: st?.admission_no ?? "-",
      class_label: cid ? classMap.get(cid) ?? "Class" : "-",
    };
  });

  const timeLabels = generatePtmTimeLabels(
    slot.start_time,
    slot.end_time,
    slot.slot_duration_mins
  );

  return NextResponse.json({ slot, timeLabels, bookings }, { status: 200 });
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin", "teacher", "staff"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const slotId = String(body.slot_id ?? "").trim();
  const studentId = String(body.student_id ?? "").trim();
  const timeLabel = String(body.time_label ?? "").trim().slice(0, 60);

  if (!isValidUuid(slotId) || !isValidUuid(studentId) || !timeLabel) {
    return NextResponse.json(
      { error: "PTM session, student, and time slot are required." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;

  const [slotRes, studentRes, existingRes] = await Promise.all([
    auth.supabase
      .from("ptm_slots")
      .select(
        "id, academic_session_id, start_time, end_time, slot_duration_mins, status"
      )
      .eq("id", slotId)
      .eq("school_id", schoolId)
      .maybeSingle()
      .returns<{
        id: string;
        academic_session_id: string;
        start_time: string;
        end_time: string;
        slot_duration_mins: number;
        status: string;
      } | null>(),
    auth.supabase
      .from("students")
      .select("id, family_id, father_name, phone")
      .eq("id", studentId)
      .eq("school_id", schoolId)
      .maybeSingle()
      .returns<{
        id: string;
        family_id: string | null;
        father_name: string;
        phone: string;
      } | null>(),
    auth.supabase
      .from("ptm_bookings")
      .select("id, student_id, time_label, status")
      .eq("slot_id", slotId)
      .eq("school_id", schoolId)
      .neq("status", "cancelled")
      .returns<
        { id: string; student_id: string; time_label: string; status: string }[]
      >(),
  ]);

  if (!slotRes.data) {
    return NextResponse.json(
      { error: "PTM session not found." },
      { status: 404 }
    );
  }
  if (slotRes.data.status !== "open") {
    return NextResponse.json(
      { error: "This PTM session is closed for new bookings." },
      { status: 400 }
    );
  }
  if (!studentRes.data) {
    return NextResponse.json({ error: "Student not found." }, { status: 404 });
  }

  const validLabels = generatePtmTimeLabels(
    slotRes.data.start_time,
    slotRes.data.end_time,
    slotRes.data.slot_duration_mins
  );
  if (!validLabels.includes(timeLabel)) {
    return NextResponse.json(
      { error: "Selected time slot is invalid for this PTM session." },
      { status: 400 }
    );
  }

  const existing = existingRes.data ?? [];
  if (existing.some((b) => b.student_id === studentId)) {
    return NextResponse.json(
      { error: "This student already has a booking in this PTM session." },
      { status: 409 }
    );
  }
  if (existing.some((b) => b.time_label === timeLabel)) {
    return NextResponse.json(
      { error: "That time slot is already booked. Please choose another." },
      { status: 409 }
    );
  }

  let parentName = studentRes.data.father_name || "Parent";
  let parentPhone = studentRes.data.phone || "";
  if (studentRes.data.family_id) {
    const { data: fam } = await auth.supabase
      .from("families")
      .select("father_name, primary_phone")
      .eq("id", studentRes.data.family_id)
      .eq("school_id", schoolId)
      .maybeSingle();
    if (fam) {
      if (fam.father_name) parentName = fam.father_name;
      if (fam.primary_phone) parentPhone = fam.primary_phone;
    }
  }

  const { data: inserted, error } = await auth.supabase
    .from("ptm_bookings")
    .insert({
      school_id: schoolId,
      academic_session_id: slotRes.data.academic_session_id,
      slot_id: slotId,
      student_id: studentId,
      family_id: studentRes.data.family_id,
      parent_name: parentName,
      parent_phone: parentPhone,
      time_label: timeLabel,
      status: "booked",
      created_by: auth.profile.id,
    })
    .select(
      "id, slot_id, student_id, family_id, parent_name, parent_phone, time_label, discussion_notes, status, created_at"
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to book slot: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ booking: inserted }, { status: 201 });
}
