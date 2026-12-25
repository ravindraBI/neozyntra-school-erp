import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  isStaffAttendanceStatus,
  isStudentAttendanceStatus,
  type StaffAttendanceStatus,
  type StudentAttendanceStatus,
} from "@/types/attendance";

const YEAR_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

export function isValidYearMonth(value: string): boolean {
  return YEAR_MONTH_RE.test(value);
}

export function getMonthDateBounds(yearMonth: string): {
  startDate: string;
  endDate: string;
  daysInMonth: number;
} {
  const [year, month] = yearMonth.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  const dd = String(daysInMonth).padStart(2, "0");
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${dd}`,
    daysInMonth,
  };
}

export function normalizeCheckInTime(
  raw: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined || String(raw).trim() === "") {
    return { ok: true, value: null };
  }
  const trimmed = String(raw).trim();
  const match = trimmed.match(TIME_RE);
  if (!match) {
    return { ok: false, error: `Invalid check-in time "${trimmed}". Use HH:MM format.` };
  }
  const sec = match[3] ?? "00";
  return { ok: true, value: `${match[1]}:${match[2]}:${sec}` };
}

type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface ValidatedStudentAttendancePayload {
  academic_session_id: string | null;
  class_id: string;
  attendance_date: string;
  override_holiday: boolean;
  records: {
    student_id: string;
    status: StudentAttendanceStatus;
    remarks: string | null;
  }[];
}

export function validateStudentAttendancePayload(
  raw: unknown
): ValidationResult<ValidatedStudentAttendancePayload> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;

  const sessionRaw = body.academic_session_id
    ? String(body.academic_session_id).trim()
    : "";
  if (sessionRaw && !isValidUuid(sessionRaw)) {
    return { ok: false, error: "Invalid academic session ID." };
  }

  const classId = String(body.class_id ?? "").trim();
  if (!isValidUuid(classId)) {
    return { ok: false, error: "A valid class_id is required." };
  }

  const attendanceDate = String(body.attendance_date ?? "").trim();
  if (!isValidIsoDate(attendanceDate)) {
    return {
      ok: false,
      error: "attendance_date must be a valid YYYY-MM-DD date.",
    };
  }

  if (!Array.isArray(body.records) || body.records.length === 0) {
    return {
      ok: false,
      error: "Please provide at least one student attendance record.",
    };
  }

  if (body.records.length > 500) {
    return { ok: false, error: "Maximum 500 records allowed per batch." };
  }

  const deduped = new Map<
    string,
    { student_id: string; status: StudentAttendanceStatus; remarks: string | null }
  >();

  for (let i = 0; i < body.records.length; i++) {
    const item = body.records[i] as Record<string, unknown> | null;
    if (!item || typeof item !== "object") {
      return { ok: false, error: `Invalid record at index ${i}.` };
    }
    const studentId = String(item.student_id ?? "").trim();
    if (!isValidUuid(studentId)) {
      return { ok: false, error: `Invalid student_id at index ${i}.` };
    }
    if (!isStudentAttendanceStatus(item.status)) {
      return {
        ok: false,
        error: `Invalid attendance status at index ${i}. Allowed: present, absent, late, half_day, leave.`,
      };
    }
    const remarksRaw =
      item.remarks !== null && item.remarks !== undefined
        ? String(item.remarks).trim()
        : "";
    if (remarksRaw.length > 250) {
      return {
        ok: false,
        error: `Remarks too long at index ${i} (max 250 characters).`,
      };
    }

    deduped.set(studentId, {
      student_id: studentId,
      status: item.status,
      remarks: remarksRaw || null,
    });
  }

  return {
    ok: true,
    data: {
      academic_session_id: sessionRaw || null,
      class_id: classId,
      attendance_date: attendanceDate,
      override_holiday: Boolean(body.override_holiday),
      records: Array.from(deduped.values()),
    },
  };
}

export interface ValidatedStaffAttendancePayload {
  academic_session_id: string | null;
  attendance_date: string;
  records: {
    teacher_id: string;
    status: StaffAttendanceStatus;
    check_in_time: string | null;
    remarks: string | null;
  }[];
}

export function validateStaffAttendancePayload(
  raw: unknown
): ValidationResult<ValidatedStaffAttendancePayload> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;

  const sessionRaw = body.academic_session_id
    ? String(body.academic_session_id).trim()
    : "";
  if (sessionRaw && !isValidUuid(sessionRaw)) {
    return { ok: false, error: "Invalid academic session ID." };
  }

  const attendanceDate = String(body.attendance_date ?? "").trim();
  if (!isValidIsoDate(attendanceDate)) {
    return {
      ok: false,
      error: "attendance_date must be a valid YYYY-MM-DD date.",
    };
  }

  if (!Array.isArray(body.records) || body.records.length === 0) {
    return {
      ok: false,
      error: "Please provide at least one staff attendance record.",
    };
  }

  if (body.records.length > 500) {
    return { ok: false, error: "Maximum 500 staff records allowed per batch." };
  }

  const deduped = new Map<
    string,
    {
      teacher_id: string;
      status: StaffAttendanceStatus;
      check_in_time: string | null;
      remarks: string | null;
    }
  >();

  for (let i = 0; i < body.records.length; i++) {
    const item = body.records[i] as Record<string, unknown> | null;
    if (!item || typeof item !== "object") {
      return { ok: false, error: `Invalid record at index ${i}.` };
    }
    const teacherId = String(item.teacher_id ?? "").trim();
    if (!isValidUuid(teacherId)) {
      return { ok: false, error: `Invalid teacher_id at index ${i}.` };
    }
    if (!isStaffAttendanceStatus(item.status)) {
      return {
        ok: false,
        error: `Invalid staff status at index ${i}. Allowed: present, absent, late, half_day, on_leave.`,
      };
    }

    const timeRes = normalizeCheckInTime(item.check_in_time);
    if (!timeRes.ok) {
      return { ok: false, error: timeRes.error };
    }

    const remarksRaw =
      item.remarks !== null && item.remarks !== undefined
        ? String(item.remarks).trim()
        : "";
    if (remarksRaw.length > 250) {
      return {
        ok: false,
        error: `Remarks too long at index ${i} (max 250 characters).`,
      };
    }

    deduped.set(teacherId, {
      teacher_id: teacherId,
      status: item.status,
      check_in_time: timeRes.value,
      remarks: remarksRaw || null,
    });
  }

  return {
    ok: true,
    data: {
      academic_session_id: sessionRaw || null,
      attendance_date: attendanceDate,
      records: Array.from(deduped.values()),
    },
  };
}
