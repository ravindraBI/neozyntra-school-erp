import { normalizeIndianPhone } from "@/lib/school/academics-validation";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import { isStudentStatus, type StudentStatus } from "@/types/students";

const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;
const AADHAAR_RE = /^\d{12}$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface StudentMpFields {
  scholar_no?: string | null;
  apaar_id?: string | null;
  pen_no?: string | null;
  family_samagra_id?: string | null;
  name_as_per_aadhaar?: string | null;
  caste?: string | null;
  religion?: string | null;
  nationality?: string | null;
  blood_group?: string | null;
  house?: string | null;
  previous_school?: string | null;
  prev_school_contact?: string | null;
  bank_account_holder?: string | null;
  bank_account_no?: string | null;
  bank_ifsc?: string | null;
  bank_name?: string | null;
  concession_percent?: number | null;
  transport_opted?: boolean;
  transport_route?: string | null;
  medical_notes?: string | null;
  extra_details?: Record<string, unknown> | null;
}

export interface AdmissionInput extends StudentMpFields {
  admission_no: string | null;
  full_name: string;
  gender: string | null;
  dob: string | null;
  father_name: string;
  mother_name: string | null;
  phone: string;
  alt_phone: string | null;
  category: string;
  aadhaar_no: string | null;
  samagra_id: string | null;
  address: string | null;
  admission_date: string;
  academic_session_id: string | null;
  class_id: string;
  roll_no: string | null;
  family_id: string | null;
}

export interface StudentPatchInput {
  studentUpdates: {
    full_name?: string;
    gender?: string | null;
    dob?: string | null;
    father_name?: string;
    mother_name?: string | null;
    phone?: string;
    alt_phone?: string | null;
    category?: string | null;
    aadhaar_no?: string | null;
    samagra_id?: string | null;
    address?: string | null;
    admission_date?: string;
    status?: StudentStatus;
  } & StudentMpFields;
  enrollmentUpdates: {
    hasChanges: boolean;
    academic_session_id?: string;
    class_id?: string;
    roll_no?: string | null;
  };
}

export function cleanAadhaar(raw: unknown): string | null {
  const digits = String(raw ?? "").replace(/[\s-]+/g, "").trim();
  return digits || null;
}

function cleanText(raw: unknown, maxLen: number): string | null {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  return v.slice(0, maxLen);
}

function cleanIfsc(raw: unknown): Result<string | null> {
  const v = String(raw ?? "").replace(/\s+/g, "").toUpperCase().trim();
  if (!v) return { ok: true, data: null };
  if (!IFSC_RE.test(v)) {
    return {
      ok: false,
      error: "IFSC code must be 11 characters (e.g. SBIN0001234).",
    };
  }
  return { ok: true, data: v };
}

