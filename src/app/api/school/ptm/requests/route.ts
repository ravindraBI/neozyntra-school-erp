import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import type { AdminParentPtmBookingItem } from "@/types/portal";

const ALLOWED_ROLES = [
  "school_admin",
  "supervisor",
  "teacher",
  "staff",
] as const;

interface RawRequestRow {
  id: string;
  school_id: string;
  family_id: string;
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

export async function GET(request: Request) {
  const auth = await requireSchoolUser(ALLOWED_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const statusFilter = (searchParams.get("status") ?? "all").trim().toLowerCase();
  const schoolId = auth.school.id;
  const isTeacher = auth.profile.role === "teacher";

  const [sessionRes, bookingsRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
    auth.supabase
      .from("parent_ptm_bookings")
      .select(
        "id, school_id, family_id, student_id, teacher_id, requested_date, time_slot, topic, status, teacher_notes, created_at, updated_at"
      )
      .eq("school_id", schoolId)
      .order("requested_date", { ascending: true })
      .order("created_at", { ascending: false })
      .returns<RawRequestRow[]>(),
  ]);

  if (bookingsRes.error) {
    return NextResponse.json(
      { error: `Failed to load parent PTM requests: ${bookingsRes.error.message}` },
      { status: 500 }
    );
  }

  let rows = bookingsRes.data ?? [];
  const sessionId = sessionRes.session?.id ?? null;

  // Scope teacher strictly to their own assigned requests or their class-teacher classes
  if (isTeacher) {
    const { data: teacherRow } = await auth.supabase
      .from("teachers")
      .select("id")
      .eq("school_id", schoolId)
      .eq("user_profile_id", auth.profile.id)
      .eq("is_active", true)
      .maybeSingle<{ id: string }>();

    if (!teacherRow) {
      return NextResponse.json({ requests: [], pendingCount: 0 }, { status: 200 });
    }

    let ctClassStudentIds = new Set<string>();
    if (sessionId) {
      const { data: ctAssign } = await auth.supabase
        .from("teacher_assignments")
        .select("class_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .eq("teacher_id", teacherRow.id)
        .eq("is_class_teacher", true)
        .returns<{ class_id: string }[]>();

      const ctClassIds = (ctAssign ?? []).map((a) => a.class_id);
      if (ctClassIds.length > 0) {
        const { data: en } = await auth.supabase
          .from("student_enrollments")
          .select("student_id")
          .eq("school_id", schoolId)
          .eq("academic_session_id", sessionId)
          .in("class_id", ctClassIds)
          .returns<{ student_id: string }[]>();
        ctClassStudentIds = new Set((en ?? []).map((e) => e.student_id));
      }
    }

    rows = rows.filter(
      (r) =>
        r.teacher_id === teacherRow.id ||
        (r.teacher_id === null && ctClassStudentIds.has(r.student_id))
    );
  }

  const pendingCount = rows.filter((r) => r.status === "pending").length;

  if (
    statusFilter === "pending" ||
    statusFilter === "confirmed" ||
    statusFilter === "completed" ||
    statusFilter === "cancelled"
  ) {
    rows = rows.filter((r) => r.status === statusFilter);
  }

  if (rows.length === 0) {
    return NextResponse.json({ requests: [], pendingCount }, { status: 200 });
  }

  const studentIds = Array.from(new Set(rows.map((r) => r.student_id)));
  const familyIds = Array.from(new Set(rows.map((r) => r.family_id)));
  const teacherIds = Array.from(
    new Set(rows.map((r) => r.teacher_id).filter((v): v is string => Boolean(v)))
  );

  const [studentsRes, familiesRes, teachersRes, enrollRes, classesRes] =
    await Promise.all([
      auth.supabase
        .from("students")
        .select("id, full_name, admission_no")
        .eq("school_id", schoolId)
        .in("id", studentIds)
        .returns<{ id: string; full_name: string; admission_no: string }[]>(),
      auth.supabase
        .from("families")
        .select("id, father_name, primary_phone")
        .eq("school_id", schoolId)
        .in("id", familyIds)
        .returns<{ id: string; father_name: string; primary_phone: string }[]>(),
      teacherIds.length > 0
        ? auth.supabase
            .from("teachers")
            .select("id, full_name")
            .eq("school_id", schoolId)
            .in("id", teacherIds)
            .returns<{ id: string; full_name: string }[]>()
        : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
      sessionId
        ? auth.supabase
            .from("student_enrollments")
            .select("student_id, class_id")
            .eq("school_id", schoolId)
            .eq("academic_session_id", sessionId)
            .in("student_id", studentIds)
            .returns<{ student_id: string; class_id: string }[]>()
        : Promise.resolve({ data: [] as { student_id: string; class_id: string }[] }),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string; section: string }[]>(),
    ]);

  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
  const familyMap = new Map((familiesRes.data ?? []).map((f) => [f.id, f]));
  const teacherMap = new Map((teachersRes.data ?? []).map((t) => [t.id, t.full_name]));
  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );
  const enrollMap = new Map(
    (enrollRes.data ?? []).map((e) => [e.student_id, e.class_id])
  );

  const requests: AdminParentPtmBookingItem[] = rows.map((r) => {
    const st = studentMap.get(r.student_id);
    const fam = familyMap.get(r.family_id);
    const cid = enrollMap.get(r.student_id);
    return {
      ...r,
      father_name: fam?.father_name ?? "Parent",
      primary_phone: fam?.primary_phone ?? "",
      student_name: st?.full_name ?? "Student",
      admission_no: st?.admission_no ?? "-",
      class_label: cid ? classMap.get(cid) ?? "Class" : "-",
      teacher_name: r.teacher_id ? teacherMap.get(r.teacher_id) ?? null : null,
    };
  });

  return NextResponse.json({ requests, pendingCount }, { status: 200 });
}
