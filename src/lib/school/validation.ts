import { isValidIsoDate } from "@/lib/super-admin/validation";
import {
  normalizeGradingScale,
  type GradingScaleTier,
} from "@/lib/exams/grading";
import {
  normalizeHallTicketConfig,
  type HallTicketConfig,
} from "@/types/exams";
import {
  normalizeFeePolicyConfig,
  type FeePolicyConfig,
} from "@/types/fees";
import {
  ALL_WEEKDAYS,
  type WeekdayShort,
} from "@/lib/school/working-days";
import {
  normalizeUiPreferences,
  normalizeWhatsAppTemplates,
  type UiPreferences,
  type WhatsAppTemplates,
} from "@/types/preferences";

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;
const PREFIX_RE = /^[A-Z0-9][A-Z0-9_-]{0,11}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const FORBIDDEN_SCHOOL_BILLING_KEYS = [
  "plan_type",
  "max_students",
  "subscription_status",
  "valid_until",
  "school_code",
] as const;

export interface SchoolSettingsUpdateInput {
  schoolUpdates: {
    name?: string;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
  };
  settingsUpdates: {
    tagline?: string | null;
    school_start_time?: string;
    school_end_time?: string;
    receipt_prefix?: string;
    tc_prefix?: string;
    ui_preferences?: UiPreferences;
    whatsapp_templates?: WhatsAppTemplates;
    fee_config?: FeePolicyConfig;
    grading_scale?: GradingScaleTier[];
    hall_ticket_config?: HallTicketConfig;
    udise_code?: string | null;
    short_name?: string | null;
    working_days?: WeekdayShort[];
    campus_lat?: number | null;
    campus_lng?: number | null;
    attendance_radius_meters?: number;
  };
}

export interface CreateSessionInput {
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
}

export interface UpdateSessionInput {
  name?: string;
  start_date?: string;
  end_date?: string;
  is_current?: boolean;
}

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export function normalizeTimeValue(value: string): string | null {
  const match = value.trim().match(TIME_RE);
  if (!match) return null;
  const [, hh, mm, ss] = match;
  return `${hh}:${mm}:${ss ?? "00"}`;
}

export function formatTimeInput(value: string | null | undefined): string {
  if (!value) return "08:00";
  const match = value.match(/^(\d{2}:\d{2})/);
  return match ? match[1] : "08:00";
}

