import { NextResponse } from "next/server";
import {
  getTeacherAssignedClassIds,
  requireTeacherApi,
} from "@/lib/auth/require-teacher";
import { compareRollNoThenName } from "@/lib/attendance/format";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RawStudentRow {
  id: string;
  admission_no: string;
  full_name: string;
  father_name: string;
  phone: string;
  gender: string | null;
  photo_url: string | null;
  blood_group: string | null;
  scholar_no: string | null;
  apaar_id: string | null;
  pen_no: string | null;
  samagra_id: string | null;
  family_samagra_id: string | null;
  aadhaar_no: string | null;
  name_as_per_aadhaar: string | null;
  caste: string | null;
  religion: string | null;
  bank_account_holder: string | null;
  bank_account_no: string | null;
  bank_ifsc: string | null;
  bank_name: string | null;
  address: string | null;
}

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
  const ctClassSet = new Set(assigned.classTeacherClassIds);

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
    .select(
      "id, admission_no, full_name, father_name, phone, gender, photo_url, blood_group, scholar_no, apaar_id, pen_no, samagra_id, family_samagra_id, aadhaar_no, name_as_per_aadhaar, caste, religion, bank_account_holder, bank_account_no, bank_ifsc, bank_name, address"
    )
    .eq("school_id", school.id)
    .eq("status", "active")
    .in("id", studentIds)
    .returns<RawStudentRow[]>();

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
    const isClassTeacher = en ? ctClassSet.has(en.class_id) : false;

    const base = {
      id: s.id,
      admission_no: s.admission_no,
      full_name: s.full_name,
      father_name: s.father_name,
      phone: s.phone,
      gender: s.gender,
      photo_url: s.photo_url,
      class_id: en?.class_id ?? null,
      class_label: en ? classMap.get(en.class_id) ?? "Class" : "-",
      roll_no: en?.roll_no ?? null,
      is_class_teacher: isClassTeacher,
    };

    // Expose editable MP / Aadhaar / Bank fields strictly ONLY to the class teacher
    if (!isClassTeacher) {
      return {
        ...base,
        blood_group: s.blood_group,
        scholar_no: s.scholar_no,
        apaar_id: null,
        pen_no: null,
        samagra_id: null,
        family_samagra_id: null,
        aadhaar_no: null,
        name_as_per_aadhaar: null,
        caste: null,
        religion: null,
        bank_account_holder: null,
        bank_account_no: null,
        bank_ifsc: null,
        bank_name: null,
        address: null,
      };
    }

    return {
      ...base,
      blood_group: s.blood_group,
      scholar_no: s.scholar_no,
      apaar_id: s.apaar_id,
      pen_no: s.pen_no,
      samagra_id: s.samagra_id,
      family_samagra_id: s.family_samagra_id,
      aadhaar_no: s.aadhaar_no,
      name_as_per_aadhaar: s.name_as_per_aadhaar,
      caste: s.caste,
      religion: s.religion,
      bank_account_holder: s.bank_account_holder,
      bank_account_no: s.bank_account_no,
      bank_ifsc: s.bank_ifsc,
      bank_name: s.bank_name,
      address: s.address,
    };
  });

  if (search) {
    list = list.filter(
      (s) =>
        s.full_name.toLowerCase().includes(search) ||
        s.admission_no.toLowerCase().includes(search) ||
        (s.scholar_no ?? "").toLowerCase().includes(search) ||
        s.father_name.toLowerCase().includes(search) ||
        s.phone.includes(search)
    );
  }

  list.sort(compareRollNoThenName);
  return NextResponse.json({ students: list }, { status: 200 });
}
