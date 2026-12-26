import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { extractDateOnly, getTodayDateString } from "@/lib/auth/routing";
import { diffDaysFromToday } from "@/lib/super-admin/validation";
import type {
  AcademicSessionSummary,
  PrimaryAdminSummary,
  SchoolDirectoryItem,
  SchoolsListResponse,
  SchoolSubscriptionStatus,
  SchoolsSummaryCounts,
} from "@/types/super-admin";

export interface RawSchoolRecord {
  id: string;
  school_code: string;
  name: string;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  plan_type: string;
  max_students: number;
  subscription_status: string;
  valid_until: string;
  created_at: string;
  updated_at: string;
}

interface RawSessionRecord {
  id: string;
  school_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  created_at: string;
}

interface RawAdminRecord {
  id: string;
  school_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  created_at: string;
}

interface RawPaymentSummaryRow {
  amount: number | string;
  created_at: string;
}

export function deriveEffectiveStatus(
  rawStatus: string,
  validUntilDate: string,
  todayDate: string
): SchoolSubscriptionStatus {
  const normalized = rawStatus.trim().toLowerCase();
  if (normalized === "suspended") {
    return "suspended";
  }
  if (normalized === "expired") {
    return "expired";
  }
  if (validUntilDate < todayDate) {
    return "expired";
  }
  if (normalized === "trial") {
    return "trial";
  }
  if (normalized === "active") {
    return "active";
  }
  return "expired";
}

export function toSchoolDirectoryItem(
  row: RawSchoolRecord,
  currentSession: AcademicSessionSummary | null,
  primaryAdmin: PrimaryAdminSummary | null,
  todayDate: string,
  studentCount = 0,
  teacherCount = 0
): SchoolDirectoryItem {
  const validUntilDate = extractDateOnly(row.valid_until) ?? row.valid_until;
  const effectiveStatus = deriveEffectiveStatus(
    row.subscription_status,
    validUntilDate,
    todayDate
  );
  const daysUntilExpiry = diffDaysFromToday(validUntilDate, todayDate);

  return {
    id: row.id,
    school_code: row.school_code,
    name: row.name,
    logo_url: row.logo_url,
    address: row.address,
    phone: row.phone,
    email: row.email,
    plan_type: row.plan_type,
    max_students: row.max_students,
    subscription_status: row.subscription_status,
    effective_status: effectiveStatus,
    valid_until: validUntilDate,
    days_until_expiry: daysUntilExpiry,
    created_at: row.created_at,
    updated_at: row.updated_at,
    current_session: currentSession,
    primary_admin: primaryAdmin,
    student_count: studentCount,
    teacher_count: teacherCount,
  };
}

export function computeSchoolsSummary(
  schools: SchoolDirectoryItem[],
  revenueAllTime = 0,
  revenueThisMonth = 0,
  totalPaymentsCount = 0
): SchoolsSummaryCounts {
  let active = 0;
  let trial = 0;
  let expiringSoon = 0;
  let suspended = 0;
  let expired = 0;
  let totalStudents = 0;
  let totalTeachers = 0;

  for (const school of schools) {
    totalStudents += school.student_count;
    totalTeachers += school.teacher_count;

    if (school.effective_status === "suspended") {
      suspended += 1;
    } else if (school.effective_status === "expired") {
      expired += 1;
    } else if (school.effective_status === "trial") {
      trial += 1;
      if (school.days_until_expiry >= 0 && school.days_until_expiry <= 7) {
        expiringSoon += 1;
      }
    } else if (school.effective_status === "active") {
      active += 1;
      if (school.days_until_expiry >= 0 && school.days_until_expiry <= 7) {
        expiringSoon += 1;
      }
    }
  }

  return {
    total: schools.length,
    active,
    trial,
    expiringSoon,
    locked: suspended + expired,
    suspended,
    expired,
    totalStudents,
    totalTeachers,
    revenueAllTime,
    revenueThisMonth,
    totalPaymentsCount,
  };
}

function getIstMonthPrefix(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp.slice(0, 7);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).format(date);
}

/**
 * Fetches all schools with their current academic session, primary admin,
 * active student/teacher counts, and platform revenue aggregates.
 * Caller MUST verify `super_admin` role BEFORE passing the admin Supabase client here.
 */
