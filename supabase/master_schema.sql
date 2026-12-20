-- ==========================================
-- NEOZYNTRA SCHOOL ERP - MASTER SCHEMA (PHASE 1 + 2A + 2B)
-- Run once on a fresh Mumbai (ap-south-1) Supabase project
-- ==========================================

-- ---------- PHASE 1: MULTI-TENANT CORE ----------
CREATE TABLE IF NOT EXISTS public.schools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  logo_url TEXT,
  address TEXT,
  phone TEXT,
  email TEXT,
  plan_type TEXT NOT NULL DEFAULT 'starter' CHECK (plan_type IN ('trial', 'starter', 'pro', 'enterprise')),
  max_students INTEGER NOT NULL DEFAULT 500,
  subscription_status TEXT NOT NULL DEFAULT 'active' CHECK (subscription_status IN ('active', 'trial', 'suspended', 'expired')),
  valid_until DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '30 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.academic_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(school_id, name)
);

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  emp_code TEXT,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'school_admin', 'teacher', 'accountant', 'staff')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.school_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID UNIQUE NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  school_start_time TIME NOT NULL DEFAULT '08:00:00',
  school_end_time TIME NOT NULL DEFAULT '14:00:00',
  receipt_prefix TEXT NOT NULL DEFAULT 'REC',
  tc_prefix TEXT NOT NULL DEFAULT 'TC',
  whatsapp_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.user_profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_school_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT school_id FROM public.user_profiles WHERE id = auth.uid() LIMIT 1;
$$;

-- Storage bucket for school logos
INSERT INTO storage.buckets (id, name, public)
VALUES ('school-assets', 'school-assets', true)
ON CONFLICT (id) DO NOTHING;

-- ---------- PHASE 2A: ACADEMICS, TEACHERS & STUDENTS ----------
CREATE TABLE IF NOT EXISTS public.classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'A',
  wing TEXT DEFAULT 'General',
  room_no TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(school_id, name, section)
);

CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT,
  has_practical BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(school_id, name)
);

CREATE TABLE IF NOT EXISTS public.teachers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  user_profile_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  emp_code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT NOT NULL,
  designation TEXT NOT NULL DEFAULT 'Teacher',
  specialization TEXT,
  joining_date DATE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(school_id, emp_code)
);

CREATE TABLE IF NOT EXISTS public.teacher_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id UUID NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE CASCADE,
  is_class_teacher BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_teacher_assignment
  ON public.teacher_assignments (
    school_id, academic_session_id, teacher_id, class_id,
    COALESCE(subject_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

CREATE TABLE IF NOT EXISTS public.families (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  family_code TEXT NOT NULL,
  father_name TEXT NOT NULL,
  mother_name TEXT,
  primary_phone TEXT NOT NULL,
  alt_phone TEXT,
  address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(school_id, family_code)
);

CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  family_id UUID REFERENCES public.families(id) ON DELETE SET NULL,
  admission_no TEXT NOT NULL,
  full_name TEXT NOT NULL,
  gender TEXT CHECK (gender IN ('Male', 'Female', 'Other')),
  dob DATE,
  father_name TEXT NOT NULL,
  mother_name TEXT,
  phone TEXT NOT NULL,
  alt_phone TEXT,
  category TEXT DEFAULT 'General',
  aadhaar_no TEXT,
  samagra_id TEXT,
  address TEXT,
  photo_url TEXT,
  admission_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'tc_issued', 'discontinued', 'alumni')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(school_id, admission_no)
);

CREATE TABLE IF NOT EXISTS public.student_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id UUID NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  roll_no TEXT,
  enrollment_status TEXT NOT NULL DEFAULT 'active' CHECK (enrollment_status IN ('active', 'promoted', 'tc_issued', 'discontinued')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(school_id, academic_session_id, student_id)
);

-- ---------- PHASE 2B: FEES ERP ----------
CREATE TABLE IF NOT EXISTS public.fee_heads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT,
  is_optional BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(school_id, name)
);

