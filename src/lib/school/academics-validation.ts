import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export function normalizeIndianPhone(raw: string): string {
  let digits = raw.replace(/[^\d]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits;
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export interface ClassWriteInput {
  name: string;
  section: string;
  wing: string | null;
  room_no: string | null;
  display_order: number;
  is_active: boolean;
}

export interface BulkSectionsInput {
  mode: "bulk_sections";
  name: string;
  sections: string[];
  wing: string | null;
  room_no: string | null;
  display_order: number;
  is_active: boolean;
}

export function validateClassCreate(
  raw: unknown
): Result<ClassWriteInput | BulkSectionsInput> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;

  const name = String(body.name ?? "").trim();
  if (name.length < 1 || name.length > 50) {
    return { ok: false, error: "Class name must be between 1 and 50 characters." };
  }

  const wingRaw = String(body.wing ?? "").trim();
  const wing = wingRaw || "General";
  if (wing.length > 40) {
    return { ok: false, error: "Wing must be 40 characters or fewer." };
  }

  const roomNoRaw = String(body.room_no ?? "").trim();
  const room_no = roomNoRaw || null;
  if (room_no && room_no.length > 30) {
    return { ok: false, error: "Room number must be 30 characters or fewer." };
  }

  const displayOrderNum =
    body.display_order === undefined || body.display_order === ""
      ? 0
      : Number(body.display_order);
  if (!Number.isInteger(displayOrderNum) || displayOrderNum < 0 || displayOrderNum > 999) {
    return {
      ok: false,
      error: "Display order must be a whole number between 0 and 999.",
    };
  }

  const is_active =
    body.is_active === undefined ? true : Boolean(body.is_active);

  if (body.mode === "bulk_sections") {
    const rawSections = Array.isArray(body.sections)
      ? body.sections.map((s) => String(s))
      : String(body.sections ?? "").split(/[,;\n]+/);

    const unique = Array.from(
      new Set(
        rawSections
          .map((s) => s.trim().toUpperCase())
          .filter((s) => s.length > 0)
      )
    );

    if (unique.length === 0) {
      return {
        ok: false,
        error: "Enter at least one section (for example: A, B, C).",
      };
    }
    if (unique.length > 26) {
      return { ok: false, error: "Cannot add more than 26 sections at once." };
    }
    if (unique.some((s) => s.length > 10)) {
      return { ok: false, error: "Each section name must be 10 characters or fewer." };
    }

    return {
      ok: true,
      data: {
        mode: "bulk_sections",
        name,
        sections: unique,
        wing,
        room_no,
        display_order: displayOrderNum,
        is_active,
      },
    };
  }

  const section = String(body.section ?? "A").trim().toUpperCase();
  if (!section || section.length > 10) {
    return { ok: false, error: "Section must be between 1 and 10 characters." };
  }

  return {
    ok: true,
    data: {
      name,
      section,
      wing,
      room_no,
      display_order: displayOrderNum,
      is_active,
    },
  };
}

export function validateClassPatch(
  raw: unknown
): Result<Partial<ClassWriteInput>> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const updates: Partial<ClassWriteInput> = {};

  if ("name" in body && body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 1 || name.length > 50) {
      return { ok: false, error: "Class name must be 1-50 characters." };
    }
    updates.name = name;
  }

  if ("section" in body && body.section !== undefined) {
    const section = String(body.section).trim().toUpperCase();
    if (section.length < 1 || section.length > 10) {
      return { ok: false, error: "Section must be 1-10 characters." };
    }
    updates.section = section;
  }

  if ("wing" in body) {
    const wing = String(body.wing ?? "").trim();
    if (wing.length > 40) {
      return { ok: false, error: "Wing must be 40 characters or fewer." };
    }
    updates.wing = wing || "General";
  }

  if ("room_no" in body) {
    const roomNo = String(body.room_no ?? "").trim();
    if (roomNo.length > 30) {
      return { ok: false, error: "Room number must be 30 characters or fewer." };
    }
    updates.room_no = roomNo || null;
  }

  if ("display_order" in body && body.display_order !== undefined) {
    const num = Number(body.display_order);
    if (!Number.isInteger(num) || num < 0 || num > 999) {
      return { ok: false, error: "Display order must be a whole number (0-999)." };
    }
    updates.display_order = num;
  }

  if ("is_active" in body && body.is_active !== undefined) {
    updates.is_active = Boolean(body.is_active);
  }

  if (Object.keys(updates).length === 0) {
    return { ok: false, error: "No valid fields provided to update." };
  }

  return { ok: true, data: updates };
}

