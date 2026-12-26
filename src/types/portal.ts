export type PortalMode = "parent" | "student";

export interface PortalSessionPayload {
  schoolId: string;
  familyId: string;
  studentId?: string;
  mode: PortalMode;
  exp: number; // Unix timestamp in seconds
}

export interface PortalSchoolBranding {
  id: string;
  school_code: string;
  name: string;
  logo_url: string | null;
  phone: string | null;
  address: string | null;
  tagline: string | null;
}

export interface PortalFamilySummary {
  id: string;
  family_code: string;
  father_name: string;
  mother_name: string | null;
  has_pin: boolean;
  portal_last_login: string | null;
}

export interface PortalChildSummary {
  id: string;
  full_name: string;
  admission_no: string;
  scholar_no: string | null;
  gender: string | null;
  dob: string | null;
  photo_url: string | null;
  class_id: string | null;
  class_name: string | null;
  class_section: string | null;
  class_label: string;
  roll_no: string | null;
  class_teacher_name: string | null;
}

export interface PortalSessionContext {
  mode: PortalMode;
  school: PortalSchoolBranding;
  family: PortalFamilySummary;
  session: { id: string; name: string; start_date: string; end_date: string } | null;
  children: PortalChildSummary[];
  lockedStudentId: string | null;
}

export interface PortalNoticeItem {
  id: string;
  title: string;
  body: string;
  audience: string;
  class_id: string | null;
  priority: string;
  is_pinned: boolean;
  created_at: string;
}

export interface PortalDiaryItem {
  id: string;
  log_date: string;
  period_no: number | null;
  subject_name: string;
  teacher_name: string;
  topic_taught: string;
  classwork: string | null;
  homework: string | null;
  completion_status: string;
}

export interface PortalOverviewResponse {
  school: PortalSchoolBranding;
  session: { id: string; name: string } | null;
  family: PortalFamilySummary;
  mode: PortalMode;
  children: PortalChildSummary[];
  selectedChild: PortalChildSummary;
  todayDate: string;
  todayAttendanceStatus: string | null;
  monthAttendance: {
    month: string;
    present: number;
    absent: number;
    half_day: number;
    leave: number;
    late: number;
    marked_days: number;
    percentage: number | null;
  };
  pendingFeeTotal: number | null; // null in student mode
  todayHomeworkCount: number;
  todayHomeworkPreview: PortalDiaryItem[];
  latestNotices: PortalNoticeItem[];
}

export interface PortalAttendanceDay {
  date: string;
  status: "present" | "absent" | "half_day" | "leave" | "late" | string;
  remarks: string | null;
}

export interface PortalAttendanceHoliday {
  title: string;
  event_type: string;
  start_date: string;
  end_date: string;
}

export interface PortalAttendanceResponse {
  month: string;
  studentId: string;
  daysInMonth: number;
  monthSummary: {
    present: number;
    absent: number;
    half_day: number;
    leave: number;
    late: number;
    marked_days: number;
    percentage: number | null;
  };
  sessionSummary: {
    present: number;
    absent: number;
    half_day: number;
    leave: number;
    late: number;
    marked_days: number;
    percentage: number | null;
  };
  records: PortalAttendanceDay[];
  holidays: PortalAttendanceHoliday[];
}

export interface PortalFeePendingItem {
  due_id: string;
  fee_head_name: string;
  billing_period: string;
  due_date: string;
  net_amount: number;
  paid_amount: number;
  balance_amount: number;
  is_waived_by_policy: boolean;
}

export interface PortalSiblingFeeSummary {
  student_id: string;
  full_name: string;
  admission_no: string;
  scholar_no: string | null;
  class_label: string;
  dues_total: number;
  paid_total: number;
  waived_amount: number;
  pending_due: number;
  is_third_child_waived: boolean;
  pending_items: PortalFeePendingItem[];
}

export interface PortalFeeReceiptItem {
  id: string;
  due_id: string;
  student_name?: string;
  admission_no?: string;
  class_label?: string;
  fee_head_name: string;
  billing_period: string;
  allocated_amount: number;
}

export interface PortalFeeReceipt {
  id: string;
  receipt_no: string;
  physical_slip_no: string | null;
  payment_date: string;
  payment_mode: string;
  total_amount: number;
  cash_amount: number;
  online_amount: number;
  late_fee: number;
  gst_amount: number;
  old_arrears_paid: number;
  current_fee_paid: number;
  refunded_amount: number;
  installment_label: string | null;
  reference_no: string | null;
  remarks: string | null;
  status: string;
  collector_name: string;
  student_name: string;
  admission_no: string;
  class_label: string;
  items: PortalFeeReceiptItem[];
}

