import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { compareRollNoThenName } from "@/lib/attendance/format";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { IdCardPerson } from "@/types/sprint4b";

const PAGE_CHUNK = 1000;

async function fetchAllPaged<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<{ data: T[]; error: { message: string } | null }> {
  const all: T[] = [];
  let from = 0;
  while (true) {
    const to = from + PAGE_CHUNK - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) return { data: [], error };
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < PAGE_CHUNK) break;
    from += PAGE_CHUNK;
  }
  return { data: all, error: null };
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const type = (searchParams.get("type") ?? "student").toLowerCase();
  const rawClassId = (searchParams.get("classId") ?? "").trim();
  const classId = rawClassId && rawClassId !== "all" && isValidUuid(rawClassId) ? rawClassId : "";
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const schoolId = auth.school.id;

  if (type === "teacher") {
    const { data, error } = await fetchAllPaged<{
      id: string;
      emp_code: string;
      full_name: string;
      designation: string;
      phone: string;
      photo_url: string | null;
      blood_group: string | null;
      address: string | null;
    }>((from, to) =>
      auth.supabase
        .from("teachers")
        .select(
          "id, emp_code, full_name, designation, phone, photo_url, blood_group, address"
        )
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("full_name", { ascending: true })
        .range(from, to)
    );

    if (error) {
      return NextResponse.json(
        { error: `Failed to fetch teachers: ${error.message}` },
        { status: 500 }
      );
    }

    const people: IdCardPerson[] = data
      .filter((t) => {
        if (search) {
          const hay = `${t.full_name} ${t.emp_code} ${t.phone} ${t.designation}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .map((t) => ({
        id: t.id,
        type: "teacher",
        code: t.emp_code,
        name: t.full_name,
        subtitle: t.designation || "Faculty",
        fatherName: null,
        dob: null,
        phone: t.phone,
        bloodGroup: t.blood_group,
        address: t.address,
        photoUrl: t.photo_url,
      }));

    return NextResponse.json({ people, classes: [] }, { status: 200 });
  }

  // Student ID cards
  const [sessionRes, classesRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
  ]);

  const classes = classesRes.data ?? [];
  const activeSession = sessionRes.session;
  if (!activeSession) {
    return NextResponse.json({ people: [], classes }, { status: 200 });
  }

  const [enrollRes, studentsRes] = await Promise.all([
    fetchAllPaged<{ student_id: string; class_id: string; roll_no: string | null }>(
      (from, to) => {
        let q = auth.supabase
          .from("student_enrollments")
          .select("student_id, class_id, roll_no")
          .eq("school_id", schoolId)
          .eq("academic_session_id", activeSession.id)
          .eq("enrollment_status", "active")
          .order("student_id", { ascending: true });
        if (classId) {
          q = q.eq("class_id", classId);
        }
        return q.range(from, to);
      }
    ),
    fetchAllPaged<{
      id: string;
      admission_no: string;
      scholar_no: string | null;
      full_name: string;
      father_name: string;
      dob: string | null;
      phone: string;
      blood_group: string | null;
      address: string | null;
      photo_url: string | null;
    }>((from, to) =>
      auth.supabase
        .from("students")
        .select(
          "id, admission_no, scholar_no, full_name, father_name, dob, phone, blood_group, address, photo_url"
        )
        .eq("school_id", schoolId)
        .eq("status", "active")
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);

  if (enrollRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch enrollments: ${enrollRes.error.message}` },
      { status: 500 }
    );
  }
  if (studentsRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch students: ${studentsRes.error.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const enrollMap = new Map(enrollRes.data.map((e) => [e.student_id, e]));

  const enriched = studentsRes.data
    .map((s) => {
      const enr = enrollMap.get(s.id);
      if (!enr) return null;
      const cls = classMap.get(enr.class_id);
      return { s, enr, cls };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .filter(({ s, enr }) => {
      if (classId && enr.class_id !== classId) return false;
      if (search) {
        const hay = `${s.full_name} ${s.admission_no} ${s.scholar_no ?? ""} ${s.father_name} ${s.phone}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

  enriched.sort((a, b) =>
    compareRollNoThenName(
      { roll_no: a.enr.roll_no, full_name: a.s.full_name },
      { roll_no: b.enr.roll_no, full_name: b.s.full_name }
    )
  );

  const people: IdCardPerson[] = enriched.map(({ s, enr, cls }) => ({
    id: s.id,
    type: "student",
    code: s.admission_no,
    scholarNo: s.scholar_no,
    name: s.full_name,
    subtitle: cls ? `${cls.name} - ${cls.section}` : "—",
    fatherName: s.father_name,
    dob: s.dob,
    phone: s.phone,
    bloodGroup: s.blood_group,
    address: s.address,
    photoUrl: s.photo_url,
    classId: enr.class_id,
  }));

  return NextResponse.json({ people, classes }, { status: 200 });
}
