import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  DISCIPLINE_CATEGORIES,
  DISCIPLINE_SEVERITIES,
  DISCIPLINE_STATUSES,
  type DisciplineRecordItem,
} from "@/types/sprint4d";

interface DisciplineRow {
  id: string;
  student_id: string;
  class_id: string | null;
  incident_date: string;
  category: string;
  severity: string;
  title: string;
  description: string | null;
  action_taken: string | null;
  parent_notified: boolean;
  status: string;
  created_at: string;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const classId = (searchParams.get("classId") ?? "").trim();
  const severity = (searchParams.get("severity") ?? "all").trim().toLowerCase();
  const status = (searchParams.get("status") ?? "all").trim().toLowerCase();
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

  let query = auth.supabase
    .from("discipline_records")
    .select(
      "id, student_id, class_id, incident_date, category, severity, title, description, action_taken, parent_notified, status, created_at"
    )
    .eq("school_id", schoolId)
    .order("incident_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (sessionId) query = query.eq("academic_session_id", sessionId);
  if (isValidUuid(classId)) query = query.eq("class_id", classId);

  const [recordsRes, classesRes] = await Promise.all([
    query.returns<DisciplineRow[]>(),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
  ]);

  if (recordsRes.error) {
    return NextResponse.json(
      { error: `Failed to load discipline records: ${recordsRes.error.message}` },
      { status: 500 }
    );
  }

  const rows = recordsRes.data ?? [];
  const studentIds = Array.from(new Set(rows.map((r) => r.student_id)));
  const studentsRes =
    studentIds.length > 0
      ? await auth.supabase
          .from("students")
          .select("id, full_name, admission_no, father_name, phone")
          .eq("school_id", schoolId)
          .in("id", studentIds)
          .returns<
            {
              id: string;
              full_name: string;
              admission_no: string;
              father_name: string;
              phone: string;
            }[]
          >()
      : { data: [] };

  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );

  const allItems: DisciplineRecordItem[] = rows.map((r) => {
    const st = studentMap.get(r.student_id);
    return {
      ...r,
      student_name: st?.full_name ?? "Student",
      admission_no: st?.admission_no ?? "-",
      father_name: st?.father_name ?? "Parent",
      parent_phone: st?.phone ?? "",
      class_label: r.class_id ? classMap.get(r.class_id) ?? "Class" : "-",
    };
  });

  const kpis = {
    open: allItems.filter((i) => i.status === "open").length,
    severe: allItems.filter((i) => i.severity === "severe").length,
    resolved: allItems.filter((i) => i.status === "resolved").length,
  };

  let filtered = allItems;
  if (
    DISCIPLINE_SEVERITIES.includes(
      severity as (typeof DISCIPLINE_SEVERITIES)[number]
    )
  ) {
    filtered = filtered.filter((i) => i.severity === severity);
  }
  if (
    DISCIPLINE_STATUSES.includes(status as (typeof DISCIPLINE_STATUSES)[number])
  ) {
    filtered = filtered.filter((i) => i.status === status);
  }

  return NextResponse.json(
    { records: filtered, kpis, classes: classesRes.data ?? [] },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin", "supervisor", "teacher"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const studentId = String(body.student_id ?? "").trim();
  const title = String(body.title ?? "").trim().slice(0, 160);
  const category = String(body.category ?? "behavior").trim().toLowerCase();
  const severity = String(body.severity ?? "minor").trim().toLowerCase();
  const incidentDate =
    String(body.incident_date ?? "").trim() || getTodayDateString();
  const description = String(body.description ?? "").trim().slice(0, 1000) || null;
  const actionTaken = String(body.action_taken ?? "").trim().slice(0, 500) || null;

  if (!isValidUuid(studentId) || title.length < 3) {
    return NextResponse.json(
      { error: "Student and incident title (min 3 chars) are required." },
      { status: 400 }
    );
  }
  if (
    !DISCIPLINE_CATEGORIES.includes(
      category as (typeof DISCIPLINE_CATEGORIES)[number]
    )
  ) {
    return NextResponse.json({ error: "Invalid category." }, { status: 400 });
  }
  if (
    !DISCIPLINE_SEVERITIES.includes(
      severity as (typeof DISCIPLINE_SEVERITIES)[number]
    )
  ) {
    return NextResponse.json({ error: "Invalid severity." }, { status: 400 });
  }
  if (!isValidIsoDate(incidentDate)) {
    return NextResponse.json(
      { error: "Valid incident date is required." },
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

  const [studentRes, enrollRes] = await Promise.all([
    auth.supabase
      .from("students")
      .select("id, full_name")
      .eq("id", studentId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    auth.supabase
      .from("student_enrollments")
      .select("class_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionRes.session.id)
      .eq("student_id", studentId)
      .maybeSingle(),
  ]);

  if (!studentRes.data) {
    return NextResponse.json({ error: "Student not found." }, { status: 404 });
  }

  const { data: inserted, error } = await auth.supabase
    .from("discipline_records")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionRes.session.id,
      student_id: studentId,
      class_id: enrollRes.data?.class_id ?? null,
      incident_date: incidentDate,
      category,
      severity,
      title,
      description,
      action_taken: actionTaken,
      parent_notified: false,
      status: "open",
      reported_by: auth.profile.id,
    })
    .select(
      "id, student_id, class_id, incident_date, category, severity, title, description, action_taken, parent_notified, status, created_at"
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to log incident: ${error.message}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "DISCIPLINE_RECORDED",
    entity_type: "discipline_record",
    details: {
      record_id: inserted.id,
      student_id: studentId,
      student_name: studentRes.data.full_name,
      category,
      severity,
      title,
    },
  });

  return NextResponse.json({ record: inserted }, { status: 201 });
}
