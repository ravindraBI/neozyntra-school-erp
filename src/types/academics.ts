export interface ClassRecord {
  id: string;
  school_id: string;
  name: string;
  section: string;
  wing: string | null;
  room_no: string | null;
  display_order: number;
  is_active: boolean;
  created_at: string;
}

export interface ClassDirectoryItem extends ClassRecord {
  enrolled_count: number;
  class_teacher_id: string | null;
  class_teacher_name: string | null;
}

export interface SubjectRecord {
  id: string;
  school_id: string;
  name: string;
  code: string | null;
  has_practical: boolean;
  is_active: boolean;
  include_in_total?: boolean;
  include_in_percentage?: boolean;
  include_in_result?: boolean;
  created_at: string;
}

export interface TeacherRecord {
  id: string;
  school_id: string;
  user_profile_id: string | null;
  emp_code: string;
  full_name: string;
  email: string | null;
  phone: string;
  designation: string;
  specialization: string | null;
  photo_url?: string | null;
  joining_date: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TeacherAssignmentItem {
  id: string;
  school_id: string;
  academic_session_id: string;
  teacher_id: string;
  class_id: string;
  subject_id: string | null;
  is_class_teacher: boolean;
  created_at: string;
  class_name: string;
  class_section: string;
  subject_name: string | null;
  subject_code: string | null;
}

export interface TeacherDirectoryItem extends TeacherRecord {
  has_login: boolean;
  login_email: string | null;
  login_active: boolean;
  assignments: TeacherAssignmentItem[];
}

export interface BulkImportApiResult {
  inserted: number;
  updated: number;
  failed: number;
  errors: { rowNumber: number; identifier: string; message: string }[];
  auditWarning?: string;
}