export interface PortalFeesResponse {
  school: PortalSchoolBranding & {
    principal_signature_url: string | null;
    school_stamp_url: string | null;
  };
  session: { id: string; name: string } | null;
  family: {
    family_code: string;
    father_name: string;
    mother_name: string | null;
    primary_phone: string;
    village: string | null;
    address: string | null;
    old_fees_arrears: number;
    old_arrears_paid: number;
    old_arrears_pending: number;
    concession_amount: number;
    concession_reason: string | null;
    auto_waiver_amount: number;
    current_dues_total: number;
    current_paid_total: number;
    current_pending_total: number;
    net_payable: number;
    total_paid: number;
    total_pending: number;
    paid_pct: number;
    status: "Cleared" | "Partial" | "Pending";
  };
  siblings: PortalSiblingFeeSummary[];
  receipts: PortalFeeReceipt[];
}

export interface PortalExamResultCard {
  exam: {
    id: string;
    name: string;
    exam_type: string;
    start_date: string | null;
    end_date: string | null;
    passing_percentage: number;
  };
  classLabel: string;
  sessionName: string;
  gradingScale: { grade: string; minPct: number; label?: string; passing?: boolean }[];
  student: {
    student_id: string;
    full_name: string;
    admission_no: string;
    scholar_no: string | null;
    roll_no: string | null;
    father_name: string;
    mother_name: string | null;
    dob: string | null;
    photo_url: string | null;
    subjects: {
      schedule_id: string;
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
      passed: boolean | null;
    }[];
    totalObtained: number;
    totalMax: number;
    percentage: number;
    overallGrade: string;
    overallGradeLabel: string;
    resultStatus: string;
    rank: number | null;
    attendance: {
      daysPresent: number;
      totalDays: number;
      attendancePercentage: number | null;
    };
  };
  classStats: {
    totalStudents: number;
    classAverage: number | null;
    highestPercentage: number | null;
  };
}

export interface PortalHallTicketExam {
  exam: {
    id: string;
    name: string;
    exam_type: string;
    start_date: string | null;
    end_date: string | null;
  };
  dateSheet: {
    id: string;
    subject_name: string;
    subject_code: string | null;
    exam_date: string | null;
    start_time: string | null;
    end_time: string | null;
    room_no: string | null;
  }[];
  hallTicketConfig: {
    accentColor: string;
    showPhoto: boolean;
    showScholarNo: boolean;
    showQR: boolean;
    instructions: string[];
  };
}

export interface PortalAcademicsResponse {
  school: PortalSchoolBranding & {
    principal_signature_url: string | null;
    school_stamp_url: string | null;
  };
  session: { id: string; name: string } | null;
  student: PortalChildSummary & { father_name: string; mother_name: string | null };
  publishedResults: PortalExamResultCard[];
  upcomingExams: PortalHallTicketExam[];
}

export interface PortalTimetablePeriod {
  id: string;
  period_number: number;
  name: string;
  start_time: string;
  end_time: string;
  is_break: boolean;
}

export interface PortalTimetableSlot {
  id: string;
  day_of_week: number;
  period_id: string;
  subject_name: string;
  subject_code: string | null;
  teacher_name: string;
  room_no: string | null;
}

export interface PortalCalendarHoliday {
  id: string;
  title: string;
  event_type: string;
  start_date: string;
  end_date: string;
  description: string | null;
}

export interface PortalDailyResponse {
  studentId: string;
  classLabel: string;
  todayDate: string;
  periods: PortalTimetablePeriod[];
  timetable: PortalTimetableSlot[];
  diary: PortalDiaryItem[];
  notices: PortalNoticeItem[];
  holidays: PortalCalendarHoliday[];
}

export interface PortalPtmBookingItem {
  id: string;
  student_id: string;
  student_name: string;
  class_label: string;
  teacher_id: string | null;
  teacher_name: string | null;
  requested_date: string;
  time_slot: string;
  topic: string;
  status: "pending" | "confirmed" | "completed" | "cancelled" | string;
  teacher_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PortalPtmResponse {
  mode: PortalMode;
  bookings: PortalPtmBookingItem[];
  children: {
    id: string;
    full_name: string;
    class_label: string;
    class_teacher_name: string | null;
  }[];
}

export interface AdminParentPtmBookingItem {
  id: string;
  school_id: string;
  family_id: string;
  father_name: string;
  primary_phone: string;
  student_id: string;
  student_name: string;
  admission_no: string;
  class_label: string;
  teacher_id: string | null;
  teacher_name: string | null;
  requested_date: string;
  time_slot: string;
  topic: string;
  status: "pending" | "confirmed" | "completed" | "cancelled" | string;
  teacher_notes: string | null;
  created_at: string;
  updated_at: string;
}
