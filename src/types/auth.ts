export const USER_ROLES = [
  "super_admin",
  "school_admin",
  "supervisor",
  "clerk",
  "accountant",
  "teacher",
  "staff",
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const SCHOOL_ROLES = [
  "school_admin",
  "supervisor",
  "clerk",
  "accountant",
  "teacher",
  "staff",
] as const;

export type SchoolRole = (typeof SCHOOL_ROLES)[number];

export const STAFF_CREATABLE_ROLES = [
  "supervisor",
  "clerk",
  "accountant",
] as const;
export type StaffCreatableRole = (typeof STAFF_CREATABLE_ROLES)[number];

export const STAFF_EDITABLE_ROLES = [
  "school_admin",
  "supervisor",
  "clerk",
  "accountant",
] as const;
export type StaffEditableRole = (typeof STAFF_EDITABLE_ROLES)[number];

export type SubscriptionStatus = "active" | "trial" | "expired" | "suspended";

export type SubscriptionLockReason =
  | "missing_school"
  | "suspended"
  | "expired"
  | "inactive";

export interface SchoolSummary {
  id: string;
  name: string;
  school_code: string;
  subscription_status: SubscriptionStatus | string;
  valid_until: string | null;
}

export interface UserProfile {
  id: string;
  full_name: string | null;
  email: string | null;
  role: UserRole;
  school_id: string | null;
  school: SchoolSummary | null;
}

export interface SubscriptionCheckResult {
  isValid: boolean;
  reason: SubscriptionLockReason | null;
  normalizedStatus: string;
  validUntilDate: string | null;
  todayDate: string;
}

export function isUserRole(value: unknown): value is UserRole {
  return (
    typeof value === "string" &&
    (USER_ROLES as readonly string[]).includes(value)
  );
}

export function isSchoolRole(value: UserRole): value is SchoolRole {
  return value !== "super_admin";
}

export function formatRoleLabel(role: UserRole): string {
  switch (role) {
    case "super_admin":
      return "Super Admin";
    case "school_admin":
      return "School Admin";
    case "supervisor":
      return "Supervisor";
    case "clerk":
      return "Clerk";
    case "teacher":
      return "Teacher";
    case "accountant":
      return "Accountant";
    case "staff":
      return "Staff";
  }
}
