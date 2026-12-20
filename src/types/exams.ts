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

export interface ExamRecord {
  id: string;
  school_id: string;
  academic_session_id: string;
  name: string;
  exam_type: ExamType | string;
  start_date: string | null;
  end_date: string | null;
  status: ExamStatus | string;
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
  subjects: { id: string; name: string; code: string | null; has_practical: boolean }[];
}

export interface MarksEntryRow {
  student_id: string;
  admission_no: string;
  roll_no: string | null;
  full_name: string;
  father_name: string;
  theory_marks: number | null;
  practical_marks: number | null;
  total_marks: number | null;
  is_absent: boolean;
  remarks: string | null;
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
    academic_session_id: string;
  };
  students: MarksEntryRow[];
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
