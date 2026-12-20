import { formatShortDate } from "@/components/super-admin/helpers";
import type {
  StaffAttendanceStatus,
  StudentAttendanceStatus,
} from "@/types/attendance";

export function getTodayIstString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function getCurrentIstMonth(): string {
  return getTodayIstString().slice(0, 7);
}

export function compareRollNoThenName(
  a: { roll_no: string | null; full_name: string },
  b: { roll_no: string | null; full_name: string }
): number {
  const ra = (a.roll_no ?? "").trim();
  const rb = (b.roll_no ?? "").trim();
  if (ra && !rb) return -1;
  if (!ra && rb) return 1;
  if (ra && rb) {
    const cmp = ra.localeCompare(rb, undefined, { numeric: true, sensitivity: "base" });
    if (cmp !== 0) return cmp;
  }
  return a.full_name.localeCompare(b.full_name, undefined, { sensitivity: "base" });
}

export function computeAttendancePercentage(params: {
  present: number;
  late: number;
  half_day: number;
  markedDays: number;
}): number | null {
  if (params.markedDays <= 0) return null;
  const weighted = params.present + params.late + 0.5 * params.half_day;
  return Math.round((weighted / params.markedDays) * 1000) / 10;
}

export function formatStudentStatusCode(
  status: StudentAttendanceStatus | null | undefined
): string {
  switch (status) {
    case "present":
      return "P";
    case "absent":
      return "A";
    case "late":
      return "L";
    case "half_day":
      return "HD";
    case "leave":
      return "LV";
    default:
      return "—";
  }
}

export function formatStudentStatusLabel(
  status: StudentAttendanceStatus
): string {
  switch (status) {
    case "present":
      return "Present";
    case "absent":
      return "Absent";
    case "late":
      return "Late";
    case "half_day":
      return "Half Day";
    case "leave":
      return "Leave";
  }
}

export function formatStaffStatusLabel(status: StaffAttendanceStatus): string {
  switch (status) {
    case "present":
      return "Present";
    case "absent":
      return "Absent";
    case "late":
      return "Late";
    case "half_day":
      return "Half Day";
    case "on_leave":
      return "On Leave";
  }
}

export function formatTenDigitIndianPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^\d]/g, "");
  if (digits.length < 10) return null;
  return digits.slice(-10);
}

export function buildAbsenteeWhatsAppUrl(params: {
  phone: string;
  schoolName: string;
  studentName: string;
  classLabel: string;
  attendanceDate: string;
}): string | null {
  const tenDigit = formatTenDigitIndianPhone(params.phone);
  if (!tenDigit) return null;
  const formattedDate = formatShortDate(params.attendanceDate);

  const lines = [
    `Dear Parent / आदरणीय अभिभावक,`,
    ``,
    `This is to inform you from *${params.schoolName}* that your ward *${params.studentName}* (Class: *${params.classLabel}*) is marked *ABSENT* today (*${formattedDate}*).`,
    ``,
    `सूचित किया जाता है कि आपका बच्चा *${params.studentName}* (कक्षा: ${params.classLabel}) दिनांक *${formattedDate}* को विद्यालय में *अनुपस्थित* है।`,
    ``,
    `If your ward is on leave, please inform the school office. / यदि अवकाश पर हैं तो कृपया विद्यालय कार्यालय को सूचित करें।`,
  ];

  return `https://wa.me/91${tenDigit}?text=${encodeURIComponent(lines.join("\n"))}`;
}

export function formatNotifiedTimeIst(isoString: string | null | undefined): string {
  if (!isoString) return "";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
      .format(new Date(isoString))
      .toUpperCase();
  } catch {
    return "";
  }
}
