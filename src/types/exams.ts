import type { GradingScaleTier } from "@/lib/exams/grading";

export const EXAM_TYPES = [
  "unit_test",
  "term",
  "half_yearly",
  "annual",
  "pre_board",
  "monthly_test",
  "other",
] as const;
export type ExamType = (typeof EXAM_TYPES)[number];

export const EXAM_STATUSES = [
  "draft",
  "scheduled",
  "marks_entry",
  "published",
] as const;
export type ExamStatus = (typeof EXAM_STATUSES)[number];

export function isExamType(value: unknown): value is ExamType {
  return (
    typeof value === "string" && (EXAM_TYPES as readonly string[]).includes(value)
  );
}

export function isExamStatus(value: unknown): value is ExamStatus {
  return (
    typeof value === "string" &&
    (EXAM_STATUSES as readonly string[]).includes(value)
  );
}

export const EXAM_TYPE_LABELS: Record<ExamType, string> = {
  unit_test: "Unit Test",
  term: "Term Exam",
  half_yearly: "Half Yearly",
  annual: "Annual Exam",
  pre_board: "Pre-Board",
  monthly_test: "Monthly Test",
  other: "Other",
};

export const EXAM_STATUS_LABELS: Record<ExamStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  marks_entry: "Marks Entry",
  published: "Published",
};

export function formatExamTypeLabel(type: string): string {
  return EXAM_TYPE_LABELS[type as ExamType] ?? type;
}

export function formatExamStatusLabel(status: string): string {
  return EXAM_STATUS_LABELS[status as ExamStatus] ?? status;
}

export interface HallTicketConfig {
  layout: "2up" | "4up";
  accentColor: string;
  showPhoto: boolean;
  showScholarNo: boolean;
  showQR: boolean;
  instructions: string[];
}

export const DEFAULT_HALL_TICKET_CONFIG: HallTicketConfig = {
  layout: "4up",
  accentColor: "#0F172A",
  showPhoto: true,
  showScholarNo: true,
  showQR: true,
  instructions: [
    "Bring this Admit Card daily to the examination hall.",
    "Report 15 minutes before the scheduled start time.",
    "Electronic gadgets and unfair means are strictly prohibited.",
  ],
};

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function normalizeHallTicketConfig(raw: unknown): HallTicketConfig {
  const src =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const layout: "2up" | "4up" = src.layout === "2up" ? "2up" : "4up";
  const accentRaw = String(src.accentColor ?? "").trim();
  const accentColor = HEX_COLOR_RE.test(accentRaw)
    ? accentRaw
    : DEFAULT_HALL_TICKET_CONFIG.accentColor;

  const instructionsRaw = Array.isArray(src.instructions)
    ? src.instructions
        .map((line) => String(line ?? "").trim().slice(0, 180))
        .filter(Boolean)
        .slice(0, 8)
    : [];

  return {
    layout,
    accentColor,
    showPhoto:
      typeof src.showPhoto === "boolean"
        ? src.showPhoto
        : DEFAULT_HALL_TICKET_CONFIG.showPhoto,
    showScholarNo:
      typeof src.showScholarNo === "boolean"
        ? src.showScholarNo
        : DEFAULT_HALL_TICKET_CONFIG.showScholarNo,
    showQR:
      typeof src.showQR === "boolean"
        ? src.showQR
        : DEFAULT_HALL_TICKET_CONFIG.showQR,
    instructions:
      instructionsRaw.length > 0
        ? instructionsRaw
        : [...DEFAULT_HALL_TICKET_CONFIG.instructions],
  };
}

export interface ExamRecord {
  id: string;
  school_id: string;
  academic_session_id: string;
  name: string;
  exam_type: ExamType | string;
  start_date: string | null;
  end_date: string | null;
  status: ExamStatus | string;
  passing_percentage?: number | null;
  created_at: string;
  updated_at: string;
}

export interface ExamDirectoryItem extends ExamRecord {
  scheduleCount: number;
  marksSubmittedPapersCount: number;
}

export interface ExamsListResponse {
  exams: ExamDirectoryItem[];
  activeSessionId: string | null;
  activeSessionName: string | null;
}

export interface ExamScheduleItem {
  id: string;
  school_id: string;
  academic_session_id: string;
  exam_id: string;
  class_id: string;
  subject_id: string;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  room_no: string | null;
  max_theory_marks: number;
  max_practical_marks: number;
  max_total_marks: number;
  passing_marks: number;
  include_in_total: boolean;
  include_in_percentage: boolean;
  include_in_result: boolean;
  class_name: string;
  class_section: string;
  subject_name: string;
  subject_code: string | null;
  subject_has_practical: boolean;
  marks_entered_count: number;
  active_students_count: number;
}

export interface ExamSchedulesResponse {
  schedules: ExamScheduleItem[];
  classes: { id: string; name: string; section: string }[];
  subjects: {
    id: string;
    name: string;
    code: string | null;
    has_practical: boolean;
    include_in_total: boolean;
    include_in_percentage: boolean;
    include_in_result: boolean;
  }[];
}

