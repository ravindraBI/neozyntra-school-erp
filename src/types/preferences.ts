export type ThemeMode = "light" | "dark" | "system";
export type AccentPreset =
  | "indigo"
  | "blue"
  | "emerald"
  | "teal"
  | "rose"
  | "amber"
  | "slate";
export type ColorVibrancy = "vibrant" | "minimal";
export type SidebarTheme = "match" | "dark";
export type AppFontFamily =
  | "inter"
  | "plus-jakarta-sans"
  | "poppins"
  | "dm-sans"
  | "system";
export type UiDensity = "comfortable" | "compact";
export type CardStyle = "elevated" | "flat";

export interface AcademicDocumentRules {
  admission_prefix: string;
  min_attendance_pct: number;
  working_days: "mon_sat" | "mon_fri";
  fee_due_day: number;
}

export interface UiPreferences {
  theme: ThemeMode;
  accent: AccentPreset;
  vibrancy: ColorVibrancy;
  sidebarTheme: SidebarTheme;
  fontFamily: AppFontFamily;
  density: UiDensity;
  cardStyle: CardStyle;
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
  vibrancy: "vibrant",
  sidebarTheme: "match",
  fontFamily: "inter",
  density: "comfortable",
  cardStyle: "elevated",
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

export interface AccentSwatchMeta {
  id: AccentPreset;
  label: string;
  swatch: string;
  hover: string;
  fg: string;
  softLight: string;
  softDark: string;
  textLight: string;
  textDark: string;
  darkSwatch: string;
  darkHover: string;
  darkFg: string;
  ring: string;
}

export const ACCENT_SWATCHES: AccentSwatchMeta[] = [
  {
    id: "indigo",
    label: "Indigo",
    swatch: "#4F46E5",
    hover: "#4338CA",
    fg: "#FFFFFF",
    softLight: "#EEF2FF",
    softDark: "rgba(99, 102, 241, 0.16)",
    textLight: "#4338CA",
    textDark: "#A5B4FC",
    darkSwatch: "#6366F1",
    darkHover: "#4F46E5",
    darkFg: "#FFFFFF",
    ring: "ring-indigo-400",
  },
  {
    id: "blue",
    label: "Royal Blue",
    swatch: "#2563EB",
    hover: "#1D4ED8",
    fg: "#FFFFFF",
    softLight: "#EFF6FF",
    softDark: "rgba(59, 130, 246, 0.16)",
    textLight: "#1D4ED8",
    textDark: "#93C5FD",
    darkSwatch: "#3B82F6",
    darkHover: "#2563EB",
    darkFg: "#FFFFFF",
    ring: "ring-blue-400",
  },
  {
    id: "emerald",
    label: "Emerald",
    swatch: "#059669",
    hover: "#047857",
    fg: "#FFFFFF",
    softLight: "#ECFDF5",
    softDark: "rgba(16, 185, 129, 0.16)",
    textLight: "#047857",
    textDark: "#6EE7B7",
    darkSwatch: "#10B981",
    darkHover: "#059669",
    darkFg: "#052E16",
    ring: "ring-emerald-400",
  },
  {
    id: "teal",
    label: "Teal",
    swatch: "#0D9488",
    hover: "#0F766E",
    fg: "#FFFFFF",
    softLight: "#F0FDFA",
    softDark: "rgba(20, 184, 166, 0.16)",
    textLight: "#0F766E",
    textDark: "#5EEAD4",
    darkSwatch: "#14B8A6",
    darkHover: "#0D9488",
    darkFg: "#042F2E",
    ring: "ring-teal-400",
  },
  {
    id: "rose",
    label: "Rose",
    swatch: "#E11D48",
    hover: "#BE123C",
    fg: "#FFFFFF",
    softLight: "#FFF1F2",
    softDark: "rgba(244, 63, 94, 0.16)",
    textLight: "#BE123C",
    textDark: "#FDA4AF",
    darkSwatch: "#F43F5E",
    darkHover: "#E11D48",
    darkFg: "#FFFFFF",
    ring: "ring-rose-400",
  },
  {
    id: "amber",
    label: "Amber",
    swatch: "#D97706",
    hover: "#B45309",
    fg: "#FFFFFF",
    softLight: "#FFFBEB",
    softDark: "rgba(245, 158, 11, 0.16)",
    textLight: "#B45309",
    textDark: "#FCD34D",
    darkSwatch: "#F59E0B",
    darkHover: "#D97706",
    darkFg: "#1C1917",
    ring: "ring-amber-400",
  },
  {
    id: "slate",
    label: "Obsidian Monochrome",
    swatch: "#171717",
    hover: "#262626",
    fg: "#FFFFFF",
    softLight: "#EEF2F6",
    softDark: "rgba(255, 255, 255, 0.10)",
    textLight: "#171717",
    textDark: "#F5F5F5",
    darkSwatch: "#F5F5F5",
    darkHover: "#E5E5E5",
    darkFg: "#0A0A0A",
    ring: "ring-slate-400",
  },
];

export const FONT_OPTIONS: {
  id: AppFontFamily;
  label: string;
  sample: string;
  cssVar: string;
}[] = [
  {
    id: "inter",
    label: "Inter",
    sample: "Crisp neutral SaaS default",
    cssVar: "var(--font-inter), ui-sans-serif, system-ui, sans-serif",
  },
  {
    id: "plus-jakarta-sans",
    label: "Plus Jakarta Sans",
    sample: "Modern geometric warmth",
    cssVar:
      "var(--font-plus-jakarta), ui-sans-serif, system-ui, sans-serif",
  },
  {
    id: "poppins",
    label: "Poppins",
    sample: "Friendly rounded clarity",
    cssVar: "var(--font-poppins), ui-sans-serif, system-ui, sans-serif",
  },
  {
    id: "dm-sans",
    label: "DM Sans",
    sample: "Compact executive legibility",
    cssVar: "var(--font-dm-sans), ui-sans-serif, system-ui, sans-serif",
  },
  {
    id: "system",
    label: "System Clean",
    sample: "Native OS UI font",
    cssVar:
      "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
];

export function getAccentMeta(accent: AccentPreset): AccentSwatchMeta {
  return (
    ACCENT_SWATCHES.find((s) => s.id === accent) ?? ACCENT_SWATCHES[0]
  );
}

export function getFontCssValue(font: AppFontFamily): string {
  return (
    FONT_OPTIONS.find((f) => f.id === font)?.cssVar ?? FONT_OPTIONS[0].cssVar
  );
}

export const UI_PREFS_STORAGE_KEY = "nz_ui_prefs_v1";
export const SIDEBAR_COLLAPSED_STORAGE_KEY = "nz_sidebar_collapsed_v1";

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
    src.accent === "teal" ||
    src.accent === "rose" ||
    src.accent === "amber" ||
    src.accent === "slate" ||
    src.accent === "indigo"
      ? src.accent
      : "indigo";
  const vibrancy: ColorVibrancy =
    src.vibrancy === "minimal" ? "minimal" : "vibrant";
  const sidebarTheme: SidebarTheme =
    src.sidebarTheme === "dark" ? "dark" : "match";
  const fontFamily: AppFontFamily =
    src.fontFamily === "plus-jakarta-sans" ||
    src.fontFamily === "poppins" ||
    src.fontFamily === "dm-sans" ||
    src.fontFamily === "system" ||
    src.fontFamily === "inter"
      ? src.fontFamily
      : "inter";
  const density: UiDensity =
    src.density === "compact" ? "compact" : "comfortable";
  const cardStyle: CardStyle = src.cardStyle === "flat" ? "flat" : "elevated";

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
    vibrancy,
    sidebarTheme,
    fontFamily,
    density,
    cardStyle,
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
