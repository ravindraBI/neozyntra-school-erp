import type { PlanType, SchoolSubscriptionStatus } from "@/types/super-admin";

export const PLAN_META: Record<
  PlanType,
  { label: string; className: string; defaultStudents: number }
> = {
  trial: {
    label: "Trial",
    className: "border-sky-200 bg-sky-50 text-sky-700",
    defaultStudents: 150,
  },
  starter: {
    label: "Starter",
    className: "border-slate-200 bg-slate-100 text-slate-700",
    defaultStudents: 500,
  },
  pro: {
    label: "Pro",
    className: "border-indigo-200 bg-indigo-50 text-indigo-700",
    defaultStudents: 1500,
  },
  enterprise: {
    label: "Enterprise",
    className: "border-violet-200 bg-violet-50 text-violet-700",
    defaultStudents: 5000,
  },
};

export const STATUS_META: Record<
  SchoolSubscriptionStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  active: {
    label: "Active",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dotClass: "bg-emerald-500",
  },
  trial: {
    label: "Trial",
    badgeClass: "border-sky-200 bg-sky-50 text-sky-700",
    dotClass: "bg-sky-500",
  },
  suspended: {
    label: "Suspended",
    badgeClass: "border-rose-200 bg-rose-50 text-rose-700",
    dotClass: "bg-rose-500",
  },
  expired: {
    label: "Expired",
    badgeClass: "border-red-200 bg-red-50 text-red-700",
    dotClass: "bg-red-500",
  },
};

export function getPlanMeta(plan: string) {
  return (
    PLAN_META[plan as PlanType] ?? {
      label: plan.toUpperCase(),
      className: "border-slate-200 bg-slate-100 text-slate-700",
      defaultStudents: 500,
    }
  );
}

export function getStatusMeta(status: string) {
  return (
    STATUS_META[status as SchoolSubscriptionStatus] ?? {
      label: status || "Unknown",
      badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
      dotClass: "bg-slate-400",
    }
  );
}

export function formatShortDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "Not set";
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function addDaysIso(baseDate: string, days: number): string {
  const match = baseDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const base = match
    ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : Date.now();
  const next = new Date(base + days * 86_400_000);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function sanitizeSchoolCodeInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
}

/**
 * Generates a readable 12-character strong password using Web Crypto.
 * Avoids ambiguous characters (0, O, 1, l, I) for smooth WhatsApp sharing.
 */
export function generateStrongPassword(length = 12): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "@#$%&*!";
  const all = upper + lower + digits + symbols;

  const bytes = new Uint32Array(length);
  window.crypto.getRandomValues(bytes);

  const pick = (pool: string, index: number) => pool[bytes[index] % pool.length];

  const chars = [
    pick(upper, 0),
    pick(lower, 1),
    pick(digits, 2),
    pick(symbols, 3),
  ];

  for (let i = 4; i < length; i++) {
    chars.push(pick(all, i));
  }

  // Fisher-Yates shuffle using fresh randomness
  const shuffleBytes = new Uint32Array(length);
  window.crypto.getRandomValues(shuffleBytes);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleBytes[i] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join("");
}

export interface WhatsAppCredentialsInput {
  loginUrl: string;
  schoolName: string;
  schoolCode: string;
  adminName: string;
  adminEmail: string;
  temporaryPassword: string;
  validUntil: string;
}

export function buildWhatsAppOnboardingMessage(
  info: WhatsAppCredentialsInput
): string {
  return [
    `Welcome to *NeoZyntra School ERP*!`,
    ``,
    `Your school workspace is ready:`,
    `*School:* ${info.schoolName}`,
    `*School Code:* ${info.schoolCode}`,
    `*Valid Until:* ${formatShortDate(info.validUntil)}`,
    ``,
    `*Admin Login Details:*`,
    `URL: ${info.loginUrl}`,
    `Email: ${info.adminEmail}`,
    `Temporary Password: ${info.temporaryPassword}`,
    ``,
    `Please sign in and change your password after your first login. Need help? Reply to this message.`,
  ].join("\n");
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    window.isSecureContext
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