CREATE TABLE IF NOT EXISTS public.fee_structures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id UUID NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  fee_head_id UUID NOT NULL REFERENCES public.fee_heads(id) ON DELETE RESTRICT,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  frequency TEXT NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('monthly', 'quarterly', 'half_yearly', 'annual', 'one_time')),
  due_day INTEGER NOT NULL DEFAULT 10 CHECK (due_day BETWEEN 1 AND 28),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(school_id, academic_session_id, class_id, fee_head_id)
);

CREATE TABLE IF NOT EXISTS public.fee_concessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id UUID NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  fee_head_id UUID REFERENCES public.fee_heads(id) ON DELETE SET NULL,
  concession_type TEXT NOT NULL CHECK (concession_type IN ('fixed', 'percentage')),
  value NUMERIC(12, 2) NOT NULL CHECK (value > 0),
  reason TEXT NOT NULL,
  approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.student_fee_dues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id UUID NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  fee_head_id UUID NOT NULL REFERENCES public.fee_heads(id) ON DELETE RESTRICT,
  billing_period TEXT NOT NULL,
  due_date DATE NOT NULL,
  base_amount NUMERIC(12, 2) NOT NULL CHECK (base_amount >= 0),
  concession_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (concession_amount >= 0),
  net_amount NUMERIC(12, 2) GENERATED ALWAYS AS (GREATEST(base_amount - concession_amount, 0)) STORED,
  paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'paid', 'waived')),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(school_id, academic_session_id, student_id, fee_head_id, billing_period)
);

CREATE TABLE IF NOT EXISTS public.fee_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_session_id UUID NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  family_id UUID REFERENCES public.families(id) ON DELETE SET NULL,
  receipt_no TEXT NOT NULL,
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount > 0),
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('cash', 'upi', 'bank_transfer', 'cheque', 'card', 'online')),
  reference_no TEXT,
  remarks TEXT,
  collected_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'cancelled')),
  cancelled_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  cancelled_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(school_id, receipt_no)
);

