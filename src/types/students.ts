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

export const STUDENT_BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "O+",
  "O-",
  "AB+",
  "AB-",
] as const;

export const STUDENT_RELIGIONS = [
  "Hindu",
  "Muslim",
  "Sikh",
  "Christian",
  "Jain",
  "Buddhist",
  "Other",
] as const;

export const STUDENT_ID_FILTERS = [
  "all",
  "missing_apaar",
  "missing_samagra",
  "missing_pen",
  "missing_scholar",
  "missing_bank",
  "missing_photo",
] as const;
export type StudentIdFilter = (typeof STUDENT_ID_FILTERS)[number];

export interface StudentIdFilterCounts {
  all: number;
  missing_apaar: number;
  missing_samagra: number;
  missing_pen: number;
  missing_scholar: number;
  missing_bank: number;
  missing_photo: number;
}

const PLACEHOLDER_VALUE_RE = /^([-—_.]+|na|n\/a|nil|none|null|undefined)$/i;

export function isMissingFieldValue(val: string | null | undefined): boolean {
  if (val === null || val === undefined) return true;
  const trimmed = String(val).trim();
  if (!trimmed) return true;
  return PLACEHOLDER_VALUE_RE.test(trimmed);
}

/**
 * Masks a 12-digit Aadhaar number as XXXX-XXXX-1234 for list views.
 */
export function maskAadhaar(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length < 4) return null;
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

/**
 * Formats a 12-digit Aadhaar number as XXXX XXXX XXXX for authorized edit/print views.
 */
export function formatAadhaarGrouped(raw: string | null | undefined): string {
  if (!raw) return "";
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length !== 12) return String(raw).trim();
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)}`;
}

export const MP_STUDENT_SELECT_COLUMNS =
  "id, school_id, family_id, admission_no, full_name, gender, dob, father_name, mother_name, phone, alt_phone, category, aadhaar_no, samagra_id, address, photo_url, admission_date, status, created_at, updated_at, scholar_no, apaar_id, pen_no, family_samagra_id, name_as_per_aadhaar, caste, religion, nationality, blood_group, house, previous_school, prev_school_contact, bank_account_holder, bank_account_no, bank_ifsc, bank_name, concession_percent, transport_opted, transport_route, medical_notes, extra_details";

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
  // Sprint 6A MP Student Fields
  scholar_no: string | null;
  apaar_id: string | null;
  pen_no: string | null;
  family_samagra_id: string | null;
  name_as_per_aadhaar: string | null;
  caste: string | null;
  religion: string | null;
  nationality: string | null;
  blood_group: string | null;
  house: string | null;
  previous_school: string | null;
  prev_school_contact: string | null;
  bank_account_holder: string | null;
  bank_account_no: string | null;
  bank_ifsc: string | null;
  bank_name: string | null;
  concession_percent: number | null;
  transport_opted: boolean | null;
  transport_route: string | null;
  medical_notes: string | null;
  extra_details: Record<string, unknown> | null;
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

/**
 * Directory list item: raw `aadhaar_no` is never exposed in list views.
 * Only `aadhaar_masked` (`XXXX-XXXX-1234`) and `has_aadhaar` are returned.
 */
export interface StudentDirectoryItem
  extends Omit<StudentRecord, "aadhaar_no"> {
  aadhaar_no?: never;
  aadhaar_masked: string | null;
  has_aadhaar: boolean;
  has_bank: boolean;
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
  idFilterCounts: StudentIdFilterCounts;
}

export interface StudentDetailResponse {
  student: StudentRecord;
  enrollment: StudentEnrollmentRecord | null;
  family: FamilyRecord | null;
  siblings: StudentSiblingSummary[];
  activeSessionId: string | null;
  activeSessionName: string | null;
  lastAttendanceDate: string | null;
}

export interface StudentOverviewFeeDue {
  id: string;
  fee_head_name: string;
  billing_period: string;
  due_date: string;
  net_amount: number;
  paid_amount: number;
  balance_amount: number;
  status: string;
}

export interface StudentOverviewReceipt {
  id: string;
  receipt_no: string;
  payment_date: string;
  total_amount: number;
  payment_mode: string;
  status: string;
}

export interface StudentOverviewAttendance {
  present: number;
  absent: number;
  late: number;
  half_day: number;
  leave: number;
  markedDays: number;
  percentage: number | null;
  lastAttendanceDate: string | null;
  recent: {
    attendance_date: string;
    status: string;
    remarks: string | null;
  }[];
}

export interface StudentOverviewExam {
  exam_id: string;
  exam_name: string;
  exam_type: string;
  status: string;
  total_obtained: number;
  total_max: number;
  percentage: number | null;
  grade: string | null;
  subjects: {
    subject_name: string;
    theory_marks: number | null;
    practical_marks: number | null;
    total_marks: number | null;
    max_marks: number;
    is_absent: boolean;
  }[];
}

export interface StudentOverviewResponse {
  student: StudentRecord & {
    aadhaar_masked: string | null;
    aadhaar_restricted: boolean;
  };
  enrollment: (StudentEnrollmentRecord & { class_label: string | null }) | null;
  family: FamilyRecord | null;
  siblings: StudentSiblingSummary[];
  activeSessionId: string | null;
  activeSessionName: string | null;
  fees: {
    restricted: boolean;
    summary: { totalNet: number; totalPaid: number; totalPending: number };
    dues: StudentOverviewFeeDue[];
    receipts: StudentOverviewReceipt[];
  };
  attendance: StudentOverviewAttendance;
  examResults: StudentOverviewExam[];
  studentLife: {
    discipline: {
      id: string;
      incident_date: string;
      category: string;
      severity: string;
      title: string;
      action_taken: string | null;
      status: string;
    }[];
    conduct: {
      id: string;
      record_date: string;
      term: string;
      rating: string;
      punctuality: string | null;
      behavior_note: string | null;
    }[];
    activities: {
      id: string;
      activity_name: string;
      category: string;
      activity_date: string;
      level: string;
      achievement: string | null;
    }[];
  };
  tcHistory: {
    id: string;
    tc_number: string;
    doc_type: string;
    issue_date: string;
    date_of_leaving: string | null;
    discontinuation_category: string | null;
    status: string;
    reinstated_at: string | null;
    reinstate_reason: string | null;
  }[];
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
    todayCash?: number;
    todayOnline?: number;
    monthCollection: number;
    pendingFees: number;
    oldArrearsPending?: number;
    currentSessionPending?: number;
    defaultersCount?: number;
  };
  studentsBreakdown?: {
    active: number;
    boys: number;
    girls: number;
    other: number;
    tcIssued: number;
    discontinued: number;
    totalEnrolled: number;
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
