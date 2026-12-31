export const STUDENT_ATTENDANCE_STATUSES = [
  "present",
  "absent",
  "late",
  "half_day",
  "leave",
] as const;
export type StudentAttendanceStatus =
  (typeof STUDENT_ATTENDANCE_STATUSES)[number];

export const STAFF_ATTENDANCE_STATUSES = [
  "present",
  "absent",
  "late",
  "half_day",
  "on_leave",
] as const;
export type StaffAttendanceStatus = (typeof STAFF_ATTENDANCE_STATUSES)[number];

export function isStudentAttendanceStatus(
  value: unknown
): value is StudentAttendanceStatus {
  return (
    typeof value === "string" &&
    (STUDENT_ATTENDANCE_STATUSES as readonly string[]).includes(value)
  );
}

export function isStaffAttendanceStatus(
  value: unknown
): value is StaffAttendanceStatus {
  return (
    typeof value === "string" &&
    (STAFF_ATTENDANCE_STATUSES as readonly string[]).includes(value)
  );
}

export interface AttendanceHolidayInfo {
  id: string;
  title: string;
  start_date: string;
  end_date: string;
}

export interface StudentAttendanceRow {
  attendance_id: string | null;
  student_id: string;
  admission_no: string;
  scholar_no?: string | null;
  roll_no: string | null;
  full_name: string;
  father_name: string;
  phone: string;
  status: StudentAttendanceStatus | null;
  remarks: string | null;
  whatsapp_notified_at: string | null;
  is_locked?: boolean;
  locked_by?: string | null;
  locked_at?: string | null;
}

export interface StudentAttendanceSummary {
  total: number;
  present: number;
  absent: number;
  late: number;
  half_day: number;
  leave: number;
  unmarked: number;
  isMarked: boolean;
}

export interface StudentAttendanceGetResponse {
  classItem: { id: string; name: string; section: string };
  date: string;
  activeSessionId: string;
  activeSessionName: string;
  students: StudentAttendanceRow[];
  summary: StudentAttendanceSummary;
  isLocked: boolean;
  lockedAt: string | null;
  holiday: AttendanceHolidayInfo | null;
}

export interface ClassAttendanceSummaryItem {
  class_id: string;
  name: string;
  section: string;
  total_students: number;
  marked_count: number;
  present_count: number;
  absent_count: number;
  late_count: number;
  half_day_count: number;
  leave_count: number;
  is_marked: boolean;
  is_locked?: boolean;
}

export interface SchoolAbsenteeItem {
  attendance_id: string;
  student_id: string;
  admission_no: string;
  full_name: string;
  father_name: string;
  phone: string;
  class_id: string;
  class_label: string;
  whatsapp_notified_at: string | null;
}

export interface AttendanceSummaryResponse {
  date: string;
  activeSessionId: string | null;
  activeSessionName: string | null;
  classes: ClassAttendanceSummaryItem[];
  absentees: SchoolAbsenteeItem[];
  totals: {
    totalClasses: number;
    classesMarked: number;
    totalStudents: number;
    markedCount: number;
    presentCount: number;
    absentCount: number;
    lateCount: number;
    halfDayCount: number;
    leaveCount: number;
  };
}

export interface AttendanceRegisterStudentRow {
  student_id: string;
  admission_no: string;
  roll_no: string | null;
  full_name: string;
  records: Record<string, StudentAttendanceStatus>;
  present: number;
  absent: number;
  late: number;
  half_day: number;
  leave: number;
  marked_days: number;
  attendance_pct: number | null;
}

export interface AttendanceRegisterResponse {
  classItem: { id: string; name: string; section: string };
  month: string;
  daysInMonth: number;
  activeSessionId: string;
  activeSessionName: string;
  recordedDates: string[];
  students: AttendanceRegisterStudentRow[];
}

export interface StaffAttendanceRow {
  attendance_id: string | null;
  teacher_id: string;
  emp_code: string | null;
  full_name: string;
  designation: string | null;
  phone: string | null;
  status: StaffAttendanceStatus | null;
  check_in_time: string | null;
  remarks: string | null;
  self_check_in_at?: string | null;
  self_check_out_at?: string | null;
  self_check_in_distance_m?: number | null;
  self_check_out_distance_m?: number | null;
}

export interface StaffAttendanceSummary {
  total: number;
  present: number;
  absent: number;
  late: number;
  half_day: number;
  on_leave: number;
  unmarked: number;
  isMarked: boolean;
}

export interface StaffAttendanceGetResponse {
  date: string;
  activeSessionId: string | null;
  activeSessionName: string | null;
  staff: StaffAttendanceRow[];
  summary: StaffAttendanceSummary;
}
