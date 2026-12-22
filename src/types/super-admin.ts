export const PLAN_TYPES = ["trial", "starter", "pro", "enterprise"] as const;
export type PlanType = (typeof PLAN_TYPES)[number];

export const SCHOOL_SUBSCRIPTION_STATUSES = [
  "active",
  "trial",
  "suspended",
  "expired",
] as const;
export type SchoolSubscriptionStatus =
  (typeof SCHOOL_SUBSCRIPTION_STATUSES)[number];

export interface AcademicSessionSummary {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
}

export interface PrimaryAdminSummary {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
}

export interface SchoolDirectoryItem {
  id: string;
  school_code: string;
  name: string;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  plan_type: PlanType | string;
  max_students: number;
  subscription_status: SchoolSubscriptionStatus | string;
  effective_status: SchoolSubscriptionStatus;
  valid_until: string;
  days_until_expiry: number;
  created_at: string;
  updated_at: string;
  current_session: AcademicSessionSummary | null;
  primary_admin: PrimaryAdminSummary | null;
  student_count: number;
  teacher_count: number;
}

export interface SchoolsSummaryCounts {
  total: number;
  active: number;
  trial: number;
  expiringSoon: number;
  locked: number;
  suspended: number;
  expired: number;
  totalStudents: number;
  totalTeachers: number;
  revenueAllTime: number;
  revenueThisMonth: number;
  totalPaymentsCount: number;
}

export interface SchoolsListResponse {
  schools: SchoolDirectoryItem[];
  summary: SchoolsSummaryCounts;
  today: string;
}

export interface OnboardSchoolPayload {
  schoolName: string;
  schoolCode: string;
  phone?: string;
  address?: string;
  planType: PlanType;
  maxStudents: number;
  validUntil: string;
  sessionName: string;
  sessionStartDate: string;
  sessionEndDate: string;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
}

export interface OnboardSchoolResponse {
  school: SchoolDirectoryItem;
  credentials: {
    schoolName: string;
    schoolCode: string;
    adminName: string;
    adminEmail: string;
    validUntil: string;
  };
  auditWarning?: string;
}

export interface UpdateSchoolPayload {
  name?: string;
  phone?: string | null;
  address?: string | null;
  plan_type?: PlanType;
  max_students?: number;
  valid_until?: string;
  subscription_status?: SchoolSubscriptionStatus;
}

export function isPlanType(value: unknown): value is PlanType {
  return (
    typeof value === "string" &&
    (PLAN_TYPES as readonly string[]).includes(value)
  );
}

export function isSchoolSubscriptionStatus(
  value: unknown
): value is SchoolSubscriptionStatus {
  return (
    typeof value === "string" &&
    (SCHOOL_SUBSCRIPTION_STATUSES as readonly string[]).includes(value)
  );
}