function extractMpFields(
  body: Record<string, unknown>,
  onlyPresent: boolean
): Result<StudentMpFields> {
  const out: StudentMpFields = {};
  const has = (key: string) => !onlyPresent || key in body;

  if (has("scholar_no")) out.scholar_no = cleanText(body.scholar_no, 40);
  if (has("apaar_id")) out.apaar_id = cleanText(body.apaar_id, 30);
  if (has("pen_no")) out.pen_no = cleanText(body.pen_no, 30);
  if (has("family_samagra_id")) {
    out.family_samagra_id = cleanText(body.family_samagra_id, 25);
  }
  if (has("name_as_per_aadhaar")) {
    out.name_as_per_aadhaar = cleanText(body.name_as_per_aadhaar, 120);
  }
  if (has("caste")) out.caste = cleanText(body.caste, 60);
  if (has("religion")) out.religion = cleanText(body.religion, 40);
  if (has("nationality")) {
    out.nationality = cleanText(body.nationality, 40) ?? "Indian";
  }
  if (has("blood_group")) out.blood_group = cleanText(body.blood_group, 10);
  if (has("house")) out.house = cleanText(body.house, 40);
  if (has("previous_school")) {
    out.previous_school = cleanText(body.previous_school, 140);
  }
  if (has("prev_school_contact")) {
    out.prev_school_contact = cleanText(body.prev_school_contact, 40);
  }
  if (has("bank_account_holder")) {
    out.bank_account_holder = cleanText(body.bank_account_holder, 120);
  }
  if (has("bank_account_no")) {
    const acc = String(body.bank_account_no ?? "").replace(/\s+/g, "").trim();
    if (acc && acc.length > 34) {
      return { ok: false, error: "Bank account number must be 34 chars or fewer." };
    }
    out.bank_account_no = acc || null;
  }
  if (has("bank_ifsc")) {
    const ifscRes = cleanIfsc(body.bank_ifsc);
    if (!ifscRes.ok) return ifscRes;
    out.bank_ifsc = ifscRes.data;
  }
  if (has("bank_name")) out.bank_name = cleanText(body.bank_name, 100);

  if (has("concession_percent")) {
    const rawPct = body.concession_percent;
    if (rawPct === null || rawPct === undefined || String(rawPct).trim() === "") {
      out.concession_percent = 0;
    } else {
      const num = Number(rawPct);
      if (!Number.isFinite(num) || num < 0 || num > 100) {
        return {
          ok: false,
          error: "Concession % must be a number between 0 and 100.",
        };
      }
      out.concession_percent = Math.round(num * 100) / 100;
    }
  }

  if (has("transport_opted")) {
    out.transport_opted = Boolean(body.transport_opted);
  }
  if (has("transport_route")) {
    out.transport_route = cleanText(body.transport_route, 100);
  }
  if (has("medical_notes")) {
    out.medical_notes = cleanText(body.medical_notes, 500);
  }

  if (has("extra_details") && body.extra_details !== undefined) {
    if (body.extra_details === null) {
      out.extra_details = null;
    } else if (
      typeof body.extra_details === "object" &&
      !Array.isArray(body.extra_details)
    ) {
      out.extra_details = body.extra_details as Record<string, unknown>;
    }
  }

  return { ok: true, data: out };
}

export function validateAdmissionPayload(raw: unknown): Result<AdmissionInput> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;

  const class_id = String(body.class_id ?? "").trim();
  if (!isValidUuid(class_id)) {
    return { ok: false, error: "Please select a valid class and section." };
  }

  const sessionRaw = String(body.academic_session_id ?? "").trim();
  if (sessionRaw && !isValidUuid(sessionRaw)) {
    return { ok: false, error: "Invalid academic session ID." };
  }

  const familyRaw = String(body.family_id ?? "").trim();
  if (familyRaw && !isValidUuid(familyRaw)) {
    return { ok: false, error: "Invalid family ID." };
  }

  const admRaw = String(body.admission_no ?? "").trim().toUpperCase();
  if (admRaw && (admRaw.length < 2 || admRaw.length > 30)) {
    return {
      ok: false,
      error: "Admission number must be between 2 and 30 characters.",
    };
  }

  const full_name = String(body.full_name ?? "").trim();
  if (full_name.length < 2 || full_name.length > 100) {
    return {
      ok: false,
      error: "Student full name must be between 2 and 100 characters.",
    };
  }

  const father_name = String(body.father_name ?? "").trim();
  if (father_name.length < 2 || father_name.length > 100) {
    return {
      ok: false,
      error: "Father's name must be between 2 and 100 characters.",
    };
  }

  const mother_name = String(body.mother_name ?? "").trim() || null;
  if (mother_name && mother_name.length > 100) {
    return { ok: false, error: "Mother's name must be 100 characters or fewer." };
  }

  const phone = normalizeIndianPhone(String(body.phone ?? ""));
  if (!INDIAN_MOBILE_RE.test(phone)) {
    return {
      ok: false,
      error: "Primary phone must be a valid 10-digit Indian mobile number.",
    };
  }

  const altRaw = String(body.alt_phone ?? "").trim();
  let alt_phone: string | null = null;
  if (altRaw) {
    const cleaned = normalizeIndianPhone(altRaw);
    if (!INDIAN_MOBILE_RE.test(cleaned)) {
      return {
        ok: false,
        error: "Alternate phone must be a valid 10-digit Indian mobile number.",
      };
    }
    alt_phone = cleaned;
  }

  const dobRaw = String(body.dob ?? "").trim();
  if (dobRaw && !isValidIsoDate(dobRaw)) {
    return { ok: false, error: "Date of birth must be a valid YYYY-MM-DD date." };
  }

  const admissionDateRaw = String(body.admission_date ?? "").trim();
  const admission_date = admissionDateRaw || new Date().toISOString().slice(0, 10);
  if (!isValidIsoDate(admission_date)) {
    return {
      ok: false,
      error: "Admission date must be a valid YYYY-MM-DD date.",
    };
  }

  const aadhaar_no = cleanAadhaar(body.aadhaar_no);
  if (aadhaar_no && !AADHAAR_RE.test(aadhaar_no)) {
    return {
      ok: false,
      error: "Aadhaar number must be exactly 12 digits.",
    };
  }

  const samagra_id = cleanText(body.samagra_id, 25);
  const gender = cleanText(body.gender, 20);
  const category = cleanText(body.category, 30) || "General";
  const address = cleanText(body.address, 300);
  const roll_no = cleanText(body.roll_no, 20);

  const mpRes = extractMpFields(body, false);
  if (!mpRes.ok) return mpRes;

  return {
    ok: true,
    data: {
      admission_no: admRaw || null,
      full_name,
      gender,
      dob: dobRaw || null,
      father_name,
      mother_name,
      phone,
      alt_phone,
      category,
      aadhaar_no,
      samagra_id,
      address,
      admission_date,
      academic_session_id: sessionRaw || null,
      class_id,
      roll_no,
      family_id: familyRaw || null,
      ...mpRes.data,
    },
  };
}

