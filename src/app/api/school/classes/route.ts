import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { computeActiveClassEnrollmentCounts } from "@/lib/school/reconcile";
import { fetchAllPaged } from "@/lib/supabase/pagination";
import {
  escapeLike,
  validateClassCreate,
} from "@/lib/school/academics-validation";
import type { ClassDirectoryItem, ClassRecord } from "@/types/academics";

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const requestedSessionId = searchParams.get("sessionId");
  const schoolId = auth.school.id;

  const [classesRes, sessionRes] = await Promise.all([
    auth.supabase
      .from("classes")
      .select(
        "id, school_id, name, section, wing, room_no, display_order, is_active, created_at"
      )
      .eq("school_id", schoolId)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<ClassRecord[]>(),
    resolveSchoolSession(auth.supabase, schoolId, requestedSessionId),
  ]);

  if (classesRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch classes: ${classesRes.error.message}` },
      { status: 500 }
    );
  }
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }

  const classRows = classesRes.data ?? [];
  const activeSession = sessionRes.session;

  const enrolledMap = new Map<string, number>();
  const classTeacherMap = new Map<string, { id: string; name: string }>();

  if (classRows.length > 0 && activeSession) {
    const classIds = classRows.map((c) => c.id);

    const [studentsRes, enrollmentsRes, assignmentsRes] = await Promise.all([
      fetchAllPaged<{ id: string; status: string }>((from, to) =>
        auth.supabase
          .from("students")
          .select("id, status")
          .eq("school_id", schoolId)
          .eq("status", "active")
          .order("id", { ascending: true })
          .range(from, to)
      ),
      fetchAllPaged<{ student_id: string; class_id: string; enrollment_status: string | null }>(
        (from, to) =>
          auth.supabase
            .from("student_enrollments")
            .select("student_id, class_id, enrollment_status")
            .eq("school_id", schoolId)
            .eq("academic_session_id", activeSession.id)
            .eq("enrollment_status", "active")
            .in("class_id", classIds)
            .order("id", { ascending: true })
            .range(from, to)
      ),
      auth.supabase
        .from("teacher_assignments")
        .select("class_id, teacher_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", activeSession.id)
        .eq("is_class_teacher", true)
        .in("class_id", classIds)
        .returns<{ class_id: string; teacher_id: string }[]>(),
    ]);

    if (studentsRes.error) {
      return NextResponse.json(
        { error: `Failed to count active students: ${studentsRes.error.message}` },
        { status: 500 }
      );
    }
    if (enrollmentsRes.error) {
      return NextResponse.json(
        {
          error: `Failed to count student enrollments: ${enrollmentsRes.error.message}`,
        },
        { status: 500 }
      );
    }

    const { countByClass } = computeActiveClassEnrollmentCounts(
      studentsRes.data,
      enrollmentsRes.data
    );
    for (const [cid, count] of countByClass.entries()) {
      enrolledMap.set(cid, count);
    }

    if (!assignmentsRes.error && (assignmentsRes.data?.length ?? 0) > 0) {
      const teacherIds = Array.from(
        new Set(assignmentsRes.data!.map((a) => a.teacher_id))
      );
      const { data: teachersData } = await auth.supabase
        .from("teachers")
        .select("id, full_name")
        .eq("school_id", schoolId)
        .in("id", teacherIds)
        .returns<{ id: string; full_name: string }[]>();

      const teacherNameMap = new Map<string, string>();
      for (const t of teachersData ?? []) {
        teacherNameMap.set(t.id, t.full_name);
      }

      for (const a of assignmentsRes.data!) {
        const name = teacherNameMap.get(a.teacher_id);
        if (name && !classTeacherMap.has(a.class_id)) {
          classTeacherMap.set(a.class_id, { id: a.teacher_id, name });
        }
      }
    }
  }

  const items: ClassDirectoryItem[] = classRows.map((row) => {
    const teacher = classTeacherMap.get(row.id) ?? null;
    return {
      ...row,
      enrolled_count: enrolledMap.get(row.id) ?? 0,
      class_teacher_id: teacher?.id ?? null,
      class_teacher_name: teacher?.name ?? null,
    };
  });

  return NextResponse.json(
    {
      classes: items,
      activeSessionId: activeSession?.id ?? null,
      activeSessionName: activeSession?.name ?? null,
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
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const validation = validateClassCreate(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  if ("mode" in input) {
    const { data: existingRows, error: existingError } = await auth.supabase
      .from("classes")
      .select("section")
      .eq("school_id", schoolId)
      .ilike("name", escapeLike(input.name))
      .returns<{ section: string }[]>();

    if (existingError) {
      return NextResponse.json(
        { error: `Failed to verify existing sections: ${existingError.message}` },
        { status: 500 }
      );
    }

    const existingSet = new Set(
      (existingRows ?? []).map((r) => r.section.trim().toUpperCase())
    );

    const toCreate = input.sections.filter((sec) => !existingSet.has(sec));
    const skipped = input.sections.filter((sec) => existingSet.has(sec));

    if (toCreate.length === 0) {
      return NextResponse.json(
        {
          error: `All specified sections (${skipped.join(", ")}) already exist for ${input.name}.`,
        },
        { status: 409 }
      );
    }

    const payload = toCreate.map((section) => ({
      school_id: schoolId,
      name: input.name,
      section,
      wing: input.wing,
      room_no: input.room_no,
      display_order: input.display_order,
      is_active: input.is_active,
    }));

    const { data: inserted, error: insertError } = await auth.supabase
      .from("classes")
      .insert(payload)
      .select(
        "id, school_id, name, section, wing, room_no, display_order, is_active, created_at"
      )
      .returns<ClassRecord[]>();

    if (insertError) {
      return NextResponse.json(
        { error: `Failed to create sections: ${insertError.message}` },
        { status: insertError.code === "23505" ? 409 : 500 }
      );
    }

    return NextResponse.json(
      {
        created: inserted?.length ?? 0,
        skipped,
        classes: inserted ?? [],
      },
      { status: 201 }
    );
  }

  // Single class insert
  const { data: duplicate, error: dupError } = await auth.supabase
    .from("classes")
    .select("id")
    .eq("school_id", schoolId)
    .ilike("name", escapeLike(input.name))
    .ilike("section", escapeLike(input.section))
    .maybeSingle();

  if (dupError) {
    return NextResponse.json(
      { error: `Failed to check duplicate class: ${dupError.message}` },
      { status: 500 }
    );
  }
  if (duplicate) {
    return NextResponse.json(
      { error: `Class "${input.name} - ${input.section}" already exists.` },
      { status: 409 }
    );
  }

  const { data: inserted, error: insertError } = await auth.supabase
    .from("classes")
    .insert({
      school_id: schoolId,
      name: input.name,
      section: input.section,
      wing: input.wing,
      room_no: input.room_no,
      display_order: input.display_order,
      is_active: input.is_active,
    })
    .select(
      "id, school_id, name, section, wing, room_no, display_order, is_active, created_at"
    )
    .single<ClassRecord>();

  if (insertError || !inserted) {
    return NextResponse.json(
      { error: `Failed to create class: ${insertError?.message ?? "Unknown error"}` },
      { status: insertError?.code === "23505" ? 409 : 500 }
    );
  }

  return NextResponse.json({ classItem: inserted }, { status: 201 });
}
