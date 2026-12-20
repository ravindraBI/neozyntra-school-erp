import {
  isPlanType,
  isSchoolSubscriptionStatus,
  type OnboardSchoolPayload,
  type UpdateSchoolPayload,
} from "@/types/super-admin";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SCHOOL_CODE_RE = /^[A-Z0-9]+$/;

export function isValidUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function normalizeSchoolCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function diffDaysFromToday(
  targetDate: string,
  todayDate: string
): number {
  const [ty, tm, td] = targetDate.slice(0, 10).split("-").map(Number);
  const [cy, cm, cd] = todayDate.slice(0, 10).split("-").map(Number);
  const targetMs = Date.UTC(ty, tm - 1, td);
  const todayMs = Date.UTC(cy, cm - 1, cd);
  return Math.round((targetMs - todayMs) / 86_400_000);
}

type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function validateOnboardSchoolPayload(
  raw: unknown
): ValidationResult<OnboardSchoolPayload> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }

  const body = raw as Record<string, unknown>;

  const schoolName = String(body.schoolName ?? "").trim();
  if (schoolName.length < 2 || schoolName.length > 120) {
    return {
      ok: false,
      error: "School name must be between 2 and 120 characters.",
    };
  }

  const rawSchoolCode = String(body.schoolCode ?? "").trim().toUpperCase();
  if (!rawSchoolCode) {
    return { ok: false, error: "School code is required." };
  }
  if (!SCHOOL_CODE_RE.test(rawSchoolCode)) {
    return {
      ok: false,
      error:
        "School code must contain only uppercase letters and numbers (no spaces or symbols).",
    };
  }
  if (rawSchoolCode.length < 2 || rawSchoolCode.length > 20) {
    return {
      ok: false,
      error: "School code must be between 2 and 20 characters.",
    };
  }

  const phone = String(body.phone ?? "").trim();
  if (phone.length > 25) {
    return { ok: false, error: "Phone number is too long (max 25 chars)." };
  }

  const address = String(body.address ?? "").trim();
  if (address.length > 300) {
    return { ok: false, error: "Address is too long (max 300 chars)." };
  }

  const planType = body.planType;
  if (!isPlanType(planType)) {
    return {
      ok: false,
      error: "Plan type must be one of: trial, starter, pro, enterprise.",
    };
  }

  const maxStudentsRaw = Number(body.maxStudents);
  if (
    !Number.isInteger(maxStudentsRaw) ||
    maxStudentsRaw < 1 ||
    maxStudentsRaw > 100_000
  ) {
    return {
      ok: false,
      error: "Max students must be a whole number between 1 and 100,000.",
    };
  }

  const validUntil = String(body.validUntil ?? "").trim();
  if (!isValidIsoDate(validUntil)) {
    return {
      ok: false,
      error: "Valid until date must be a valid YYYY-MM-DD date.",
    };
  }

  const sessionName = String(body.sessionName ?? "2026-2027").trim() || "2026-2027";
  if (sessionName.length < 4 || sessionName.length > 30) {
    return {
      ok: false,
      error: "Academic session name must be between 4 and 30 characters.",
    };
  }

  const sessionStartDate = String(body.sessionStartDate ?? "").trim();
  const sessionEndDate = String(body.sessionEndDate ?? "").trim();
  if (!isValidIsoDate(sessionStartDate) || !isValidIsoDate(sessionEndDate)) {
    return {
      ok: false,
      error: "Session start and end dates must be valid YYYY-MM-DD dates.",
    };
  }
  if (sessionEndDate <= sessionStartDate) {
    return {
      ok: false,
      error: "Session end date must be after the session start date.",
    };
  }

  const adminName = String(body.adminName ?? "").trim();
  if (adminName.length < 2 || adminName.length > 100) {
    return {
      ok: false,
      error: "Admin name must be between 2 and 100 characters.",
    };
  }

  const adminEmail = String(body.adminEmail ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(adminEmail) || adminEmail.length > 160) {
    return { ok: false, error: "Please provide a valid admin email address." };
  }

  const adminPassword = String(body.adminPassword ?? "");
  if (adminPassword.length < 8 || adminPassword.length > 128) {
    return {
      ok: false,
      error: "Admin password must be between 8 and 128 characters.",
    };
  }

  return {
    ok: true,
    data: {
      schoolName,
      schoolCode: rawSchoolCode,
      phone: phone || undefined,
      address: address || undefined,
      planType,
      maxStudents: maxStudentsRaw,
      validUntil,
      sessionName,
      sessionStartDate,
      sessionEndDate,
      adminName,
      adminEmail,
      adminPassword,
    },
  };
}

export function validateUpdateSchoolPayload(
  raw: unknown
): ValidationResult<UpdateSchoolPayload> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }

  const body = raw as Record<string, unknown>;
  const updates: UpdateSchoolPayload = {};

  if ("name" in body && body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2 || name.length > 120) {
      return {
        ok: false,
        error: "School name must be between 2 and 120 characters.",
      };
    }
    updates.name = name;
  }

  if ("phone" in body) {
    if (body.phone === null || body.phone === "") {
      updates.phone = null;
    } else {
      const phone = String(body.phone).trim();
      if (phone.length > 25) {
        return { ok: false, error: "Phone number is too long (max 25 chars)." };
      }
      updates.phone = phone || null;
    }
  }

  if ("address" in body) {
    if (body.address === null || body.address === "") {
      updates.address = null;
    } else {
      const address = String(body.address).trim();
      if (address.length > 300) {
        return { ok: false, error: "Address is too long (max 300 chars)." };
      }
      updates.address = address || null;
    }
  }

  if ("plan_type" in body && body.plan_type !== undefined) {
    if (!isPlanType(body.plan_type)) {
      return {
        ok: false,
        error: "Plan type must be one of: trial, starter, pro, enterprise.",
      };
    }
    updates.plan_type = body.plan_type;
  }

  if ("subscription_status" in body && body.subscription_status !== undefined) {
    if (!isSchoolSubscriptionStatus(body.subscription_status)) {
      return {
        ok: false,
        error:
          "Subscription status must be one of: active, trial, suspended, expired.",
      };
    }
    updates.subscription_status = body.subscription_status;
  }

  if ("max_students" in body && body.max_students !== undefined) {
    const maxStudents = Number(body.max_students);
    if (
      !Number.isInteger(maxStudents) ||
      maxStudents < 1 ||
      maxStudents > 100_000
    ) {
      return {
        ok: false,
        error: "Max students must be a whole number between 1 and 100,000.",
      };
    }
    updates.max_students = maxStudents;
  }

  if ("valid_until" in body && body.valid_until !== undefined) {
    const validUntil = String(body.valid_until).trim();
    if (!isValidIsoDate(validUntil)) {
      return {
        ok: false,
        error: "Valid until must be a valid YYYY-MM-DD date.",
      };
    }
    updates.valid_until = validUntil;
  }

  if (Object.keys(updates).length === 0) {
    return {
      ok: false,
      error: "No valid fields were provided to update.",
    };
  }

  return { ok: true, data: updates };
}

export function validateResetPasswordPayload(
  raw: unknown
): ValidationResult<{ userId: string; newPassword: string }> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }

  const body = raw as Record<string, unknown>;
  const userId = String(body.userId ?? "").trim();
  const newPassword = String(body.newPassword ?? "");

  if (!isValidUuid(userId)) {
    return { ok: false, error: "Valid userId is required." };
  }

  if (newPassword.length < 8 || newPassword.length > 128) {
    return {
      ok: false,
      error: "New password must be between 8 and 128 characters.",
    };
  }

  return { ok: true, data: { userId, newPassword } };
}
