import type { PlanType } from "@/types/super-admin";

export const DEFAULT_APK_DOWNLOAD_URL =
  "https://github.com/ravindraBI/neozyntra-school-releases/releases/download/v1.0.0/NeoZyntra-School-v1.0.apk";

export const DOWNLOAD_PAGE_URL = "https://neozyntra-school-erp.vercel.app/download";

export interface PlanCatalogItem {
  key: PlanType;
  name: string;
  price_yearly: number;
  max_students: number;
  max_teachers: number;
  badge: string;
  features: string[];
}

export interface ChangelogEntry {
  version: string;
  date: string;
  items: string[];
}

export interface PlatformSettings {
  id: string;
  brand_name: string;
  company_name: string;
  tagline: string;
  app_version: string;
  apk_version: string;
  apk_download_url: string;
  support_whatsapp: string;
  support_phone: string;
  support_email: string;
  website_url: string;
  office_address: string;
  announcement_banner: string;
  announcement_active: boolean;
  changelog: ChangelogEntry[];
  plan_catalog: PlanCatalogItem[];
  updated_at: string | null;
}

export const PAYMENT_MODES = [
  "upi",
  "bank_transfer",
  "cash",
  "cheque",
  "card",
  "online",
  "other",
] as const;

export type PlatformPaymentMode = (typeof PAYMENT_MODES)[number];

export interface PlatformPaymentRecord {
  id: string;
  school_id: string;
  school_name: string;
  school_code: string;
  plan_name: string;
  amount: number;
  payment_mode: string;
  reference_no: string | null;
  valid_from: string | null;
  valid_until: string;
  notes: string | null;
  recorded_by: string | null;
  created_at: string;
}

export interface PlatformPaymentsResponse {
  payments: PlatformPaymentRecord[];
  summary: {
    thisMonthTotal: number;
    allTimeTotal: number;
    totalCount: number;
  };
}

export interface PlatformAuditLogItem {
  id: string;
  school_id: string | null;
  school_name: string | null;
  school_code: string | null;
  user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  entity_type: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface PlatformLogsResponse {
  logs: PlatformAuditLogItem[];
  total: number;
  page: number;
  pageSize: number;
  availableActions: string[];
}

export const DEFAULT_PLAN_CATALOG: PlanCatalogItem[] = [
  {
    key: "trial",
    name: "Trial",
    price_yearly: 0,
    max_students: 150,
    max_teachers: 20,
    badge: "14 Days Free",
    features: [
      "Full core ERP modules",
      "Teacher & Admin mobile app",
      "Excel bulk data import",
    ],
  },
  {
    key: "starter",
    name: "Starter",
    price_yearly: 12000,
    max_students: 500,
    max_teachers: 45,
    badge: "Best for Small Schools",
    features: [
      "Fees, receipts & defaulter alerts",
      "Attendance & WhatsApp notifications",
      "Exams, report cards & ID cards",
    ],
  },
  {
    key: "pro",
    name: "Growth",
    price_yearly: 24000,
    max_students: 1500,
    max_teachers: 120,
    badge: "Most Popular",
    features: [
      "Everything in Starter",
      "Live timetable & smart substitutes",
      "Cashbook, TC studio, PTM & inventory",
    ],
  },
  {
    key: "enterprise",
    name: "Enterprise",
    price_yearly: 48000,
    max_students: 5000,
    max_teachers: 350,
    badge: "Large Campuses",
    features: [
      "Everything in Growth",
      "Priority onboarding & data migration",
      "Dedicated support & custom training",
    ],
  },
];

export const DEFAULT_CHANGELOG: ChangelogEntry[] = [
  {
    version: "v2.5",
    date: "Dec 2026",
    items: [
      "Airy light/dark UI redesign with SWR instant caching across Admin & Teacher apps.",
      "Dedicated mobile-first Teacher App with floating quick-action dock & APK distribution.",
      "Upgraded 5-tab Settings: Principal signature/stamp uploads, WhatsApp templates & Change Password.",
      "Super Admin Control Room with revenue ledger, plan catalog & dynamic platform sync.",
    ],
  },
  {
    version: "v2.4",
    date: "Dec 2026",
    items: [
      "Student Life & Conduct Hub, Support & Grievance Desk, and Assets & Inventory Hub.",
      "Parents & Guardians Directory, Notices, School Calendar, Lesson Plans, Logbook & PTM Scheduler.",
      "WYSIWYG ID Card Studio with QR codes, TC/Bonafide/Character Certificates & Daily Cashbook.",
    ],
  },
];

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  id: "default",
  brand_name: "NeoZyntra School ERP",
  company_name: "NeoZyntra Tech Solution",
  tagline: "Complete Multi-Tenant School Management System",
  app_version: "v2.5 (Production)",
  apk_version: "v1.0.0",
  apk_download_url: DEFAULT_APK_DOWNLOAD_URL,
  support_whatsapp: "",
  support_phone: "",
  support_email: "",
  website_url: "",
  office_address: "",
  announcement_banner: "",
  announcement_active: false,
  changelog: DEFAULT_CHANGELOG,
  plan_catalog: DEFAULT_PLAN_CATALOG,
  updated_at: null,
};