CREATE TABLE IF NOT EXISTS public.fee_transaction_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  transaction_id UUID NOT NULL REFERENCES public.fee_transactions(id) ON DELETE CASCADE,
  due_id UUID NOT NULL REFERENCES public.student_fee_dues(id) ON DELETE RESTRICT,
  allocated_amount NUMERIC(12, 2) NOT NULL CHECK (allocated_amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.school_receipt_counters (
  school_id UUID PRIMARY KEY REFERENCES public.schools(id) ON DELETE CASCADE,
  last_number INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- INDEXES ----------
CREATE INDEX IF NOT EXISTS idx_sessions_school ON public.academic_sessions(school_id);
CREATE INDEX IF NOT EXISTS idx_profiles_school ON public.user_profiles(school_id);
CREATE INDEX IF NOT EXISTS idx_audit_school ON public.audit_logs(school_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_classes_school ON public.classes(school_id, display_order);
CREATE INDEX IF NOT EXISTS idx_subjects_school ON public.subjects(school_id);
CREATE INDEX IF NOT EXISTS idx_teachers_school ON public.teachers(school_id);
CREATE INDEX IF NOT EXISTS idx_teacher_assign_session ON public.teacher_assignments(school_id, academic_session_id, teacher_id);
CREATE INDEX IF NOT EXISTS idx_families_school_phone ON public.families(school_id, primary_phone);
CREATE INDEX IF NOT EXISTS idx_students_school_status ON public.students(school_id, status);
CREATE INDEX IF NOT EXISTS idx_enrollments_session_class ON public.student_enrollments(school_id, academic_session_id, class_id);
CREATE INDEX IF NOT EXISTS idx_fee_heads_school ON public.fee_heads(school_id);
CREATE INDEX IF NOT EXISTS idx_fee_structures_lookup ON public.fee_structures(school_id, academic_session_id, class_id);
CREATE INDEX IF NOT EXISTS idx_fee_concessions_student ON public.fee_concessions(school_id, academic_session_id, student_id);
CREATE INDEX IF NOT EXISTS idx_fee_dues_student ON public.student_fee_dues(school_id, academic_session_id, student_id, status);
CREATE INDEX IF NOT EXISTS idx_fee_dues_overdue ON public.student_fee_dues(school_id, academic_session_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_fee_txns_school_date ON public.fee_transactions(school_id, academic_session_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_fee_txns_family ON public.fee_transactions(school_id, family_id);
CREATE INDEX IF NOT EXISTS idx_fee_txn_items_txn ON public.fee_transaction_items(transaction_id);

-- ---------- RECEIPT & ATOMIC PAYMENT RPCs ----------
CREATE OR REPLACE FUNCTION public.generate_next_receipt_no(p_school_id UUID)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_next INTEGER;
  v_prefix TEXT;
BEGIN
  INSERT INTO public.school_receipt_counters (school_id, last_number)
  VALUES (p_school_id, 1)
  ON CONFLICT (school_id)
  DO UPDATE SET last_number = public.school_receipt_counters.last_number + 1, updated_at = NOW()
  RETURNING last_number INTO v_next;

  SELECT COALESCE(NULLIF(TRIM(receipt_prefix), ''), 'REC') INTO v_prefix
  FROM public.school_settings WHERE school_id = p_school_id LIMIT 1;

  v_prefix := COALESCE(v_prefix, 'REC');
  RETURN v_prefix || '-' || TO_CHAR(CURRENT_DATE, 'YYYY') || '-' || LPAD(v_next::TEXT, 5, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.collect_fee_payment(
  p_school_id UUID, p_academic_session_id UUID, p_student_id UUID,
  p_payment_date DATE, p_payment_mode TEXT, p_reference_no TEXT,
  p_remarks TEXT, p_collected_by UUID, p_items JSONB
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_family_id UUID;
  v_total_amount NUMERIC(12, 2) := 0;
  v_receipt_no TEXT;
  v_txn_id UUID;
  v_due RECORD;
  v_item RECORD;
  v_remaining NUMERIC(12, 2);
  v_new_paid NUMERIC(12, 2);
  v_new_status TEXT;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one fee due item is required for collection.';
  END IF;

  SELECT family_id INTO v_family_id FROM public.students WHERE id = p_student_id AND school_id = p_school_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Student not found in this school.'; END IF;

  FOR v_item IN
    SELECT (elem->>'due_id')::UUID AS due_id, SUM(ROUND((elem->>'amount')::NUMERIC, 2)) AS amount
    FROM jsonb_array_elements(p_items) AS elem GROUP BY (elem->>'due_id')::UUID ORDER BY (elem->>'due_id')::UUID
  LOOP
    IF v_item.amount IS NULL OR v_item.amount <= 0 THEN RAISE EXCEPTION 'Payment amount must be greater than zero.'; END IF;
    SELECT id, net_amount, paid_amount, status, billing_period INTO v_due
    FROM public.student_fee_dues
    WHERE id = v_item.due_id AND school_id = p_school_id AND academic_session_id = p_academic_session_id AND student_id = p_student_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'One or more selected fee dues do not belong to this student/session.'; END IF;
    IF v_due.status = 'waived' THEN RAISE EXCEPTION 'Cannot collect payment against waived due (%).', v_due.billing_period; END IF;
    v_remaining := ROUND(v_due.net_amount - v_due.paid_amount, 2);
    IF v_item.amount > v_remaining THEN
      RAISE EXCEPTION 'Payment amount (₹%) exceeds pending balance (₹%) for %.', v_item.amount, v_remaining, v_due.billing_period;
    END IF;
    v_total_amount := v_total_amount + v_item.amount;
  END LOOP;

  v_receipt_no := public.generate_next_receipt_no(p_school_id);

  INSERT INTO public.fee_transactions (
    school_id, academic_session_id, student_id, family_id, receipt_no,
    payment_date, total_amount, payment_mode, reference_no, remarks, collected_by, status
  ) VALUES (
    p_school_id, p_academic_session_id, p_student_id, v_family_id, v_receipt_no,
    COALESCE(p_payment_date, CURRENT_DATE), v_total_amount, p_payment_mode,
    NULLIF(TRIM(COALESCE(p_reference_no, '')), ''), NULLIF(TRIM(COALESCE(p_remarks, '')), ''), p_collected_by, 'completed'
  ) RETURNING id INTO v_txn_id;

  FOR v_item IN
    SELECT (elem->>'due_id')::UUID AS due_id, SUM(ROUND((elem->>'amount')::NUMERIC, 2)) AS amount
    FROM jsonb_array_elements(p_items) AS elem GROUP BY (elem->>'due_id')::UUID ORDER BY (elem->>'due_id')::UUID
  LOOP
    INSERT INTO public.fee_transaction_items (school_id, transaction_id, due_id, allocated_amount)
    VALUES (p_school_id, v_txn_id, v_item.due_id, v_item.amount);

    SELECT net_amount, paid_amount INTO v_due FROM public.student_fee_dues WHERE id = v_item.due_id;
    v_new_paid := ROUND(v_due.paid_amount + v_item.amount, 2);
    v_new_status := CASE WHEN v_new_paid >= v_due.net_amount THEN 'paid' WHEN v_new_paid > 0 THEN 'partial' ELSE 'unpaid' END;

    UPDATE public.student_fee_dues SET paid_amount = v_new_paid, status = v_new_status, updated_at = NOW() WHERE id = v_item.due_id;
  END LOOP;

  INSERT INTO public.audit_logs (school_id, user_id, action, entity_type, details)
  VALUES (p_school_id, p_collected_by, 'FEE_COLLECTED', 'fee_transaction',
    jsonb_build_object('transaction_id', v_txn_id, 'receipt_no', v_receipt_no, 'student_id', p_student_id, 'total_amount', v_total_amount, 'payment_mode', p_payment_mode));

  RETURN jsonb_build_object('transaction_id', v_txn_id, 'receipt_no', v_receipt_no, 'total_amount', v_total_amount);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_fee_receipt(
  p_school_id UUID, p_transaction_id UUID, p_cancelled_by UUID, p_reason TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_txn RECORD;
  v_item RECORD;
  v_due RECORD;
  v_new_paid NUMERIC(12, 2);
  v_new_status TEXT;
BEGIN
  IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) < 3 THEN
    RAISE EXCEPTION 'A valid cancellation reason (min 3 characters) is required.';
  END IF;

  SELECT id, receipt_no, student_id, total_amount, status INTO v_txn
  FROM public.fee_transactions WHERE id = p_transaction_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Receipt not found for this school.'; END IF;
  IF v_txn.status = 'cancelled' THEN RAISE EXCEPTION 'Receipt % is already cancelled.', v_txn.receipt_no; END IF;

  UPDATE public.fee_transactions
  SET status = 'cancelled', cancelled_at = NOW(), cancelled_by = p_cancelled_by, cancelled_reason = TRIM(p_reason)
  WHERE id = p_transaction_id;

  FOR v_item IN SELECT due_id, allocated_amount FROM public.fee_transaction_items WHERE transaction_id = p_transaction_id AND school_id = p_school_id ORDER BY due_id
  LOOP
    SELECT id, net_amount, paid_amount, status INTO v_due FROM public.student_fee_dues WHERE id = v_item.due_id FOR UPDATE;
    IF FOUND THEN
      v_new_paid := GREATEST(ROUND(v_due.paid_amount - v_item.allocated_amount, 2), 0);
      v_new_status := CASE WHEN v_due.status = 'waived' THEN 'waived' WHEN v_new_paid >= v_due.net_amount THEN 'paid' WHEN v_new_paid > 0 THEN 'partial' ELSE 'unpaid' END;
      UPDATE public.student_fee_dues SET paid_amount = v_new_paid, status = v_new_status, updated_at = NOW() WHERE id = v_item.due_id;
    END IF;
  END LOOP;

  INSERT INTO public.audit_logs (school_id, user_id, action, entity_type, details)
  VALUES (p_school_id, p_cancelled_by, 'FEE_RECEIPT_CANCELLED', 'fee_transaction',
    jsonb_build_object('transaction_id', v_txn.id, 'receipt_no', v_txn.receipt_no, 'student_id', v_txn.student_id, 'total_amount', v_txn.total_amount, 'reason', TRIM(p_reason)));

  RETURN jsonb_build_object('transaction_id', v_txn.id, 'receipt_no', v_txn.receipt_no, 'status', 'cancelled');
END;
$$;

-- ---------- PERMISSIONS & RLS ----------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_school_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_next_receipt_no(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.collect_fee_payment(UUID, UUID, UUID, DATE, TEXT, TEXT, TEXT, UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.collect_fee_payment(UUID, UUID, UUID, DATE, TEXT, TEXT, TEXT, UUID, JSONB) TO service_role;
REVOKE ALL ON FUNCTION public.cancel_fee_receipt(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_fee_receipt(UUID, UUID, UUID, TEXT) TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;

-- Enable RLS everywhere
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'schools','academic_sessions','user_profiles','school_settings','audit_logs',
    'classes','subjects','teachers','teacher_assignments','families','students','student_enrollments',
    'fee_heads','fee_structures','fee_concessions','student_fee_dues','fee_transactions','fee_transaction_items','school_receipt_counters'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $$;

-- Phase 1 Policies
CREATE POLICY "super_admin_all_schools" ON public.schools FOR ALL USING (public.get_my_role() = 'super_admin');
CREATE POLICY "school_users_read_own_school" ON public.schools FOR SELECT USING (id = public.get_my_school_id());

CREATE POLICY "super_admin_all_sessions" ON public.academic_sessions FOR ALL USING (public.get_my_role() = 'super_admin');
CREATE POLICY "school_admin_manage_sessions" ON public.academic_sessions FOR ALL USING (public.get_my_role() = 'school_admin' AND school_id = public.get_my_school_id());
CREATE POLICY "school_staff_read_sessions" ON public.academic_sessions FOR SELECT USING (school_id = public.get_my_school_id());

CREATE POLICY "super_admin_all_profiles" ON public.user_profiles FOR ALL USING (public.get_my_role() = 'super_admin');
CREATE POLICY "users_read_own_profile" ON public.user_profiles FOR SELECT USING (id = auth.uid());
CREATE POLICY "school_admin_manage_school_profiles" ON public.user_profiles FOR ALL USING (public.get_my_role() = 'school_admin' AND school_id = public.get_my_school_id() AND role <> 'super_admin');

CREATE POLICY "super_admin_all_settings" ON public.school_settings FOR ALL USING (public.get_my_role() = 'super_admin');
CREATE POLICY "school_admin_manage_settings" ON public.school_settings FOR ALL USING (public.get_my_role() = 'school_admin' AND school_id = public.get_my_school_id());
CREATE POLICY "school_staff_read_settings" ON public.school_settings FOR SELECT USING (school_id = public.get_my_school_id());

CREATE POLICY "super_admin_read_logs" ON public.audit_logs FOR SELECT USING (public.get_my_role() = 'super_admin');
CREATE POLICY "school_admin_read_own_logs" ON public.audit_logs FOR SELECT USING (public.get_my_role() = 'school_admin' AND school_id = public.get_my_school_id());
CREATE POLICY "authenticated_insert_logs" ON public.audit_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND (public.get_my_role() = 'super_admin' OR school_id = public.get_my_school_id()));

-- Phase 2A Policies
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['classes','subjects','teachers','teacher_assignments','families','students','student_enrollments'] LOOP
    EXECUTE format('CREATE POLICY "super_admin_all_%I" ON public.%I FOR ALL USING (public.get_my_role() = ''super_admin'');', tbl, tbl);
    EXECUTE format('CREATE POLICY "school_admin_all_%I" ON public.%I FOR ALL USING (public.get_my_role() = ''school_admin'' AND school_id = public.get_my_school_id());', tbl, tbl);
    EXECUTE format('CREATE POLICY "school_staff_read_%I" ON public.%I FOR SELECT USING (school_id = public.get_my_school_id());', tbl, tbl);
  END LOOP;
END $$;

-- Phase 2B Strict Finance Policies (Teachers Blocked)
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['fee_heads','fee_structures','fee_concessions','student_fee_dues','fee_transactions','fee_transaction_items','school_receipt_counters'] LOOP
    EXECUTE format('CREATE POLICY "super_admin_all_%I" ON public.%I FOR ALL USING (public.get_my_role() = ''super_admin'');', tbl, tbl);
    EXECUTE format('CREATE POLICY "school_finance_all_%I" ON public.%I FOR ALL USING (public.get_my_role() IN (''school_admin'', ''accountant'') AND school_id = public.get_my_school_id());', tbl, tbl);
  END LOOP;
END $$;