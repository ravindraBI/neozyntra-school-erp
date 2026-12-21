export type ThemeMode = "light" | "dark" | "system";
export type AccentPreset = "indigo" | "blue" | "emerald" | "rose" | "slate";
export type UiDensity = "comfortable" | "compact";

export interface AcademicDocumentRules {
  admission_prefix: string;
  min_attendance_pct: number;
  working_days: "mon_sat" | "mon_fri";
  fee_due_day: number;
}

export interface UiPreferences {
  theme: ThemeMode;
  accent: AccentPreset;
  density: UiDensity;
  rules?: AcademicDocumentRules;
}

export interface WhatsAppTemplates {
  fee_reminder: string;
  absentee_alert: string;
  exam_result: string;
  ptm_slot_pass: string;
}

export const DEFAULT_ACADEMIC_RULES: AcademicDocumentRules = {
  admission_prefix: "ADM",
  min_attendance_pct: 75,
  working_days: "mon_sat",
  fee_due_day: 10,
};

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  theme: "light",
  accent: "indigo",
  density: "comfortable",
  rules: DEFAULT_ACADEMIC_RULES,
};

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplates = {
  fee_reminder:
    "Namaste, Greetings from {school_name}. This is a gentle reminder that fee balance of ₹{amount} is pending for {student_name} ({class_name}) as of {date}. Kindly arrange payment at the earliest. Thank you.",
  absentee_alert:
    "Namaste, This is to inform you from {school_name} that your ward {student_name} ({class_name}) is marked ABSENT today ({date}). Please contact the school office in case of any leave update.",
  exam_result:
    "Namaste, Greetings from {school_name}. Exam result for {student_name} ({class_name}) has been published on {date}. Please collect or review the report card from the school portal / office.",
  ptm_slot_pass:
    "📅 PTM Slot Pass — {school_name}\nStudent: {student_name} ({class_name})\nDate & Slot: {date}\nPlease arrive 5 minutes prior to your scheduled time.",
};

export const ACCENT_SWATCHES: {
  id: AccentPreset;
  label: string;
  swatch: string;
  ring: string;
}[] = [
  { id: "indigo", label: "Indigo", swatch: "#4F46E5", ring: "ring-indigo-400" },
  { id: "blue", label: "Royal Blue", swatch: "#2563EB", ring: "ring-blue-400" },
  { id: "emerald", label: "Emerald", swatch: "#059669", ring: "ring-emerald-400" },
  { id: "rose", label: "Rose", swatch: "#E11D48", ring: "ring-rose-400" },
  { id: "slate", label: "Obsidian Slate", swatch: "#334155", ring: "ring-slate-400" },
];

export const UI_PREFS_STORAGE_KEY = "nz_ui_prefs_v1";

export function normalizeUiPreferences(raw: unknown): UiPreferences {
  const src =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const theme: ThemeMode =
    src.theme === "dark" || src.theme === "system" || src.theme === "light"
      ? src.theme
      : "light";
  const accent: AccentPreset =
    src.accent === "blue" ||
    src.accent === "emerald" ||
    src.accent === "rose" ||
    src.accent === "slate" ||
    src.accent === "indigo"
      ? src.accent
      : "indigo";
  const density: UiDensity =
    src.density === "compact" ? "compact" : "comfortable";

  const rawRules =
    src.rules && typeof src.rules === "object"
      ? (src.rules as Record<string, unknown>)
      : {};
  const admissionPrefix =
    String(rawRules.admission_prefix ?? DEFAULT_ACADEMIC_RULES.admission_prefix)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "")
      .slice(0, 12) || "ADM";
  const minAttendance = Math.min(
    100,
    Math.max(30, Math.round(Number(rawRules.min_attendance_pct) || 75))
  );
  const workingDays: "mon_sat" | "mon_fri" =
    rawRules.working_days === "mon_fri" ? "mon_fri" : "mon_sat";
  const feeDueDay = Math.min(
    28,
    Math.max(1, Math.round(Number(rawRules.fee_due_day) || 10))
  );

  return {
    theme,
    accent,
    density,
    rules: {
      admission_prefix: admissionPrefix,
      min_attendance_pct: minAttendance,
      working_days: workingDays,
      fee_due_day: feeDueDay,
    },
  };
}

export function normalizeWhatsAppTemplates(raw: unknown): WhatsAppTemplates {
  const src =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    fee_reminder:
      typeof src.fee_reminder === "string" && src.fee_reminder.trim()
        ? src.fee_reminder.slice(0, 800)
        : DEFAULT_WHATSAPP_TEMPLATES.fee_reminder,
    absentee_alert:
      typeof src.absentee_alert === "string" && src.absentee_alert.trim()
        ? src.absentee_alert.slice(0, 800)
        : DEFAULT_WHATSAPP_TEMPLATES.absentee_alert,
    exam_result:
      typeof src.exam_result === "string" && src.exam_result.trim()
        ? src.exam_result.slice(0, 800)
        : DEFAULT_WHATSAPP_TEMPLATES.exam_result,
    ptm_slot_pass:
      typeof src.ptm_slot_pass === "string" && src.ptm_slot_pass.trim()
        ? src.ptm_slot_pass.slice(0, 800)
        : DEFAULT_WHATSAPP_TEMPLATES.ptm_slot_pass,
  };
}