export interface MarksEntryRow {
  student_id: string;
  admission_no: string;
  scholar_no: string | null;
  roll_no: string | null;
  full_name: string;
  father_name: string;
  theory_marks: number | null;
  practical_marks: number | null;
  total_marks: number | null;
  is_absent: boolean;
  remarks: string | null;
  original_marks: number | null;
  is_moderated: boolean;
  moderated_by: string | null;
  moderated_by_name: string | null;
  moderated_at: string | null;
}

export interface MarksEntryGetResponse {
  schedule: {
    id: string;
    exam_id: string;
    exam_name: string;
    exam_status: ExamStatus | string;
    class_id: string;
    class_name: string;
    class_section: string;
    subject_id: string;
    subject_name: string;
    subject_code: string | null;
    exam_date: string | null;
    start_time: string | null;
    end_time: string | null;
    max_theory_marks: number;
    max_practical_marks: number;
    max_total_marks: number;
    passing_marks: number;
    include_in_total: boolean;
    include_in_percentage: boolean;
    include_in_result: boolean;
    academic_session_id: string;
  };
  students: MarksEntryRow[];
  gradingScale: GradingScaleTier[];
  summary: {
    totalStudents: number;
    enteredCount: number;
    absentCount: number;
    passedCount: number;
    failedCount: number;
    highestMarks: number | null;
    averagePercentage: number | null;
  };
}

export type StudentExamResultStatus = "PASS" | "FAIL" | "INCOMPLETE" | "PENDING";

export interface StudentSubjectResult {
  schedule_id: string;
  subject_id: string;
  subject_name: string;
  subject_code: string | null;
  max_theory: number;
  max_practical: number;
  max_total: number;
  passing_marks: number;
  include_in_total: boolean;
  include_in_percentage: boolean;
  include_in_result: boolean;
  entered: boolean;
  theory_marks: number | null;
  practical_marks: number | null;
  total_marks: number | null;
  is_absent: boolean;
  grade: string | null;
  grade_label: string | null;
  passed: boolean | null;
}

export interface ClassResultStudentRow {
  student_id: string;
  admission_no: string;
  scholar_no: string | null;
  roll_no: string | null;
  full_name: string;
  father_name: string;
  mother_name: string | null;
  dob: string | null;
  phone: string;
  subjects: StudentSubjectResult[];
  totalObtained: number;
  totalMax: number;
  percentage: number;
  overallGrade: string;
  overallGradeLabel: string;
  failedSubjectsCount: number;
  absentSubjectsCount: number;
  missingSubjectsCount: number;
  resultStatus: StudentExamResultStatus;
  rank: number | null;
  attendance: {
    daysPresent: number;
    totalDays: number;
    attendancePercentage: number | null;
  };
}

export interface GradeDistributionBucket {
  grade: string;
  count: number;
}

export interface ClassResultsResponse {
  school: {
    school_code: string;
    name: string;
    logo_url: string | null;
    address: string | null;
    phone: string | null;
    principal_signature_url: string | null;
    school_stamp_url: string | null;
  };
  session: { id: string; name: string };
  exam: {
    id: string;
    name: string;
    exam_type: string;
    start_date: string | null;
    end_date: string | null;
    status: string;
    passing_percentage: number;
  };
  classItem: { id: string; name: string; section: string };
  gradingScale: GradingScaleTier[];
  schedules: {
    id: string;
    subject_id: string;
    subject_name: string;
    subject_code: string | null;
    exam_date: string | null;
    start_time: string | null;
    end_time: string | null;
    max_theory_marks: number;
    max_practical_marks: number;
    max_total_marks: number;
    passing_marks: number;
    include_in_total: boolean;
    include_in_percentage: boolean;
    include_in_result: boolean;
  }[];
  students: ClassResultStudentRow[];
  summary: {
    totalStudents: number;
    appearedCount: number;
    passedCount: number;
    failedCount: number;
    incompleteCount: number;
    pendingCount: number;
    passPercentage: number | null;
    classAverage: number | null;
    highestTotal: number | null;
    highestMax: number;
    highestPercentage: number | null;
    topper: { full_name: string; percentage: number } | null;
    gradeDistribution: GradeDistributionBucket[];
  };
}

export interface AllClassesResultsResponse {
  school: ClassResultsResponse["school"];
  session: ClassResultsResponse["session"];
  exam: ClassResultsResponse["exam"];
  gradingScale: GradingScaleTier[];
  classes: ClassResultsResponse[];
}

export interface HallTicketStudentRow {
  student_id: string;
  admission_no: string;
  scholar_no: string | null;
  roll_no: string | null;
  full_name: string;
  father_name: string;
  phone: string;
  photo_url: string | null;
  pendingFeeAmount: number | null;
}

export interface HallTicketsResponse {
  school: {
    school_code: string;
    name: string;
    logo_url: string | null;
    address: string | null;
    phone: string | null;
    principal_signature_url: string | null;
    school_stamp_url: string | null;
  };
  session: { id: string; name: string };
  exam: {
    id: string;
    name: string;
    exam_type: string;
    start_date: string | null;
    end_date: string | null;
    status: string;
  };
  classItem: { id: string; name: string; section: string };
  hallTicketConfig: HallTicketConfig;
  dateSheet: {
    id: string;
    subject_name: string;
    subject_code: string | null;
    exam_date: string | null;
    start_time: string | null;
    end_time: string | null;
    room_no: string | null;
  }[];
  students: HallTicketStudentRow[];
}
