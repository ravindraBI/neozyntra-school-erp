-- ============================================================================
-- NeoZyntra School ERP — Composite Performance Indexes
-- Run safely in Supabase SQL Editor (100% idempotent via IF NOT EXISTS).
-- Eliminates sequential scans on multi-tenant (school_id, ...) hot paths.
-- ============================================================================

-- 1. Auth & User Profiles
CREATE INDEX IF NOT EXISTS idx_user_profiles_school_role_active
  ON public.user_profiles (school_id, role, is_active);

CREATE INDEX IF NOT EXISTS idx_user_profiles_school_created
  ON public.user_profiles (school_id, created_at ASC);

-- 2. Academic Sessions (joined on every request)
CREATE INDEX IF NOT EXISTS idx_academic_sessions_school_current_start
  ON public.academic_sessions (school_id, is_current DESC, start_date DESC);

-- 3. Students & Families
CREATE INDEX IF NOT EXISTS idx_students_school_status_name
  ON public.students (school_id, status, full_name);

CREATE INDEX IF NOT EXISTS idx_students_school_family
  ON public.students (school_id, family_id);

CREATE INDEX IF NOT EXISTS idx_students_school_admission_no
  ON public.students (school_id, admission_no);

CREATE INDEX IF NOT EXISTS idx_families_school_father_name
  ON public.families (school_id, father_name);

CREATE INDEX IF NOT EXISTS idx_families_school_phone
  ON public.families (school_id, primary_phone);

-- 4. Student Enrollments (hot session/class/student joins)
CREATE INDEX IF NOT EXISTS idx_enrollments_school_session_status_class
  ON public.student_enrollments (school_id, academic_session_id, enrollment_status, class_id);

CREATE INDEX IF NOT EXISTS idx_enrollments_school_session_student
  ON public.student_enrollments (school_id, academic_session_id, student_id);

-- 5. Fee Transactions, Dues & Refunds
CREATE INDEX IF NOT EXISTS idx_fee_txns_school_status_date
  ON public.fee_transactions (school_id, status, payment_date DESC);

CREATE INDEX IF NOT EXISTS idx_fee_txns_school_session_date_created
  ON public.fee_transactions (school_id, academic_session_id, payment_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_fee_txns_school_session_student
  ON public.fee_transactions (school_id, academic_session_id, student_id);

CREATE INDEX IF NOT EXISTS idx_fee_txns_school_family
  ON public.fee_transactions (school_id, family_id);

CREATE INDEX IF NOT EXISTS idx_fee_dues_school_session_status_due
  ON public.student_fee_dues (school_id, academic_session_id, status, due_date);

CREATE INDEX IF NOT EXISTS idx_fee_dues_school_session_student_status
  ON public.student_fee_dues (school_id, academic_session_id, student_id, status);

CREATE INDEX IF NOT EXISTS idx_fee_refunds_school_created
  ON public.fee_refunds (school_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_fee_refunds_school_txn
  ON public.fee_refunds (school_id, transaction_id);

-- 6. Attendance (daily dashboard & monthly register)
CREATE INDEX IF NOT EXISTS idx_student_att_school_session_date_class
  ON public.student_attendance (school_id, academic_session_id, attendance_date, class_id);

CREATE INDEX IF NOT EXISTS idx_student_att_school_session_student_date
  ON public.student_attendance (school_id, academic_session_id, student_id, attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_staff_att_school_date_teacher
  ON public.staff_attendance (school_id, attendance_date, teacher_id);

-- 7. Exams, Schedules & Marks
CREATE INDEX IF NOT EXISTS idx_exams_school_session_start
  ON public.exams (school_id, academic_session_id, start_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_exam_schedules_school_exam_class
  ON public.exam_schedules (school_id, exam_id, class_id);

CREATE INDEX IF NOT EXISTS idx_exam_schedules_school_session_exam
  ON public.exam_schedules (school_id, academic_session_id, exam_id);

CREATE INDEX IF NOT EXISTS idx_exam_marks_school_session_exam_sched
  ON public.exam_marks (school_id, academic_session_id, exam_id, exam_schedule_id);

CREATE INDEX IF NOT EXISTS idx_exam_marks_school_schedule_student
  ON public.exam_marks (school_id, exam_schedule_id, student_id);

CREATE INDEX IF NOT EXISTS idx_exam_marks_school_exam_class_student
  ON public.exam_marks (school_id, exam_id, class_id, student_id);

-- 8. Teachers, Assignments, Timetable & Substitutions
CREATE INDEX IF NOT EXISTS idx_teachers_school_active_name
  ON public.teachers (school_id, is_active, full_name);

CREATE INDEX IF NOT EXISTS idx_teachers_school_profile_active
  ON public.teachers (school_id, user_profile_id, is_active);

CREATE INDEX IF NOT EXISTS idx_teacher_assign_school_session_teacher
  ON public.teacher_assignments (school_id, academic_session_id, teacher_id);

CREATE INDEX IF NOT EXISTS idx_teacher_assign_school_session_ct
  ON public.teacher_assignments (school_id, academic_session_id, class_id)
  WHERE is_class_teacher = TRUE;

CREATE INDEX IF NOT EXISTS idx_timetable_school_session_day_teacher
  ON public.timetable_entries (school_id, academic_session_id, day_of_week, teacher_id);

CREATE INDEX IF NOT EXISTS idx_timetable_school_session_day_class
  ON public.timetable_entries (school_id, academic_session_id, day_of_week, class_id);

CREATE INDEX IF NOT EXISTS idx_substitutions_school_session_date_sub
  ON public.substitutions (school_id, academic_session_id, substitution_date, substitute_teacher_id);

CREATE INDEX IF NOT EXISTS idx_school_periods_school_active_num
  ON public.school_periods (school_id, is_active, period_number);

-- 9. TC, Admissions Pipeline, Notices & Diary
CREATE INDEX IF NOT EXISTS idx_tc_records_school_doc_created
  ON public.tc_records (school_id, doc_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tc_records_school_student
  ON public.tc_records (school_id, student_id);

CREATE INDEX IF NOT EXISTS idx_admission_apps_school_created
  ON public.admission_applications (school_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notices_school_session_pinned_created
  ON public.notices (school_id, academic_session_id, is_pinned DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lesson_plans_school_session_teacher_status
  ON public.lesson_plans (school_id, academic_session_id, teacher_id, status);

CREATE INDEX IF NOT EXISTS idx_daily_logbooks_school_session_teacher_date
  ON public.daily_logbooks (school_id, academic_session_id, teacher_id, log_date DESC);

-- 10. Audit Logs (School Admin + Super Admin views)
CREATE INDEX IF NOT EXISTS idx_audit_logs_school_created_desc
  ON public.audit_logs (school_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_school_action_created
  ON public.audit_logs (school_id, action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_desc
  ON public.audit_logs (created_at DESC);

-- Update query planner statistics immediately
ANALYZE public.user_profiles;
ANALYZE public.academic_sessions;
ANALYZE public.students;
ANALYZE public.student_enrollments;
ANALYZE public.families;
ANALYZE public.fee_transactions;
ANALYZE public.student_fee_dues;
ANALYZE public.student_attendance;
ANALYZE public.exam_marks;
ANALYZE public.timetable_entries;
ANALYZE public.teachers;
ANALYZE public.audit_logs;
