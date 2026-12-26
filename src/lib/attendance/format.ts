import { formatShortDate } from "@/components/super-admin/helpers";
import { toTitleCase } from "@/lib/format/text";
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

const HINDI_WEEKDAYS = [
  "रविवार (Sunday)",
  "सोमवार (Monday)",
  "मंगलवार (Tuesday)",
  "बुधवार (Wednesday)",
  "गुरुवार (Thursday)",
  "शुक्रवार (Friday)",
  "शनिवार (Saturday)",
] as const;

export function formatHindiDate(dateStr: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return dateStr;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  const dayName = HINDI_WEEKDAYS[d.getUTCDay()] ?? "";
  return `${parts[2]}-${parts[1]}-${parts[0]} (${dayName})`;
}

/**
 * Formats the Hindi Daily Attendance Report matching the legacy school group format
 * for 1-tap WhatsApp group sharing & clipboard copy.
 */
export function buildHindiDailyAttendanceReport(params: {
  schoolName: string;
  classLabel: string;
  date: string;
  total: number;
  present: number;
  absent: number;
  halfDay: number;
  leave: number;
  late: number;
  absentees: { full_name: string; roll_no: string | null }[];
}): string {
  const formattedDate = formatHindiDate(params.date);
  const weightedPresent = params.present + params.late + 0.5 * params.halfDay;
  const attPct =
    params.total > 0 ? ((weightedPresent / params.total) * 100).toFixed(1) : "0.0";

  const absentListText =
    params.absentees.length === 0
      ? "🎉 *आज कक्षा में सभी विद्यार्थी उपस्थित हैं! (100% उपस्थिति)* 🌟"
      : params.absentees
          .map((s, i) => {
            const rollStr = s.roll_no ? `Roll No: ${s.roll_no}` : `क्र. ${i + 1}`;
            return `🔴 ${i + 1}. *${s.full_name}* (${rollStr})`;
          })
          .join("\n");

  const displaySchoolName = toTitleCase(params.schoolName) || params.schoolName;
  const lines = [
    `🏫 *${displaySchoolName}* 🏫`,
    `📋 *दैनिक उपस्थिति रिपोर्ट (Daily Attendance Report)*`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `📅 *दिनांक:* ${formattedDate}`,
    `🎓 *कक्षा (Class):* ${params.classLabel}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `📊 *उपस्थिति विवरण (Attendance Summary):*`,
    `👥 *कुल विद्यार्थी (Total Students):* ${params.total}`,
    `✅ *उपस्थित (Present):* ${params.present}`,
    `❌ *अनुपस्थित (Absent):* ${params.absent}`,
  ];

  if (params.late > 0) {
    lines.push(`⏰ *विलंब से (Late):* ${params.late}`);
  }
  if (params.halfDay > 0 || params.leave > 0) {
    lines.push(
      `🌓 *अर्ध-दिवस / अवकाश (HD/LV):* ${params.halfDay} HD / ${params.leave} LV`
    );
  }

  lines.push(
    `📈 *उपस्थिति प्रतिशत (Attendance %):* ${attPct}%`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `🚨 *आज अनुपस्थित विद्यार्थियों की सूची (Absent Students List):*`,
    absentListText,
    `━━━━━━━━━━━━━━━━━━━━`,
    `💡 *विशेष संदेश एवं प्रेरणा (Note):*`,
    `*"शिक्षा सफलता की कुंजी है। नियमित रूप से विद्यालय आने से बच्चों के ज्ञान, अनुशासन और आत्मविश्वास में निरंतर वृद्धि होती है। सभी अभिभावकों से विनम्र अनुरोध है कि अपने बच्चों को प्रतिदिन समय पर विद्यालय अवश्य भेजें।"* 📚✨`,
    ``,
    `🙏 *सादर,*`,
    `*${displaySchoolName}*`
  );

  return lines.join("\n");
}