export function validateSchoolSettingsPatch(
  raw: unknown
): Result<SchoolSettingsUpdateInput> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }

  const body = raw as Record<string, unknown>;

  // Explicitly block billing/tenant identity fields from self-modification.
  for (const key of FORBIDDEN_SCHOOL_BILLING_KEYS) {
    if (key in body) {
      return {
        ok: false,
        error: `Field "${key}" can only be modified by an EduZyntra Super Admin.`,
      };
    }
  }

  const schoolUpdates: SchoolSettingsUpdateInput["schoolUpdates"] = {};
  const settingsUpdates: SchoolSettingsUpdateInput["settingsUpdates"] = {};

  if ("name" in body && body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2 || name.length > 120) {
      return {
        ok: false,
        error: "School name must be between 2 and 120 characters.",
      };
    }
    schoolUpdates.name = name;
  }

  if ("phone" in body) {
    if (body.phone === null || body.phone === "") {
      schoolUpdates.phone = null;
    } else {
      const phone = String(body.phone).trim();
      if (phone.length > 25) {
        return { ok: false, error: "Phone number is too long (max 25 chars)." };
      }
      schoolUpdates.phone = phone || null;
    }
  }

  if ("email" in body) {
    if (body.email === null || body.email === "") {
      schoolUpdates.email = null;
    } else {
      const email = String(body.email).trim().slice(0, 160);
      if (email && !EMAIL_RE.test(email)) {
        return { ok: false, error: "Please enter a valid school email address." };
      }
      schoolUpdates.email = email || null;
    }
  }

  if ("tagline" in body) {
    const tagline = String(body.tagline ?? "").trim().slice(0, 160);
    settingsUpdates.tagline = tagline || null;
  }

  if ("ui_preferences" in body && body.ui_preferences !== undefined) {
    settingsUpdates.ui_preferences = normalizeUiPreferences(body.ui_preferences);
  } else if ("theme_config" in body && body.theme_config !== undefined) {
    settingsUpdates.ui_preferences = normalizeUiPreferences(body.theme_config);
  }

  if ("whatsapp_templates" in body && body.whatsapp_templates !== undefined) {
    settingsUpdates.whatsapp_templates = normalizeWhatsAppTemplates(
      body.whatsapp_templates
    );
  }

  if ("fee_config" in body && body.fee_config !== undefined) {
    settingsUpdates.fee_config = normalizeFeePolicyConfig(body.fee_config);
  }

  if ("grading_scale" in body && body.grading_scale !== undefined) {
    if (!Array.isArray(body.grading_scale) || body.grading_scale.length === 0) {
      return {
        ok: false,
        error: "Grading scale must contain at least one grade tier.",
      };
    }
    const normalized = normalizeGradingScale(body.grading_scale);
    if (normalized.length === 0) {
      return { ok: false, error: "Invalid grading scale tiers provided." };
    }
    settingsUpdates.grading_scale = normalized;
  }

  if ("hall_ticket_config" in body && body.hall_ticket_config !== undefined) {
    settingsUpdates.hall_ticket_config = normalizeHallTicketConfig(
      body.hall_ticket_config
    );
  }

  if ("udise_code" in body) {
    const rawUdise = String(body.udise_code ?? "").trim().toUpperCase().slice(0, 20);
    if (rawUdise && !/^[A-Z0-9-]{4,20}$/.test(rawUdise)) {
      return {
        ok: false,
        error: "UDISE Code must be 4-20 alphanumeric characters (letters, digits, or '-').",
      };
    }
    settingsUpdates.udise_code = rawUdise || null;
  }

  if ("short_name" in body) {
    const rawShort = String(body.short_name ?? "").trim().slice(0, 30);
    settingsUpdates.short_name = rawShort || null;
  }

  if ("campus_lat" in body) {
    if (body.campus_lat === null || body.campus_lat === "") {
      settingsUpdates.campus_lat = null;
    } else {
      const lat = Number(body.campus_lat);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
        return {
          ok: false,
          error: "Campus latitude must be a valid number between -90 and 90.",
        };
      }
      settingsUpdates.campus_lat = Math.round(lat * 1e7) / 1e7;
    }
  }

  if ("campus_lng" in body) {
    if (body.campus_lng === null || body.campus_lng === "") {
      settingsUpdates.campus_lng = null;
    } else {
      const lng = Number(body.campus_lng);
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
        return {
          ok: false,
          error: "Campus longitude must be a valid number between -180 and 180.",
        };
      }
      settingsUpdates.campus_lng = Math.round(lng * 1e7) / 1e7;
    }
  }

  if ("attendance_radius_meters" in body && body.attendance_radius_meters !== undefined) {
    const radius = Math.round(Number(body.attendance_radius_meters));
    if (!Number.isFinite(radius) || radius < 50 || radius > 1000) {
      return {
        ok: false,
        error: "Attendance geofence radius must be between 50 and 1000 meters.",
      };
    }
    settingsUpdates.attendance_radius_meters = radius;
  }

  if ("working_days" in body && body.working_days !== undefined) {
    if (!Array.isArray(body.working_days)) {
      return {
        ok: false,
        error: "Working days must be an array of weekday names (e.g., Mon–Sat).",
      };
    }
    const validSet = new Set<string>(ALL_WEEKDAYS.map((d) => d.toLowerCase()));
    const picked = new Set<WeekdayShort>();
    for (const item of body.working_days) {
      const k = String(item ?? "").trim().toLowerCase().slice(0, 3);
      if (validSet.has(k)) {
        const canonical = ALL_WEEKDAYS.find((d) => d.toLowerCase() === k);
        if (canonical) picked.add(canonical);
      }
    }
    if (picked.size === 0) {
      return {
        ok: false,
        error: "Select at least one working day for the school week.",
      };
    }
    settingsUpdates.working_days = ALL_WEEKDAYS.filter((d) => picked.has(d));
  }

  if ("address" in body) {
    if (body.address === null || body.address === "") {
      schoolUpdates.address = null;
    } else {
      const address = String(body.address).trim();
      if (address.length > 300) {
        return { ok: false, error: "Address is too long (max 300 chars)." };
      }
      schoolUpdates.address = address || null;
    }
  }

  if ("school_start_time" in body && body.school_start_time !== undefined) {
    const normalized = normalizeTimeValue(String(body.school_start_time));
    if (!normalized) {
      return {
        ok: false,
        error: "School start time must be in HH:MM format.",
      };
    }
    settingsUpdates.school_start_time = normalized;
  }

  if ("school_end_time" in body && body.school_end_time !== undefined) {
    const normalized = normalizeTimeValue(String(body.school_end_time));
    if (!normalized) {
      return {
        ok: false,
        error: "School end time must be in HH:MM format.",
      };
    }
    settingsUpdates.school_end_time = normalized;
  }

  if (
    settingsUpdates.school_start_time &&
    settingsUpdates.school_end_time &&
    settingsUpdates.school_end_time <= settingsUpdates.school_start_time
  ) {
    return {
      ok: false,
      error: "School end time must be after start time.",
    };
  }

  if ("receipt_prefix" in body && body.receipt_prefix !== undefined) {
    const prefix = String(body.receipt_prefix).trim().toUpperCase();
    if (!PREFIX_RE.test(prefix)) {
      return {
        ok: false,
        error:
          "Receipt prefix must be 1-12 chars (A-Z, 0-9, '-' or '_').",
      };
    }
    settingsUpdates.receipt_prefix = prefix;
  }

  if ("tc_prefix" in body && body.tc_prefix !== undefined) {
    const prefix = String(body.tc_prefix).trim().toUpperCase();
    if (!PREFIX_RE.test(prefix)) {
      return {
        ok: false,
        error: "TC prefix must be 1-12 chars (A-Z, 0-9, '-' or '_').",
      };
    }
    settingsUpdates.tc_prefix = prefix;
  }

  if (
    Object.keys(schoolUpdates).length === 0 &&
    Object.keys(settingsUpdates).length === 0
  ) {
    return { ok: false, error: "No valid settings fields provided." };
  }

  return { ok: true, data: { schoolUpdates, settingsUpdates } };
}