export async function getSchoolsDirectory(
  supabaseAdmin: SupabaseClient
): Promise<SchoolsListResponse> {
  const today = getTodayDateString();
  const currentMonthPrefix = today.slice(0, 7);

  const [schoolsRes, paymentsRes] = await Promise.all([
    supabaseAdmin
      .from("schools")
      .select(
        "id, school_code, name, logo_url, address, phone, email, plan_type, max_students, subscription_status, valid_until, created_at, updated_at"
      )
      .order("created_at", { ascending: false })
      .returns<RawSchoolRecord[]>(),
    supabaseAdmin
      .from("platform_payments")
      .select("amount, created_at")
      .returns<RawPaymentSummaryRow[]>(),
  ]);

  if (schoolsRes.error) {
    throw new Error(`Failed to fetch schools: ${schoolsRes.error.message}`);
  }

  let revenueAllTime = 0;
  let revenueThisMonth = 0;
  const paymentRows = paymentsRes.data ?? [];
  for (const row of paymentRows) {
    const amt = Number(row.amount) || 0;
    revenueAllTime += amt;
    if (getIstMonthPrefix(row.created_at) === currentMonthPrefix) {
      revenueThisMonth += amt;
    }
  }

  const schoolsList = schoolsRes.data ?? [];
  if (schoolsList.length === 0) {
    return {
      schools: [],
      summary: computeSchoolsSummary(
        [],
        revenueAllTime,
        revenueThisMonth,
        paymentRows.length
      ),
      today,
    };
  }

  const schoolIds = schoolsList.map((s) => s.id);
  const useHeadCounts = schoolIds.length <= 25;

  const [sessionsRes, adminsRes, countResults] = await Promise.all([
    supabaseAdmin
      .from("academic_sessions")
      .select("id, school_id, name, start_date, end_date, is_current, created_at")
      .in("school_id", schoolIds)
      .eq("is_current", true)
      .order("created_at", { ascending: false })
      .returns<RawSessionRecord[]>(),
    supabaseAdmin
      .from("user_profiles")
      .select("id, school_id, full_name, email, phone, is_active, created_at")
      .in("school_id", schoolIds)
      .eq("role", "school_admin")
      .order("created_at", { ascending: true })
      .returns<RawAdminRecord[]>(),
    useHeadCounts
      ? Promise.all(
          schoolIds.map(async (sid) => {
            const [sCount, tCount] = await Promise.all([
              supabaseAdmin
                .from("students")
                .select("id", { count: "exact", head: true })
                .eq("school_id", sid)
                .eq("status", "active"),
              supabaseAdmin
                .from("teachers")
                .select("id", { count: "exact", head: true })
                .eq("school_id", sid)
                .eq("is_active", true),
            ]);
            return {
              schoolId: sid,
              students: sCount.count ?? 0,
              teachers: tCount.count ?? 0,
            };
          })
        )
      : Promise.all([
          supabaseAdmin
            .from("students")
            .select("school_id")
            .in("school_id", schoolIds)
            .eq("status", "active")
            .returns<{ school_id: string }[]>(),
          supabaseAdmin
            .from("teachers")
            .select("school_id")
            .in("school_id", schoolIds)
            .eq("is_active", true)
            .returns<{ school_id: string }[]>(),
        ]).then(([sRes, tRes]) => {
          const sMap = new Map<string, number>();
          for (const s of sRes.data ?? []) {
            sMap.set(s.school_id, (sMap.get(s.school_id) ?? 0) + 1);
          }
          const tMap = new Map<string, number>();
          for (const t of tRes.data ?? []) {
            tMap.set(t.school_id, (tMap.get(t.school_id) ?? 0) + 1);
          }
          return schoolIds.map((sid) => ({
            schoolId: sid,
            students: sMap.get(sid) ?? 0,
            teachers: tMap.get(sid) ?? 0,
          }));
        }),
  ]);

  if (sessionsRes.error) {
    throw new Error(
      `Failed to fetch academic sessions: ${sessionsRes.error.message}`
    );
  }
  if (adminsRes.error) {
    throw new Error(
      `Failed to fetch school admins: ${adminsRes.error.message}`
    );
  }

  const sessionMap = new Map<string, AcademicSessionSummary>();
  for (const session of sessionsRes.data ?? []) {
    if (!sessionMap.has(session.school_id)) {
      sessionMap.set(session.school_id, {
        id: session.id,
        name: session.name,
        start_date: extractDateOnly(session.start_date) ?? session.start_date,
        end_date: extractDateOnly(session.end_date) ?? session.end_date,
        is_current: session.is_current,
      });
    }
  }

  const adminMap = new Map<string, PrimaryAdminSummary>();
  for (const admin of adminsRes.data ?? []) {
    if (!adminMap.has(admin.school_id)) {
      adminMap.set(admin.school_id, {
        id: admin.id,
        full_name: admin.full_name,
        email: admin.email,
        phone: admin.phone,
        is_active: admin.is_active,
      });
    }
  }

  const studentCounts = new Map<string, number>();
  const teacherCounts = new Map<string, number>();
  for (const row of countResults) {
    studentCounts.set(row.schoolId, row.students);
    teacherCounts.set(row.schoolId, row.teachers);
  }

  const items = schoolsList.map((row) =>
    toSchoolDirectoryItem(
      row,
      sessionMap.get(row.id) ?? null,
      adminMap.get(row.id) ?? null,
      today,
      studentCounts.get(row.id) ?? 0,
      teacherCounts.get(row.id) ?? 0
    )
  );

  return {
    schools: items,
    summary: computeSchoolsSummary(
      items,
      revenueAllTime,
      revenueThisMonth,
      paymentRows.length
    ),
    today,
  };
}
