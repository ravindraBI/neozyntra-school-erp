import type { SupabaseClient } from "@supabase/supabase-js";
import { compareRollNoThenName } from "@/lib/attendance/format";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { IdCardPerson } from "@/types/sprint4b";

export const ID_CARD_BATCH_SIZE = 100;
const DB_PAGE_CHUNK = 1000;

export interface IdCardBatchRequest {
  type: "student" | "teacher";
  sessionId: string | null;
  classId: string | null;
  search: string;
  ids: string[] | null;
  offset: number;
  limit: number;
}

export interface IdCardBatchResponse {
  people: IdCardPerson[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  classes: { id: string; name: string; section: string }[];
}

export function parseIdCardBatchBody(
  raw: unknown
): { ok: true; value: IdCardBatchRequest } | { ok: false; error: string } {
  const body =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};

  const typeRaw = String(body.type ?? "student").trim().toLowerCase();
  const type: "student" | "teacher" =
    typeRaw === "teacher" ? "teacher" : "student";

  const rawSessionId =
    typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  const sessionId = rawSessionId ? rawSessionId : null;

  const rawClassId =
    typeof body.classId === "string" ? body.classId.trim() : "";
  let classId: string | null = null;
  if (rawClassId && rawClassId !== "all") {
    if (!isValidUuid(rawClassId)) {
      return { ok: false, error: "Invalid classId parameter." };
    }
    classId = rawClassId;
  }

  const search =
    typeof body.search === "string"
      ? body.search.trim().toLowerCase().slice(0, 120)
      : "";

  let ids: string[] | null = null;
  if (body.ids !== undefined && body.ids !== null) {
    if (!Array.isArray(body.ids)) {
      return { ok: false, error: "ids must be an array of UUIDs." };
    }
    if (body.ids.length > ID_CARD_BATCH_SIZE) {
      return {
        ok: false,
        error: `Maximum ${ID_CARD_BATCH_SIZE} IDs allowed per batch request.`,
      };
    }
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const item of body.ids) {
      if (typeof item !== "string") continue;
      const trimmed = item.trim();
      if (!isValidUuid(trimmed) || seen.has(trimmed)) continue;
      seen.add(trimmed);
      deduped.push(trimmed);
    }
    ids = deduped;
  }

  const offsetRaw = Number(body.offset ?? 0);
  const offset =
    Number.isFinite(offsetRaw) && offsetRaw >= 0 ? Math.floor(offsetRaw) : 0;

  const limitRaw = Number(body.limit ?? ID_CARD_BATCH_SIZE);
  const limit = Number.isFinite(limitRaw)
    ? Math.min(ID_CARD_BATCH_SIZE, Math.max(1, Math.floor(limitRaw)))
    : ID_CARD_BATCH_SIZE;

  return {
    ok: true,
    value: {
      type,
      sessionId,
      classId,
      search,
      ids,
      offset,
      limit,
    },
  };
}

async function fetchAllPaged<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<{ data: T[]; error: { message: string } | null }> {
  const all: T[] = [];
  let from = 0;
  while (true) {
    const to = from + DB_PAGE_CHUNK - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) return { data: [], error };
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < DB_PAGE_CHUNK) break;
    from += DB_PAGE_CHUNK;
  }
  return { data: all, error: null };
}

interface TeacherRow {
  id: string;
  emp_code: string;
  full_name: string;
  designation: string;
  phone: string;
  photo_url: string | null;
  blood_group: string | null;
  address: string | null;
}

interface StudentRow {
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
}

interface EnrollmentRow {
  student_id: string;
  class_id: string;
  roll_no: string | null;
}

export async function fetchIdCardPeopleBatch(args: {
  supabase: SupabaseClient;
  schoolId: string;
  activeSessionId: string | null;
  params: IdCardBatchRequest;
}): Promise<
  | { ok: true; data: IdCardBatchResponse }
  | { ok: false; status: number; error: string }
