export const ALL_WEEKDAYS = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;

export type WeekdayShort = (typeof ALL_WEEKDAYS)[number];

export const DEFAULT_WORKING_DAYS: readonly WeekdayShort[] = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
];

// Maps JS Date.getUTCDay() (0=Sun..6=Sat) -> WeekdayShort
const DOW_TO_SHORT: Record<number, WeekdayShort> = {
  0: "Sun",
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
};

const VALID_DAY_MAP = new Map<string, WeekdayShort>(
  ALL_WEEKDAYS.map((d) => [d.toLowerCase(), d])
);

export function normalizeWorkingDays(raw: unknown): WeekdayShort[] {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_WORKING_DAYS];
  }
  const seen = new Set<WeekdayShort>();
  for (const item of raw) {
    const key = String(item ?? "").trim().toLowerCase().slice(0, 3);
    const matched = VALID_DAY_MAP.get(key);
    if (matched) seen.add(matched);
  }
  if (seen.size === 0) return [...DEFAULT_WORKING_DAYS];
  return ALL_WEEKDAYS.filter((d) => seen.has(d));
}

export function getWeekdayShortFromIsoDate(isoDate: string): WeekdayShort | null {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (Number.isNaN(dt.getTime())) return null;
  return DOW_TO_SHORT[dt.getUTCDay()] ?? null;
}

export function isWorkingDay(isoDate: string, workingDays: unknown): boolean {
  const shortDay = getWeekdayShortFromIsoDate(isoDate);
  if (!shortDay) return true;
  const list = normalizeWorkingDays(workingDays);
  return list.includes(shortDay);
}

export function formatOffDaysLabel(workingDays: unknown): string {
  const list = normalizeWorkingDays(workingDays);
  const off = ALL_WEEKDAYS.filter((d) => !list.includes(d));
  return off.length > 0 ? off.join(", ") : "None";
}