export interface SubjectWriteInput {
  name: string;
  code: string | null;
  has_practical: boolean;
  is_active: boolean;
  include_in_total: boolean;
  include_in_percentage: boolean;
  include_in_result: boolean;
}

export function validateSubjectCreate(raw: unknown): Result<SubjectWriteInput> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const name = String(body.name ?? "").trim();
  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: "Subject name must be between 2 and 80 characters." };
  }

  const rawCode = String(body.code ?? "").trim().toUpperCase();
  if (rawCode.length > 20) {
    return { ok: false, error: "Subject code must be 20 characters or fewer." };
  }

  return {
    ok: true,
    data: {
      name,
      code: rawCode || null,
      has_practical: Boolean(body.has_practical),
      is_active: body.is_active === undefined ? true : Boolean(body.is_active),
      include_in_total:
        body.include_in_total === undefined ? true : Boolean(body.include_in_total),
      include_in_percentage:
        body.include_in_percentage === undefined
          ? true
          : Boolean(body.include_in_percentage),
      include_in_result:
        body.include_in_result === undefined
          ? true
          : Boolean(body.include_in_result),
    },
  };
}

export function validateSubjectPatch(
  raw: unknown
): Result<Partial<SubjectWriteInput>> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const updates: Partial<SubjectWriteInput> = {};

  if ("name" in body && body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2 || name.length > 80) {
      return { ok: false, error: "Subject name must be 2-80 characters." };
    }
    updates.name = name;
  }

  if ("code" in body) {
    const code = String(body.code ?? "").trim().toUpperCase();
    if (code.length > 20) {
      return { ok: false, error: "Subject code must be 20 characters or fewer." };
    }
    updates.code = code || null;
  }

  if ("has_practical" in body && body.has_practical !== undefined) {
    updates.has_practical = Boolean(body.has_practical);
  }

  if ("is_active" in body && body.is_active !== undefined) {
    updates.is_active = Boolean(body.is_active);
  }

  if ("include_in_total" in body && body.include_in_total !== undefined) {
    updates.include_in_total = Boolean(body.include_in_total);
  }

  if ("include_in_percentage" in body && body.include_in_percentage !== undefined) {
    updates.include_in_percentage = Boolean(body.include_in_percentage);
  }

  if ("include_in_result" in body && body.include_in_result !== undefined) {
    updates.include_in_result = Boolean(body.include_in_result);
  }

  if (Object.keys(updates).length === 0) {
    return { ok: false, error: "No valid fields provided to update." };
  }

  return { ok: true, data: updates };
}

export interface TeacherCreateInput {
  emp_code: string;
  full_name: string;
  email: string | null;
  phone: string;
  designation: string;
  specialization: string | null;
  joining_date: string | null;
  is_active: boolean;
  create_login: boolean;
  password?: string;
}

export function validateTeacherCreate(raw: unknown): Result<TeacherCreateInput> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;

  const emp_code = String(body.emp_code ?? "").trim().toUpperCase();
  if (emp_code.length < 2 || emp_code.length > 25) {
    return {
      ok: false,
      error: "Employee code must be between 2 and 25 characters.",
    };
  }

  const full_name = String(body.full_name ?? "").trim();
  if (full_name.length < 2 || full_name.length > 100) {
    return {
      ok: false,
      error: "Full name must be between 2 and 100 characters.",
    };
  }

  const rawPhone = String(body.phone ?? "").trim();
  const phone = normalizeIndianPhone(rawPhone);
  if (!INDIAN_MOBILE_RE.test(phone)) {
    return {
      ok: false,
      error: "Phone must be a valid 10-digit Indian mobile number.",
    };
  }

  const emailRaw = String(body.email ?? "").trim().toLowerCase();
  if (emailRaw && !EMAIL_RE.test(emailRaw)) {
    return { ok: false, error: "Please provide a valid email address." };
  }

  const designation = String(body.designation ?? "").trim() || "Teacher";
  if (designation.length > 60) {
    return { ok: false, error: "Designation must be 60 characters or fewer." };
  }

  const specializationRaw = String(body.specialization ?? "").trim();
  if (specializationRaw.length > 80) {
    return {
      ok: false,
      error: "Specialization must be 80 characters or fewer.",
    };
  }

  const joiningRaw = String(body.joining_date ?? "").trim();
  if (joiningRaw && !isValidIsoDate(joiningRaw)) {
    return { ok: false, error: "Joining date must be a valid YYYY-MM-DD date." };
  }

  const create_login = Boolean(body.create_login);
  const password = String(body.password ?? "");

  if (create_login) {
    if (!emailRaw) {
      return {
        ok: false,
        error: "Email address is required to create an app login account.",
      };
    }
    if (password.length < 8 || password.length > 128) {
      return {
        ok: false,
        error: "Login password must be between 8 and 128 characters.",
      };
    }
  }

  return {
    ok: true,
    data: {
      emp_code,
      full_name,
      email: emailRaw || null,
      phone,
      designation,
      specialization: specializationRaw || null,
      joining_date: joiningRaw || null,
      is_active: body.is_active === undefined ? true : Boolean(body.is_active),
      create_login,
      password: create_login ? password : undefined,
    },
  };
}