export function validateStudentPatchPayload(
  raw: unknown
): Result<StudentPatchInput> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const studentUpdates: StudentPatchInput["studentUpdates"] = {};
  const enrollmentUpdates: StudentPatchInput["enrollmentUpdates"] = {
    hasChanges: false,
  };

  if ("full_name" in body && body.full_name !== undefined) {
    const val = String(body.full_name).trim();
    if (val.length < 2 || val.length > 100) {
      return { ok: false, error: "Student name must be 2-100 characters." };
    }
    studentUpdates.full_name = val;
  }

  if ("gender" in body) {
    studentUpdates.gender = cleanText(body.gender, 20);
  }

  if ("dob" in body) {
    const val = String(body.dob ?? "").trim();
    if (val && !isValidIsoDate(val)) {
      return { ok: false, error: "DOB must be YYYY-MM-DD." };
    }
    studentUpdates.dob = val || null;
  }

  if ("father_name" in body && body.father_name !== undefined) {
    const val = String(body.father_name).trim();
    if (val.length < 2 || val.length > 100) {
      return { ok: false, error: "Father's name must be 2-100 characters." };
    }
    studentUpdates.father_name = val;
  }

  if ("mother_name" in body) {
    studentUpdates.mother_name = cleanText(body.mother_name, 100);
  }

  if ("phone" in body && body.phone !== undefined) {
    const phone = normalizeIndianPhone(String(body.phone));
    if (!INDIAN_MOBILE_RE.test(phone)) {
      return {
        ok: false,
        error: "Phone must be a valid 10-digit Indian mobile number.",
      };
    }
    studentUpdates.phone = phone;
  }

  if ("alt_phone" in body) {
    const rawAlt = String(body.alt_phone ?? "").trim();
    if (!rawAlt) {
      studentUpdates.alt_phone = null;
    } else {
      const cleaned = normalizeIndianPhone(rawAlt);
      if (!INDIAN_MOBILE_RE.test(cleaned)) {
        return {
          ok: false,
          error: "Alternate phone must be a valid 10-digit Indian mobile number.",
        };
      }
      studentUpdates.alt_phone = cleaned;
    }
  }

  if ("category" in body) {
    studentUpdates.category = cleanText(body.category, 30) || "General";
  }

  if ("aadhaar_no" in body) {
    const aadhaar = cleanAadhaar(body.aadhaar_no);
    if (aadhaar && !AADHAAR_RE.test(aadhaar)) {
      return { ok: false, error: "Aadhaar number must be exactly 12 digits." };
    }
    studentUpdates.aadhaar_no = aadhaar;
  }

  if ("samagra_id" in body) {
    studentUpdates.samagra_id = cleanText(body.samagra_id, 25);
  }

  if ("address" in body) {
    studentUpdates.address = cleanText(body.address, 300);
  }

  if ("admission_date" in body && body.admission_date !== undefined) {
    const val = String(body.admission_date).trim();
    if (!isValidIsoDate(val)) {
      return { ok: false, error: "Admission date must be YYYY-MM-DD." };
    }
    studentUpdates.admission_date = val;
  }

  if ("status" in body && body.status !== undefined) {
    if (!isStudentStatus(body.status)) {
      return {
        ok: false,
        error: "Status must be one of: active, tc_issued, discontinued.",
      };
    }
    studentUpdates.status = body.status;
  }

  const mpRes = extractMpFields(body, true);
  if (!mpRes.ok) return mpRes;
  Object.assign(studentUpdates, mpRes.data);

  if ("academic_session_id" in body && body.academic_session_id) {
    const sid = String(body.academic_session_id).trim();
    if (!isValidUuid(sid)) {
      return { ok: false, error: "Invalid academic_session_id." };
    }
    enrollmentUpdates.academic_session_id = sid;
  }

  if ("class_id" in body && body.class_id !== undefined && body.class_id !== "") {
    const cid = String(body.class_id).trim();
    if (!isValidUuid(cid)) {
      return { ok: false, error: "Invalid class_id." };
    }
    enrollmentUpdates.class_id = cid;
    enrollmentUpdates.hasChanges = true;
  }

  if ("roll_no" in body) {
    enrollmentUpdates.roll_no = cleanText(body.roll_no, 20);
    enrollmentUpdates.hasChanges = true;
  }

  if (
    Object.keys(studentUpdates).length === 0 &&
    !enrollmentUpdates.hasChanges
  ) {
    return { ok: false, error: "No valid fields provided to update." };
  }

  return { ok: true, data: { studentUpdates, enrollmentUpdates } };
}

