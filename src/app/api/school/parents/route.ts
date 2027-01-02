import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { roundCurrency } from "@/lib/fees/calc";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { fetchAllPaged } from "@/lib/supabase/pagination";
import type { FamilyChildSummary, FamilyDirectoryItem } from "@/types/sprint4c";

interface FamilyRow {
  id: string;
  family_code: string;
  father_name: string;
  mother_name: string | null;
  primary_phone: string;
  alt_phone: string | null;
  email: string | null;
  father_occupation: string | null;
  mother_occupation: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_relation: string | null;
  address: string | null;
  notes: string | null;
}

interface StudentRow {
  id: string;
  family_id: string | null;
  admission_no: string;
  full_name: string;
  status: string;
}

interface EnrollmentRow {
  student_id: string;
  class_id: string;
  roll_no: string | null;
}

interface ClassRow {
  id: string;
  name: string;
  section: string;
}

interface DueRow {
  student_id: string;
  base_amount: number;
  concession_amount: number;
  net_amount: number | null;
  paid_amount: number;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const filter = (searchParams.get("filter") ?? "all").trim().toLowerCase();
  const schoolId = auth.school.id;
  const canViewDues = auth.profile.role !== "teacher";

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  const sessionId = sessionRes.session?.id ?? null;

  const [familiesRes, studentsRes, enrollmentsRes, classesRes, duesRes] =
    await Promise.all([
      fetchAllPaged<FamilyRow>((from, to) =>
        auth.supabase
          .from("families")
          .select(
            "id, family_code, father_name, mother_name, primary_phone, alt_phone, email, father_occupation, mother_occupation, guardian_name, guardian_phone, guardian_relation, address, notes"
          )
          .eq("school_id", schoolId)
          .order("father_name", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
      ),
      fetchAllPaged<StudentRow>((from, to) =>
        auth.supabase
          .from("students")
          .select("id, family_id, admission_no, full_name, status")
          .eq("school_id", schoolId)
          .eq("status", "active")
          .order("full_name", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
      ),
      sessionId
        ? fetchAllPaged<EnrollmentRow>((from, to) =>
            auth.supabase
              .from("student_enrollments")
              .select("student_id, class_id, roll_no")
              .eq("school_id", schoolId)
              .eq("academic_session_id", sessionId)
              .order("id", { ascending: true })
              .range(from, to)
          )
        : Promise.resolve({ data: [] as EnrollmentRow[], error: null }),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId)
        .returns<ClassRow[]>(),
      canViewDues && sessionId
        ? fetchAllPaged<DueRow>((from, to) =>
            auth.supabase
              .from("student_fee_dues")
              .select(
                "student_id, base_amount, concession_amount, net_amount, paid_amount"
              )
              .eq("school_id", schoolId)
              .eq("academic_session_id", sessionId)
              .in("status", ["unpaid", "partial"])
              .order("id", { ascending: true })
              .range(from, to)
          )
        : Promise.resolve({ data: [] as DueRow[], error: null }),
    ]);

  if (familiesRes.error) {
    return NextResponse.json(
      { error: `Failed to load families: ${familiesRes.error.message}` },
      { status: 500 }
    );
  }
  if (studentsRes.error) {
    return NextResponse.json(
      { error: `Failed to load students: ${studentsRes.error.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );
  const enrollmentMap = new Map(
    (enrollmentsRes.data ?? []).map((e) => [e.student_id, e])
  );

  const pendingByStudent = new Map<string, number>();
  if (canViewDues) {
    for (const d of duesRes.data ?? []) {
      const net =
        d.net_amount !== null && d.net_amount !== undefined
          ? Number(d.net_amount)
          : Math.max(0, Number(d.base_amount) - Number(d.concession_amount));
      const pending = Math.max(0, roundCurrency(net - Number(d.paid_amount)));
      if (pending > 0) {
        pendingByStudent.set(
          d.student_id,
          roundCurrency((pendingByStudent.get(d.student_id) ?? 0) + pending)
        );
      }
    }
  }

  const childrenByFamily = new Map<string, FamilyChildSummary[]>();
  const pendingByFamily = new Map<string, number>();

  for (const s of studentsRes.data ?? []) {
    if (!s.family_id) continue;
    const enroll = enrollmentMap.get(s.id);
    const list = childrenByFamily.get(s.family_id) ?? [];
    list.push({
      id: s.id,
      admission_no: s.admission_no,
      full_name: s.full_name,
      status: s.status,
      class_id: enroll?.class_id ?? null,
      class_label: enroll
        ? classMap.get(enroll.class_id) ?? "Assigned"
        : "Not Enrolled",
      roll_no: enroll?.roll_no ?? null,
    });
    childrenByFamily.set(s.family_id, list);

    if (canViewDues) {
      const sDue = pendingByStudent.get(s.id) ?? 0;
      if (sDue > 0) {
        pendingByFamily.set(
          s.family_id,
          roundCurrency((pendingByFamily.get(s.family_id) ?? 0) + sDue)
        );
      }
    }
  }

  const allItems: FamilyDirectoryItem[] = (familiesRes.data ?? []).map((f) => {
    const children = childrenByFamily.get(f.id) ?? [];
    return {
      ...f,
      children,
      child_count: children.length,
      pending_dues: canViewDues ? pendingByFamily.get(f.id) ?? 0 : null,
    };
  });

  const kpis = {
    totalFamilies: allItems.length,
    siblingHouseholds: allItems.filter((f) => f.child_count > 1).length,
    familiesWithDues: canViewDues
      ? allItems.filter((f) => (f.pending_dues ?? 0) > 0).length
      : null,
  };

  let filtered = allItems;
  if (filter === "siblings") {
    filtered = filtered.filter((f) => f.child_count > 1);
  } else if (filter === "dues" && canViewDues) {
    filtered = filtered.filter((f) => (f.pending_dues ?? 0) > 0);
  }

  if (search) {
    filtered = filtered.filter((f) => {
      if (f.family_code.toLowerCase().includes(search)) return true;
      if (f.father_name.toLowerCase().includes(search)) return true;
      if ((f.mother_name ?? "").toLowerCase().includes(search)) return true;
      if (f.primary_phone.toLowerCase().includes(search)) return true;
      if ((f.alt_phone ?? "").toLowerCase().includes(search)) return true;
      if ((f.guardian_name ?? "").toLowerCase().includes(search)) return true;
      if ((f.email ?? "").toLowerCase().includes(search)) return true;
      return f.children.some(
        (c) =>
          c.full_name.toLowerCase().includes(search) ||
          c.admission_no.toLowerCase().includes(search)
      );
    });
  }

  return NextResponse.json(
    { families: filtered, kpis, canViewDues },
    { status: 200 }
  );
}