export function validateTeacherPatch(
  raw: unknown
): Result<{
  emp_code?: string;
  full_name?: string;
  email?: string | null;
  phone?: string;
  designation?: string;
  specialization?: string | null;
  joining_date?: string | null;
  is_active?: boolean;
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const updates: {
    emp_code?: string;
    full_name?: string;
    email?: string | null;
    phone?: string;
    designation?: string;
    specialization?: string | null;
    joining_date?: string | null;
    is_active?: boolean;
  } = {};

  if ("emp_code" in body && body.emp_code !== undefined) {
    const code = String(body.emp_code).trim().toUpperCase();
    if (code.length < 2 || code.length > 25) {
      return { ok: false, error: "Employee code must be 2-25 characters." };
    }
    updates.emp_code = code;
  }

  if ("full_name" in body && body.full_name !== undefined) {
    const name = String(body.full_name).trim();
    if (name.length < 2 || name.length > 100) {
      return { ok: false, error: "Full name must be 2-100 characters." };
    }
    updates.full_name = name;
  }

  if ("email" in body) {
    const email = String(body.email ?? "").trim().toLowerCase();
    if (email && !EMAIL_RE.test(email)) {
      return { ok: false, error: "Invalid email address." };
    }
    updates.email = email || null;
  }

  if ("phone" in body && body.phone !== undefined) {
    const phone = normalizeIndianPhone(String(body.phone));
    if (!INDIAN_MOBILE_RE.test(phone)) {
      return {
        ok: false,
        error: "Phone must be a valid 10-digit Indian mobile number.",
      };
    }
    updates.phone = phone;
  }

  if ("designation" in body && body.designation !== undefined) {
    const designation = String(body.designation).trim() || "Teacher";
    if (designation.length > 60) {
      return { ok: false, error: "Designation must be 60 characters or fewer." };
    }
    updates.designation = designation;
  }

  if ("specialization" in body) {
    const spec = String(body.specialization ?? "").trim();
    if (spec.length > 80) {
      return { ok: false, error: "Specialization must be 80 characters or fewer." };
    }
    updates.specialization = spec || null;
  }

  if ("joining_date" in body) {
    const dt = String(body.joining_date ?? "").trim();
    if (dt && !isValidIsoDate(dt)) {
      return { ok: false, error: "Joining date must be YYYY-MM-DD." };
    }
    updates.joining_date = dt || null;
  }

  if ("is_active" in body && body.is_active !== undefined) {
    updates.is_active = Boolean(body.is_active);
  }

  if (Object.keys(updates).length === 0) {
    return { ok: false, error: "No valid fields provided to update." };
  }

  return { ok: true, data: updates };
}

export function validateTeacherAssignmentCreate(raw: unknown): Result<{
  teacher_id: string;
  class_id: string;
  subject_id: string | null;
  is_class_teacher: boolean;
  academic_session_id?: string;
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const teacher_id = String(body.teacher_id ?? "").trim();
  const class_id = String(body.class_id ?? "").trim();
  const subjectRaw = String(body.subject_id ?? "").trim();
  const sessionRaw = String(body.academic_session_id ?? "").trim();

  if (!isValidUuid(teacher_id)) {
    return { ok: false, error: "Valid teacher_id is required." };
  }
  if (!isValidUuid(class_id)) {
    return { ok: false, error: "Valid class_id is required." };
  }
  if (subjectRaw && !isValidUuid(subjectRaw)) {
    return { ok: false, error: "Invalid subject_id format." };
  }
  if (sessionRaw && !isValidUuid(sessionRaw)) {
    return { ok: false, error: "Invalid academic_session_id format." };
  }

  return {
    ok: true,
    data: {
      teacher_id,
      class_id,
      subject_id: subjectRaw || null,
      is_class_teacher: Boolean(body.is_class_teacher),
      ...(sessionRaw ? { academic_session_id: sessionRaw } : {}),
    },
  };
}
