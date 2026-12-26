import type { UserRole } from "@/types/auth";

/**
 * Shared client + server RBAC helpers for /dashboard/** route access
 * and sensitive student field redaction for the `clerk` role.
 */

const SUPERVISOR_PREFIXES = [
  "/dashboard/timetable",
  "/dashboard/substitutes",
  "/dashboard/attendance",
  "/dashboard/exams",
  "/dashboard/students",
  "/dashboard/classes",
  "/dashboard/subjects",
  "/dashboard/teachers",
  "/dashboard/parents",
  "/dashboard/logbook",
  "/dashboard/lesson-plans",
  "/dashboard/student-life",
  "/dashboard/notices",
  "/dashboard/calendar",
  "/dashboard/ptm",
  "/dashboard/support",
  "/dashboard/reports",
  "/dashboard/about",
];

const CLERK_PREFIXES = [
  "/dashboard/admissions",
  "/dashboard/students",
  "/dashboard/parents",
  "/dashboard/attendance",
  "/dashboard/tc",
  "/dashboard/tc-id",
  "/dashboard/id-cards",
  "/dashboard/notices",
  "/dashboard/documents",
  "/dashboard/calendar",
  "/dashboard/about",
];

const ACCOUNTANT_PREFIXES = [
  "/dashboard/fees",
  "/dashboard/accounts",
  "/dashboard/students",
  "/dashboard/parents",
  "/dashboard/documents",
  "/dashboard/reports",
  "/dashboard/about",
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function canAccessDashboardPath(
  role: UserRole | string,
  pathname: string
): boolean {
  // Exact dashboard home is allowed for all non-teacher school dashboard roles
  if (pathname === "/dashboard" || pathname === "/dashboard/") {
    return role !== "teacher" && role !== "super_admin";
  }

  // Staff & Roles Manager and Settings are strictly school_admin only
  if (
    matchesPrefix(pathname, "/dashboard/users") ||
    matchesPrefix(pathname, "/dashboard/settings") ||
    matchesPrefix(pathname, "/dashboard/logs") ||
    matchesPrefix(pathname, "/dashboard/import")
  ) {
    return role === "school_admin";
  }

  if (role === "school_admin") return true;

  if (role === "supervisor") {
    return SUPERVISOR_PREFIXES.some((p) => matchesPrefix(pathname, p));
  }

  if (role === "clerk") {
    return CLERK_PREFIXES.some((p) => matchesPrefix(pathname, p));
  }

  if (role === "accountant") {
    return ACCOUNTANT_PREFIXES.some((p) => matchesPrefix(pathname, p));
  }

  if (role === "staff") {
    return CLERK_PREFIXES.some((p) => matchesPrefix(pathname, p));
  }

  return false;
}

export const CLERK_REDACTED_STUDENT_FIELDS = [
  "aadhaar_no",
  "bank_account_no",
  "bank_ifsc",
  "medical_notes",
] as const;

/**
 * Strips sensitive fields server-side so they never appear in JSON payloads
 * returned to `clerk` users.
 */
export function stripSensitiveStudentFieldsForClerk<T extends object>(
  record: T
): Omit<T, "aadhaar_no" | "bank_account_no" | "bank_ifsc" | "medical_notes"> {
  const copy = { ...record } as Record<string, unknown>;
  for (const key of CLERK_REDACTED_STUDENT_FIELDS) {
    delete copy[key];
  }
  return copy as Omit<
    T,
    "aadhaar_no" | "bank_account_no" | "bank_ifsc" | "medical_notes"
  >;
}

/**
 * Returns role badge Tailwind classes for consistent UI display across the ERP.
 */
export function getRoleBadgeClasses(role: string): string {
  switch (role) {
    case "school_admin":
      return "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800";
    case "supervisor":
      return "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800";
    case "clerk":
      return "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800";
    case "accountant":
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800";
    case "teacher":
      return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
  }
}
