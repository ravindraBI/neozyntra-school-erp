import { normalizeIndianPhone } from "@/lib/school/academics-validation";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import { isStudentStatus, type StudentStatus } from "@/types/students";

const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;
const AADHAAR_RE = /^\d{12}$/;

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface AdmissionInput {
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
  };
  enrollmentUpdates: {
    hasChanges: boolean;
    academic_session_id?: string;
    class_id?: string;
    roll_no?: string | null;
  };
}

export function cleanAadhaar(raw: unknown): string | null {
  const digits = String(raw ?? "").replace(/\s+/g, "").trim();
  return digits || null;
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

  const samagra_id = String(body.samagra_id ?? "").trim() || null;
  if (samagra_id && samagra_id.length > 25) {
    return { ok: false, error: "Samagra ID must be 25 characters or fewer." };
  }

  const gender = String(body.gender ?? "").trim() || null;
  const category = String(body.category ?? "").trim() || "General";
  const address = String(body.address ?? "").trim() || null;
  if (address && address.length > 300) {
    return { ok: false, error: "Address must be 300 characters or fewer." };
  }

  const roll_no = String(body.roll_no ?? "").trim() || null;
  if (roll_no && roll_no.length > 20) {
    return { ok: false, error: "Roll number must be 20 characters or fewer." };
  }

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
    studentUpdates.gender = String(body.gender ?? "").trim() || null;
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
    studentUpdates.mother_name = String(body.mother_name ?? "").trim() || null;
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
    studentUpdates.category = String(body.category ?? "").trim() || "General";
  }

  if ("aadhaar_no" in body) {
    const aadhaar = cleanAadhaar(body.aadhaar_no);
    if (aadhaar && !AADHAAR_RE.test(aadhaar)) {
      return { ok: false, error: "Aadhaar number must be exactly 12 digits." };
    }
    studentUpdates.aadhaar_no = aadhaar;
  }

  if ("samagra_id" in body) {
    studentUpdates.samagra_id = String(body.samagra_id ?? "").trim() || null;
  }

  if ("address" in body) {
    studentUpdates.address = String(body.address ?? "").trim() || null;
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
    enrollmentUpdates.roll_no = String(body.roll_no ?? "").trim() || null;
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