> {
  const { supabase, schoolId, activeSessionId, params } = args;
  const { type, classId, search, ids, offset, limit } = params;

  if (type === "teacher") {
    let rows: TeacherRow[];
    if (ids !== null) {
      if (ids.length === 0) {
        return {
          ok: true,
          data: {
            people: [],
            total: 0,
            offset,
            limit,
            hasMore: false,
            classes: [],
          },
        };
      }
      const { data, error } = await supabase
        .from("teachers")
        .select(
          "id, emp_code, full_name, designation, phone, photo_url, blood_group, address"
        )
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .in("id", ids)
        .order("full_name", { ascending: true })
        .returns<TeacherRow[]>();
      if (error) {
        return {
          ok: false,
          status: 500,
          error: `Failed to fetch teachers: ${error.message}`,
        };
      }
      rows = data ?? [];
    } else {
      const { data, error } = await fetchAllPaged<TeacherRow>((from, to) =>
        supabase
          .from("teachers")
          .select(
            "id, emp_code, full_name, designation, phone, photo_url, blood_group, address"
          )
          .eq("school_id", schoolId)
          .eq("is_active", true)
          .order("full_name", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
      );
      if (error) {
        return {
          ok: false,
          status: 500,
          error: `Failed to fetch teachers: ${error.message}`,
        };
      }
      rows = data;
    }

    const filtered = rows.filter((t) => {
      if (!search) return true;
      const hay =
        `${t.full_name} ${t.emp_code} ${t.phone} ${t.designation}`.toLowerCase();
      return hay.includes(search);
    });

    const total = filtered.length;
    const slice = ids !== null ? filtered : filtered.slice(offset, offset + limit);
    const people: IdCardPerson[] = slice.map((t) => ({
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

    return {
      ok: true,
      data: {
        people,
        total,
        offset,
        limit,
        hasMore: ids === null && offset + slice.length < total,
        classes: [],
      },
    };
  }

  // Student ID cards
  const classesRes = await supabase
    .from("classes")
    .select("id, name, section")
    .eq("school_id", schoolId)
    .eq("is_active", true)
    .order("display_order", { ascending: true })
    .order("name", { ascending: true })
    .order("section", { ascending: true })
    .returns<{ id: string; name: string; section: string }[]>();

  if (classesRes.error) {
    return {
      ok: false,
      status: 500,
      error: `Failed to fetch classes: ${classesRes.error.message}`,
    };
  }

  const classes = classesRes.data ?? [];
  if (!activeSessionId) {
    return {
      ok: true,
      data: { people: [], total: 0, offset, limit, hasMore: false, classes },
    };
  }

  let enrollRows: EnrollmentRow[];
  let studentRows: StudentRow[];

  if (ids !== null) {
    if (ids.length === 0) {
      return {
        ok: true,
        data: { people: [], total: 0, offset, limit, hasMore: false, classes },
      };
    }
    const [enrollRes, studentsRes] = await Promise.all([
      supabase
        .from("student_enrollments")
        .select("student_id, class_id, roll_no")
        .eq("school_id", schoolId)
        .eq("academic_session_id", activeSessionId)
        .eq("enrollment_status", "active")
        .in("student_id", ids)
        .order("student_id", { ascending: true })
        .returns<EnrollmentRow[]>(),
      supabase
        .from("students")
        .select(
          "id, admission_no, scholar_no, full_name, father_name, dob, phone, blood_group, address, photo_url"
        )
        .eq("school_id", schoolId)
        .eq("status", "active")
        .in("id", ids)
        .order("id", { ascending: true })
        .returns<StudentRow[]>(),
    ]);
    if (enrollRes.error) {
      return {
        ok: false,
        status: 500,
        error: `Failed to fetch enrollments: ${enrollRes.error.message}`,
      };
    }
    if (studentsRes.error) {
      return {
        ok: false,
        status: 500,
        error: `Failed to fetch students: ${studentsRes.error.message}`,
      };
    }
    enrollRows = enrollRes.data ?? [];
    studentRows = studentsRes.data ?? [];
  } else {
    const [enrollRes, studentsRes] = await Promise.all([
      fetchAllPaged<EnrollmentRow>((from, to) => {
        let q = supabase
          .from("student_enrollments")
          .select("student_id, class_id, roll_no")
          .eq("school_id", schoolId)
          .eq("academic_session_id", activeSessionId)
          .eq("enrollment_status", "active")
          .order("student_id", { ascending: true });
        if (classId) {
          q = q.eq("class_id", classId);
        }
        return q.range(from, to);
      }),
      fetchAllPaged<StudentRow>((from, to) =>
        supabase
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
      return {
        ok: false,
        status: 500,
        error: `Failed to fetch enrollments: ${enrollRes.error.message}`,
      };
    }
    if (studentsRes.error) {
      return {
        ok: false,
        status: 500,
        error: `Failed to fetch students: ${studentsRes.error.message}`,
      };
    }
    enrollRows = enrollRes.data;
    studentRows = studentsRes.data;
  }

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const enrollMap = new Map(enrollRows.map((e) => [e.student_id, e]));

  const enriched = studentRows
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

  const total = enriched.length;
  const slice = ids !== null ? enriched : enriched.slice(offset, offset + limit);

  const people: IdCardPerson[] = slice.map(({ s, enr, cls }) => ({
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

  return {
    ok: true,
    data: {
      people,
      total,
      offset,
      limit,
      hasMore: ids === null && offset + slice.length < total,
      classes,
    },
  };
}