export function validateCreateSessionPayload(
  raw: unknown
): Result<CreateSessionInput> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const name = String(body.name ?? "").trim();
  const startDate = String(body.start_date ?? "").trim();
  const endDate = String(body.end_date ?? "").trim();
  const isCurrent = Boolean(body.is_current);

  if (name.length < 4 || name.length > 30) {
    return {
      ok: false,
      error: "Session name must be between 4 and 30 characters (e.g., 2027-2028).",
    };
  }
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
    return {
      ok: false,
      error: "Start and end dates must be valid YYYY-MM-DD dates.",
    };
  }
  if (endDate <= startDate) {
    return {
      ok: false,
      error: "Session end date must be after start date.",
    };
  }

  return {
    ok: true,
    data: {
      name,
      start_date: startDate,
      end_date: endDate,
      is_current: isCurrent,
    },
  };
}

export function validateUpdateSessionPayload(
  raw: unknown
): Result<UpdateSessionInput> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const updates: UpdateSessionInput = {};

  if ("name" in body && body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 4 || name.length > 30) {
      return {
        ok: false,
        error: "Session name must be between 4 and 30 characters.",
      };
    }
    updates.name = name;
  }

  if ("start_date" in body && body.start_date !== undefined) {
    const startDate = String(body.start_date).trim();
    if (!isValidIsoDate(startDate)) {
      return { ok: false, error: "Start date must be a valid YYYY-MM-DD date." };
    }
    updates.start_date = startDate;
  }

  if ("end_date" in body && body.end_date !== undefined) {
    const endDate = String(body.end_date).trim();
    if (!isValidIsoDate(endDate)) {
      return { ok: false, error: "End date must be a valid YYYY-MM-DD date." };
    }
    updates.end_date = endDate;
  }

  if ("is_current" in body && body.is_current !== undefined) {
    if (typeof body.is_current !== "boolean") {
      return { ok: false, error: "is_current must be a boolean." };
    }
    updates.is_current = body.is_current;
  }

  if (Object.keys(updates).length === 0) {
    return { ok: false, error: "No valid session fields provided." };
  }

  return { ok: true, data: updates };
}

/**
 * Inspects file magic bytes to verify PNG, JPEG, or WEBP image format.
 */
export function detectImageFormat(
  bytes: Uint8Array
): { ext: "png" | "jpg" | "webp"; mime: "image/png" | "image/jpeg" | "image/webp" } | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }

  // WEBP: "RIFF" .... "WEBP"
  const riff =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;
  const webp =
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  if (riff && webp) {
    return { ext: "webp", mime: "image/webp" };
  }

  return null;
}
