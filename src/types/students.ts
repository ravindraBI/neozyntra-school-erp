export const STUDENT_STATUSES = [
  "active",
  "tc_issued",
  "discontinued",
] as const;
export type StudentStatus = (typeof STUDENT_STATUSES)[number];

export const STUDENT_GENDERS = ["Male", "Female", "Other"] as const;
export const STUDENT_CATEGORIES = [
  "General",
  "OBC",
  "SC",
  "ST",
  "EWS",
  "Minority",
] as const;

export interface FamilyRecord {
  id: string;
  school_id: string;
  family_code: string;
  father_name: string;
  mother_name: string | null;
  primary_phone: string;
  alt_phone: string | null;
  address: string | null;
  created_at: string;
}

export interface StudentSiblingSummary {
  id: string;
  admission_no: string;
  full_name: string;
  status: string;
  class_name: string | null;
  class_section: string | null;
}

export interface StudentRecord {
  id: string;
  school_id: string;
  family_id: string | null;
  admission_no: string;
  full_name: string;
  gender: string | null;
  dob: string | null;
  father_name: string;
  mother_name: string | null;
  phone: string;
  alt_phone: string | null;
  category: string | null;
  aadhaar_no: string | null;
  samagra_id: string | null;
  address: string | null;
  photo_url: string | null;
  admission_date: string;
  status: StudentStatus | string;
  created_at: string;
  updated_at: string;
}

export interface StudentEnrollmentRecord {
  id: string;
  school_id: string;
  academic_session_id: string;
  student_id: string;
  class_id: string;
  roll_no: string | null;
  enrollment_status: string;
  created_at: string;
}

export interface StudentDirectoryItem extends StudentRecord {
  class_id: string | null;
  class_name: string | null;
  class_section: string | null;
  roll_no: string | null;
  enrollment_id: string | null;
  family_code: string | null;
  sibling_count: number;
}

export interface StudentsListResponse {
  students: StudentDirectoryItem[];
  total: number;
  page: number;
  pageSize: number;
  activeSessionId: string | null;
  activeSessionName: string | null;
  classes: { id: string; name: string; section: string }[];
  statusCounts: {
    all: number;
    active: number;
    tc_issued: number;
    discontinued: number;
  };
}

export interface StudentDetailResponse {
  student: StudentRecord;
  enrollment: StudentEnrollmentRecord | null;
  family: FamilyRecord | null;
  siblings: StudentSiblingSummary[];
  activeSessionId: string | null;
  activeSessionName: string | null;
}

export interface ClassStrengthItem {
  id: string;
  name: string;
  section: string;
  wing: string | null;
  enrolled_count: number;
}

export interface DashboardStatsResponse {
  activeSessionId: string | null;
  activeSessionName: string | null;
  activeStudents: number;
  maxStudents: number;
  teachersCount: number;
  classesCount: number;
  tcDiscontinuedCount: number;
  classStrength: ClassStrengthItem[];
  readiness: {
    classesAdded: boolean;
    teachersAdded: boolean;
    studentsAdded: boolean;
  };
  fees: {
    todayCollection: number;
    monthCollection: number;
    pendingFees: number;
  };
  attendance: {
    date: string;
    totalStudents: number;
    markedStudents: number;
    presentStudents: number;
    absentStudents: number;
    lateStudents: number;
    halfDayStudents: number;
    leaveStudents: number;
    studentAttendancePct: number | null;
    classesMarked: number;
    totalClasses: number;
    totalTeachers: number;
    staffPresent: number;
    staffAbsent: number;
    staffOnLeave: number;
    staffMarked: number;
  };
  redFlags: {
    uncoveredAbsentPeriods: number;
    unmarkedAttendanceClasses: number;
    overdueDefaultersCount: number;
  };
  exams: {
    examId: string | null;
    examName: string | null;
    examStatus: string | null;
    totalScheduledPapers: number;
    completedPapers: number;
  };
}

export function isStudentStatus(value: unknown): value is StudentStatus {
  return (
    typeof value === "string" &&
    (STUDENT_STATUSES as readonly string[]).includes(value)
  );
}
