import { formatShortDate } from "@/components/super-admin/helpers";

export const DAY_OPTIONS = [
  { value: 1, short: "Mon", label: "Monday" },
  { value: 2, short: "Tue", label: "Tuesday" },
  { value: 3, short: "Wed", label: "Wednesday" },
  { value: 4, short: "Thu", label: "Thursday" },
  { value: 5, short: "Fri", label: "Friday" },
  { value: 6, short: "Sat", label: "Saturday" },
] as const;

export function getDayName(dayOfWeek: number): string {
  if (dayOfWeek === 0) return "Sunday";
  return DAY_OPTIONS.find((d) => d.value === dayOfWeek)?.label ?? `Day ${dayOfWeek}`;
}

export function getDayShort(dayOfWeek: number): string {
  if (dayOfWeek === 0) return "Sun";
  return DAY_OPTIONS.find((d) => d.value === dayOfWeek)?.short ?? `D${dayOfWeek}`;
}

/**
 * Returns 0 (Sun) .. 6 (Sat) from a YYYY-MM-DD calendar date in UTC.
 */
export function getDayOfWeekFromIsoDate(isoDate: string): number {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getNextWorkingDayIso(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + 1);
  if (dt.getUTCDay() === 0) {
    dt.setUTCDate(dt.getUTCDate() + 1);
  }
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function getCurrentIstTimeHHMM(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const hh = parts.find((p) => p.type === "hour")?.value ?? "00";
  const mm = parts.find((p) => p.type === "minute")?.value ?? "00";
  const normalizedHour = hh === "24" ? "00" : hh;
  return `${normalizedHour}:${mm}`;
}

export function formatTimeHHMM(timeStr: string | null | undefined): string {
  if (!timeStr) return "";
  return timeStr.slice(0, 5);
}

export function formatTime12h(timeStr: string | null | undefined): string {
  if (!timeStr) return "";
  const [hStr, mStr] = timeStr.slice(0, 5).split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr.slice(0, 5);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/**
 * Standard Indian school 8-period bell schedule with Lunch Break ordered chronologically
 * between Period 4 and Period 5 (sequential period_number 1..9).
 */
export const STANDARD_INDIAN_PERIODS = [
  {
    wing: "All",
    period_number: 1,
    name: "Period 1",
    start_time: "08:00:00",
    end_time: "08:40:00",
    is_break: false,
  },
  {
    wing: "All",
    period_number: 2,
    name: "Period 2",
    start_time: "08:40:00",
    end_time: "09:20:00",
    is_break: false,
  },
  {
    wing: "All",
    period_number: 3,
    name: "Period 3",
    start_time: "09:20:00",
    end_time: "10:00:00",
    is_break: false,
  },
  {
    wing: "All",
    period_number: 4,
    name: "Period 4",
    start_time: "10:00:00",
    end_time: "10:40:00",
    is_break: false,
  },
  {
    wing: "All",
    period_number: 5,
    name: "Lunch Break",
    start_time: "10:40:00",
    end_time: "11:10:00",
    is_break: true,
  },
  {
    wing: "All",
    period_number: 6,
    name: "Period 5",
    start_time: "11:10:00",
    end_time: "11:50:00",
    is_break: false,
  },
  {
    wing: "All",
    period_number: 7,
    name: "Period 6",
    start_time: "11:50:00",
    end_time: "12:30:00",
    is_break: false,
  },
  {
    wing: "All",
    period_number: 8,
    name: "Period 7",
    start_time: "12:30:00",
    end_time: "13:10:00",
    is_break: false,
  },
  {
    wing: "All",
    period_number: 9,
    name: "Period 8",
    start_time: "13:10:00",
    end_time: "13:50:00",
    is_break: false,
  },
] as const;

export function buildSubstitutionWhatsAppUrl(params: {
  phone: string | null | undefined;
  schoolName: string;
  teacherName: string;
  classLabel: string;
  roomNo?: string | null;
  periodName: string;
  startTime: string;
  endTime: string;
  subjectName?: string | null;
  date: string;
}): string | null {
  if (!params.phone) return null;
  const digits = params.phone.replace(/[^\d]/g, "");
  if (digits.length < 10) return null;
  const tenDigit = digits.slice(-10);

  const lines = [
    `*${params.schoolName}* — Substitution Duty`,
    ``,
    `Dear *${params.teacherName}*,`,
    `You have been assigned a substitution (proxy) class today:`,
    ``,
    `Date: *${formatShortDate(params.date)}*`,
    `Period: *${params.periodName}* (${formatTime12h(params.startTime)} – ${formatTime12h(params.endTime)})`,
    `Class: *${params.classLabel}*${params.roomNo ? ` (Room: ${params.roomNo})` : ""}`,
  ];
  if (params.subjectName) {
    lines.push(`Subject: ${params.subjectName}`);
  }
  lines.push(``, `Thank you for your support!`);
  return `https://wa.me/91${tenDigit}?text=${encodeURIComponent(lines.join("\n"))}`;
}
