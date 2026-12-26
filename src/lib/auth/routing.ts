import type {
  SchoolSummary,
  SubscriptionCheckResult,
  UserProfile,
} from "@/types/auth";

export type AppDestination =
  | "/super-admin"
  | "/dashboard"
  | "/teacher"
  | "/subscription-locked";

const ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;

/**
 * Returns today's calendar date in Asia/Kolkata (YYYY-MM-DD)
 * so school subscriptions align with IST.
 */
export function getTodayDateString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * Extracts YYYY-MM-DD from a DATE column or ISO timestamp string.
 */
export function extractDateOnly(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  const match = trimmed.match(ISO_DATE_PREFIX_RE);
  return match ? match[0] : null;
}

/**
 * Strictly validates that a school has status 'active' or 'trial'
 * AND valid_until >= today (YYYY-MM-DD, IST). Fails closed on missing data.
 */
export function evaluateSubscription(
  school: SchoolSummary | null,
  todayDate: string = getTodayDateString()
): SubscriptionCheckResult {
  if (!school) {
    return {
      isValid: false,
      reason: "missing_school",
      normalizedStatus: "unknown",
      validUntilDate: null,
      todayDate,
    };
  }

  const normalizedStatus = (school.subscription_status ?? "")
    .toString()
    .trim()
    .toLowerCase();
  const validUntilDate = extractDateOnly(school.valid_until);

  if (normalizedStatus === "suspended") {
    return {
      isValid: false,
      reason: "suspended",
      normalizedStatus,
      validUntilDate,
      todayDate,
    };
  }

  if (normalizedStatus === "expired") {
    return {
      isValid: false,
      reason: "expired",
      normalizedStatus,
      validUntilDate,
      todayDate,
    };
  }

  if (normalizedStatus !== "active" && normalizedStatus !== "trial") {
    return {
      isValid: false,
      reason: "inactive",
      normalizedStatus: normalizedStatus || "unknown",
      validUntilDate,
      todayDate,
    };
  }

  if (!validUntilDate || validUntilDate < todayDate) {
    return {
      isValid: false,
      reason: "expired",
      normalizedStatus,
      validUntilDate,
      todayDate,
    };
  }

  return {
    isValid: true,
    reason: null,
    normalizedStatus,
    validUntilDate,
    todayDate,
  };
}

export function resolveHomePath(profile: UserProfile): AppDestination {
  if (profile.role === "super_admin") {
    return "/super-admin";
  }

  const subscription = evaluateSubscription(profile.school);
  if (!subscription.isValid) {
    return "/subscription-locked";
  }

  return profile.role === "teacher" ? "/teacher" : "/dashboard";
}

export function formatDisplayDate(value: string | null | undefined): string {
  const dateOnly = extractDateOnly(value);
  if (!dateOnly) {
    return "Not set";
  }

  const [year, month, day] = dateOnly.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function getAuthErrorMessage(
  code: string | null | undefined
): string | null {
  switch (code) {
    case "config_missing":
      return "Supabase is not configured yet. Copy .env.local.example to .env.local and add your Supabase project keys.";
    case "profile_missing":
      return "Your user profile could not be found in the database. Please contact your administrator.";
    case "invalid_role":
      return "Your account has an unrecognized role. Please contact your administrator.";
    case "account_deactivated":
      return "Your account has been deactivated. Please contact your School Admin to reactivate access.";
    case "profile_error":
      return "Unable to verify your account profile right now. Please try signing in again or contact support.";
    case "session_expired":
      return "Your session has expired. Please sign in again.";
    default:
      return null;
  }
}
