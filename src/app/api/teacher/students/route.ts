import { NextResponse } from "next/server";
import {
  getTeacherAssignedClassIds,
  requireTeacherApi,
} from "@/lib/auth/require-teacher";
import { compareRollNoThenName } from "@/lib/attendance/format";
import { isValidUuid } from "@/lib/super-admin/validation";

export async function GET(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const classIdFilter = (searchParams.get("classId") ?? "").trim();
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();

  const { supabase, school, teacher, session } = auth;
  const assigned = await getTeacherAssignedClassIds(
    supabase,
    school.id,
    session.id,
    teacher.id
  );

  if (assigned.classIds.length === 0) {
    return NextResponse.json({ students: [] }, { status: 200 });
  }

  if (classIdFilter) {
    if (!isValidUuid(classIdFilter) || !assigned.classIds.includes(classIdFilter)) {
      return NextResponse.json(
        { error: "You are not assigned to this class." },
        { status: 403 }
      );
    }
  }

  const targetClassIds = classIdFilter ? [classIdFilter] : assigned.classIds;

  const [enrollRes, classesRes] = await Promise.all([
    supabase
      .from("student_enrollments")
      .select("student_id, class_id, roll_no")
      .eq("school_id", school.id)
      .eq("academic_session_id", session.id)
      .eq("enrollment_status", "active")
      .in("class_id", targetClassIds)
      .returns<{ student_id: string; class_id: string; roll_no: string | null }[]>(),
    supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", school.id)
      .in("id", targetClassIds)
      .returns<{ id: string; name: string; section: string }[]>(),
  ]);

  const enrolls = enrollRes.data ?? [];
  if (enrolls.length === 0) {
    return NextResponse.json({ students: [] }, { status: 200 });
  }

  const studentIds = Array.from(new Set(enrolls.map((e) => e.student_id)));
  const { data: studentRows, error } = await supabase
    .from("students")
    .select("id, admission_no, full_name, father_name, phone, gender, photo_url")
    .eq("school_id", school.id)
    .eq("status", "active")
    .in("id", studentIds)
    .returns<
      {
        id: string;
        admission_no: string;
        full_name: string;
        father_name: string;
        phone: string;
        gender: string | null;
        photo_url: string | null;
      }[]
    >();

  if (error) {
    return NextResponse.json(
      { error: `Failed to load students: ${error.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );
  const enrollMap = new Map(enrolls.map((e) => [e.student_id, e]));

  let list = (studentRows ?? []).map((s) => {
    const en = enrollMap.get(s.id);
    return {
      ...s,
      class_id: en?.class_id ?? null,
      class_label: en ? classMap.get(en.class_id) ?? "Class" : "-",
      roll_no: en?.roll_no ?? null,
    };
  });

  if (search) {
    list = list.filter(
      (s) =>
        s.full_name.toLowerCase().includes(search) ||
        s.admission_no.toLowerCase().includes(search) ||
        s.father_name.toLowerCase().includes(search) ||
        s.phone.includes(search)
    );
  }

  list.sort(compareRollNoThenName);
  return NextResponse.json({ students: list }, { status: 200 });
}