/**
 * Strictly allow-listed fields a designated Class Teacher may update for students
 * currently enrolled in their class.
 */
export function validateTeacherStudentPatchPayload(
  raw: unknown
): Result<Record<string, unknown>> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const updates: Record<string, unknown> = {};

  if ("blood_group" in body) updates.blood_group = cleanText(body.blood_group, 10);
  if ("scholar_no" in body) updates.scholar_no = cleanText(body.scholar_no, 40);
  if ("apaar_id" in body) updates.apaar_id = cleanText(body.apaar_id, 30);
  if ("pen_no" in body) updates.pen_no = cleanText(body.pen_no, 30);
  if ("samagra_id" in body) updates.samagra_id = cleanText(body.samagra_id, 25);
  if ("family_samagra_id" in body) {
    updates.family_samagra_id = cleanText(body.family_samagra_id, 25);
  }
  if ("aadhaar_no" in body) {
    const aadhaar = cleanAadhaar(body.aadhaar_no);
    if (aadhaar && !AADHAAR_RE.test(aadhaar)) {
      return { ok: false, error: "Aadhaar number must be exactly 12 digits." };
    }
    updates.aadhaar_no = aadhaar;
  }
  if ("name_as_per_aadhaar" in body) {
    updates.name_as_per_aadhaar = cleanText(body.name_as_per_aadhaar, 120);
  }
  if ("caste" in body) updates.caste = cleanText(body.caste, 60);
  if ("religion" in body) updates.religion = cleanText(body.religion, 40);
  if ("bank_account_holder" in body) {
    updates.bank_account_holder = cleanText(body.bank_account_holder, 120);
  }
  if ("bank_account_no" in body) {
    const acc = String(body.bank_account_no ?? "").replace(/\s+/g, "").trim();
    if (acc && acc.length > 34) {
      return { ok: false, error: "Bank account number must be 34 chars or fewer." };
    }
    updates.bank_account_no = acc || null;
  }
  if ("bank_ifsc" in body) {
    const ifscRes = cleanIfsc(body.bank_ifsc);
    if (!ifscRes.ok) return ifscRes;
    updates.bank_ifsc = ifscRes.data;
  }
  if ("bank_name" in body) updates.bank_name = cleanText(body.bank_name, 100);
  if ("address" in body) updates.address = cleanText(body.address, 300);

  if (Object.keys(updates).length === 0) {
    return { ok: false, error: "No valid editable fields provided." };
  }
  return { ok: true, data: updates };
}