export function normalizePlanKey(raw: string): PlanType {
  const lower = raw.trim().toLowerCase();
  if (lower === "trial") return "trial";
  if (lower === "starter") return "starter";
  if (lower === "pro" || lower === "growth") return "pro";
  if (lower === "enterprise") return "enterprise";
  return "starter";
}

export function normalizeWhatsAppDigits(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function sanitizeHttpUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return "";
}

export function normalizePlanCatalog(raw: unknown): PlanCatalogItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_PLAN_CATALOG;
  }
  const items: PlanCatalogItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const key = normalizePlanKey(String(obj.key ?? obj.name ?? "starter"));
    const name = String(obj.name ?? key).trim().slice(0, 40) || key;
    const priceRaw = Number(obj.price_yearly);
    const maxStudentsRaw = Number(obj.max_students);
    const maxTeachersRaw = Number(obj.max_teachers);
    const features = Array.isArray(obj.features)
      ? obj.features
          .map((f) => String(f ?? "").trim())
          .filter(Boolean)
          .slice(0, 10)
      : [];
    items.push({
      key,
      name,
      price_yearly:
        Number.isFinite(priceRaw) && priceRaw >= 0 ? Math.round(priceRaw) : 0,
      max_students:
        Number.isInteger(maxStudentsRaw) && maxStudentsRaw > 0
          ? Math.min(maxStudentsRaw, 100000)
          : 500,
      max_teachers:
        Number.isInteger(maxTeachersRaw) && maxTeachersRaw > 0
          ? Math.min(maxTeachersRaw, 10000)
          : 40,
      badge: String(obj.badge ?? "").trim().slice(0, 40),
      features,
    });
  }
  return items.length > 0 ? items : DEFAULT_PLAN_CATALOG;
}

export function normalizeChangelog(raw: unknown): ChangelogEntry[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_CHANGELOG;
  }
  const entries: ChangelogEntry[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const version = String(obj.version ?? "").trim().slice(0, 30);
    const date = String(obj.date ?? "").trim().slice(0, 30);
    const items = Array.isArray(obj.items)
      ? obj.items
          .map((i) => String(i ?? "").trim())
          .filter(Boolean)
          .slice(0, 15)
      : [];
    if (version && items.length > 0) {
      entries.push({ version, date: date || "Latest", items });
    }
  }
  return entries.length > 0 ? entries : DEFAULT_CHANGELOG;
}

export function normalizePlatformSettings(raw: unknown): PlatformSettings {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_PLATFORM_SETTINGS;
  }
  const row = raw as Record<string, unknown>;
  const apkUrl = String(row.apk_download_url ?? "").trim();

  return {
    id: "default",
    brand_name:
      String(row.brand_name ?? "").trim() ||
      DEFAULT_PLATFORM_SETTINGS.brand_name,
    company_name:
      String(row.company_name ?? "").trim() ||
      DEFAULT_PLATFORM_SETTINGS.company_name,
    tagline:
      String(row.tagline ?? "").trim() || DEFAULT_PLATFORM_SETTINGS.tagline,
    app_version:
      String(row.app_version ?? "").trim() ||
      DEFAULT_PLATFORM_SETTINGS.app_version,
    apk_version:
      String(row.apk_version ?? "").trim() ||
      DEFAULT_PLATFORM_SETTINGS.apk_version,
    apk_download_url: apkUrl || DEFAULT_APK_DOWNLOAD_URL,
    support_whatsapp: String(row.support_whatsapp ?? "").trim(),
    support_phone: String(row.support_phone ?? "").trim(),
    support_email: String(row.support_email ?? "").trim(),
    website_url: String(row.website_url ?? "").trim(),
    office_address: String(row.office_address ?? "").trim(),
    announcement_banner: String(row.announcement_banner ?? "").trim(),
    announcement_active: Boolean(row.announcement_active),
    changelog: normalizeChangelog(row.changelog),
    plan_catalog: normalizePlanCatalog(row.plan_catalog),
    updated_at: row.updated_at ? String(row.updated_at) : null,
  };
}
