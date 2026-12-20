export interface SchoolPeriodRecord {
  id: string;
  school_id: string;
  wing: string;
  period_number: number;
  name: string;
  start_time: string;
  end_time: string;
  is_break: boolean;
  is_active: boolean;
  created_at: string;
}

export interface TimetableEntryItem {
  id: string;
  school_id: string;
  academic_session_id: string;
  day_of_week: number;
  period_id: string;
  class_id: string;
  subject_id: string;
  teacher_id: string;
  room_no: string | null;
  class_name: string;
  class_section: string;
  class_room_no: string | null;
  subject_name: string;
  subject_code: string | null;
  teacher_name: string;
  period_name: string;
  period_number: number;
  start_time: string;
  end_time: string;
  is_break: boolean;
}

export interface TimetableGetResponse {
  activeSessionId: string | null;
  activeSessionName: string | null;
  entries: TimetableEntryItem[];
  periods: SchoolPeriodRecord[];
  classes: { id: string; name: string; section: string; room_no: string | null; wing: string | null }[];
  subjects: { id: string; name: string; code: string | null }[];
  teachers: { id: string; full_name: string; emp_code: string | null; specialization: string | null }[];
}

export interface AbsentTeacherInfo {
  teacher_id: string;
  full_name: string;
  emp_code: string | null;
  phone: string | null;
  status: "absent" | "on_leave" | "half_day" | string;
  remarks: string | null;
}

export interface FreeTeacherOption {
  teacher_id: string;
  full_name: string;
  specialization: string | null;
  phone: string | null;
  daily_load: number;
  regular_load: number;
  proxy_load: number;
}

export interface SubstitutionItem {
  id: string;
  substitution_date: string;
  period_id: string;
  period_name: string;
  period_number: number;
  start_time: string;
  end_time: string;
  class_id: string;
  class_label: string;
  room_no: string | null;
  timetable_entry_id: string | null;
  original_teacher_id: string | null;
  original_teacher_name: string | null;
  substitute_teacher_id: string;
  substitute_teacher_name: string;
  substitute_teacher_phone: string | null;
  subject_id: string | null;
  subject_name: string | null;
  reason: string | null;
}

export interface PlannerSlotItem {
  key: string;
  timetable_entry_id: string;
  period_id: string;
  period_name: string;
  period_number: number;
  start_time: string;
  end_time: string;
  class_id: string;
  class_label: string;
  room_no: string | null;
  subject_id: string;
  subject_name: string;
  original_teacher_id: string;
  original_teacher_name: string;
  original_teacher_status: string;
  substitution: SubstitutionItem | null;
  freeTeachers: FreeTeacherOption[];
}

export interface SubstitutionPlannerResponse {
  date: string;
  dayOfWeek: number;
  isSunday: boolean;
  activeSessionId: string | null;
  activeSessionName: string | null;
  absentTeachers: AbsentTeacherInfo[];
  slots: PlannerSlotItem[];
  allSubstitutions: SubstitutionItem[];
  classes: { id: string; name: string; section: string; room_no: string | null }[];
  periods: SchoolPeriodRecord[];
  subjects: { id: string; name: string }[];
  teachers: { id: string; full_name: string; phone: string | null; specialization: string | null }[];
  summary: {
    absentTeacherCount: number;
    totalAffectedPeriods: number;
    coveredCount: number;
    uncoveredCount: number;
  };
}

export type LiveGridCardStatus =
  | "running"
  | "substituted"
  | "teacher_absent"
  | "free_period";

export interface LiveGridClassCard {
  class_id: string;
  class_name: string;
  section: string;
  room_no: string | null;
  subject_name: string | null;
  teacher_name: string | null;
  teacher_id: string | null;
  status: LiveGridCardStatus;
  original_teacher_name: string | null;
  substitute_teacher_name: string | null;
}

export interface LiveGridResponse {
  date: string;
  dayOfWeek: number;
  isSunday: boolean;
  isLiveNow: boolean;
  isPreviewMode: boolean;
  currentIstTime: string;
  selectedPeriod: SchoolPeriodRecord | null;
  periods: SchoolPeriodRecord[];
  activeSessionId: string | null;
  activeSessionName: string | null;
  grid: LiveGridClassCard[];
  freeTeachersNow: {
    teacher_id: string;
    full_name: string;
    specialization: string | null;
  }[];
  absentTeachersToday: AbsentTeacherInfo[];
  stats: {
    runningCount: number;
    substitutedCount: number;
    teacherAbsentCount: number;
    freePeriodCount: number;
  };
}
