import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadSessionSchoolJoin } from "@/lib/auth/require-school-user";
import { isSupabaseNetworkError } from "@/lib/auth/offline";
import { evaluateSubscription, extractDateOnly } from "@/lib/auth/routing";
import type { SchoolDetails, SchoolUserProfile } from "@/types/school";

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
  photo_url: string | null;
  is_active: boolean;
}

export interface TeacherSessionRecord {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
}

export interface TeacherContextPayload {
  user: { id: string; email: string };
  profile: SchoolUserProfile;
  school: SchoolDetails;
  teacher: TeacherRecord;
  session: TeacherSessionRecord;
  isOfflineFallback?: boolean;
}

export type RequireTeacherApiResult =
  | {
      authorized: true;
      supabase: SupabaseClient;
      user: { id: string; email: string };
      profile: SchoolUserProfile;
      school: SchoolDetails;
      teacher: TeacherRecord;
      session: TeacherSessionRecord;
    }
  | {
      authorized: false;
      response: NextResponse;
    };

/**
 * React-cache memoized lookup for teacher role, active school subscription,
 * linked `teachers` row, and current `academic_sessions` row.
 */
export const loadTeacherContext = cache(async () => {
  const loaded = await loadSessionSchoolJoin();

  if (loaded.status === "config_missing") {
    return { status: "config_missing" as const };
  }
  if (loaded.status === "unauthenticated") {
    return { status: "unauthenticated" as const };
  }
  if (loaded.status === "offline") {
    return {
      status: "offline" as const,
      userId: loaded.userId,
      authEmail: loaded.authEmail,
    };
  }
  if (loaded.status === "db_error" || loaded.status === "profile_missing") {
    return { status: "profile_missing" as const };
  }

  const { supabase, authEmail, profileRow } = loaded;

  if (profileRow.role === "super_admin") {
    return { status: "wrong_role" as const, redirectTo: "/super-admin" as const };
  }

  const joinedSchool = Array.isArray(profileRow.schools)
    ? profileRow.schools[0]
    : profileRow.schools;

  if (!joinedSchool || !profileRow.school_id || profileRow.is_active === false) {
    return { status: "locked" as const };
  }

  const normalizedSchool: SchoolDetails = {
    id: joinedSchool.id,
    school_code: joinedSchool.school_code,
    name: joinedSchool.name,
    logo_url: joinedSchool.logo_url,
    address: joinedSchool.address,
    phone: joinedSchool.phone,
    email: joinedSchool.email,
    plan_type: joinedSchool.plan_type,
    max_students: joinedSchool.max_students,
    subscription_status: joinedSchool.subscription_status,
    valid_until:
      extractDateOnly(joinedSchool.valid_until) ?? joinedSchool.valid_until,
    created_at: joinedSchool.created_at,
    updated_at: joinedSchool.updated_at,
  };

  const subscription = evaluateSubscription({
    id: normalizedSchool.id,
    name: normalizedSchool.name,
    school_code: normalizedSchool.school_code,
    subscription_status: normalizedSchool.subscription_status,
    valid_until: normalizedSchool.valid_until,
  });

  if (!subscription.isValid) {
    return { status: "locked" as const };
  }

  if (profileRow.role !== "teacher") {
    return { status: "wrong_role" as const, redirectTo: "/dashboard" as const };
  }

  // `academic_sessions` already came back in the single joined query from loadSessionSchoolJoin().
  let teacherData: TeacherRecord | null = null;
  let teacherError: { message: string } | null = null;
  try {
    const res = await supabase
      .from("teachers")
      .select(
        "id, school_id, user_profile_id, emp_code, full_name, email, phone, designation, specialization, photo_url, is_active"
      )
      .eq("school_id", profileRow.school_id)
      .eq("user_profile_id", profileRow.id)
      .eq("is_active", true)
      .maybeSingle<TeacherRecord>();
    teacherData = res.data;
    teacherError = res.error;
  } catch (err) {
    if (isSupabaseNetworkError(err)) {
      return {
        status: "offline" as const,
        userId: profileRow.id,
        authEmail: profileRow.email || authEmail,
      };
    }
    teacherError = { message: err instanceof Error ? err.message : "Database error" };
  }

  if (teacherError && isSupabaseNetworkError(teacherError)) {
    return {
      status: "offline" as const,
      userId: profileRow.id,
      authEmail: profileRow.email || authEmail,
    };
  }

  if (teacherError || !teacherData) {
    return {
      status: "teacher_missing" as const,
      message:
        teacherError?.message ||
        "No active teacher profile is linked to this login account. Please ask your School Admin to link your profile under Teachers & Staff.",
    };
  }

  const currentSession =
    loaded.sessions.find((s) => s.is_current) ?? loaded.sessions[0] ?? null;

  if (!currentSession) {
    return {
      status: "session_missing" as const,
      message: "No active academic session is configured for your school yet.",
    };
  }

  const schoolProfile: SchoolUserProfile = {
    id: profileRow.id,
    school_id: profileRow.school_id,
    full_name: profileRow.full_name,
    email: profileRow.email || authEmail,
    phone: profileRow.phone,
    emp_code: profileRow.emp_code,
    role: "teacher",
    is_active: profileRow.is_active,
  };

  return {
    status: "ok" as const,
    supabase,
    user: { id: profileRow.id, email: schoolProfile.email },
    profile: schoolProfile,
    school: normalizedSchool,
    teacher: teacherData,
    session: {
      id: currentSession.id,
      name: currentSession.name,
      start_date:
        extractDateOnly(currentSession.start_date) ?? currentSession.start_date,
      end_date:
        extractDateOnly(currentSession.end_date) ?? currentSession.end_date,
      is_current: currentSession.is_current,
    },
  };
});

/**
 * Server Component guard for `/teacher/layout.tsx` and `/teacher/**` pages.
 */
export async function requireTeacherPageContext(): Promise<TeacherContextPayload> {
  const ctx = await loadTeacherContext();
  if (ctx.status === "offline") {
    return {
      isOfflineFallback: true,
      user: { id: ctx.userId ?? "", email: ctx.authEmail },
      profile: {
        id: ctx.userId ?? "",
        school_id: "",
        full_name: "Offline Teacher",
        email: ctx.authEmail,
        phone: null,
        emp_code: null,
        role: "teacher",
        is_active: true,
      },
      school: {
        id: "",
        school_code: "",
        name: "Offline Mode",
        logo_url: null,
        address: null,
        phone: null,
        email: null,
        plan_type: "standard",
        max_students: 0,
        subscription_status: "active",
        valid_until: "",
        created_at: "",
        updated_at: "",
      },
      teacher: {
        id: "",
        school_id: "",
        user_profile_id: ctx.userId ?? null,
        emp_code: "",
        full_name: "Teacher",
        email: ctx.authEmail || null,
        phone: "",
        designation: "Teacher",
        specialization: null,
        photo_url: null,
        is_active: true,
      },
      session: {
        id: "",
        name: "",
        start_date: "",
        end_date: "",
        is_current: true,
      },
    };
  }
  if (ctx.status === "config_missing") redirect("/login?error=config_missing");
  if (ctx.status === "unauthenticated") redirect("/login");
  if (ctx.status === "profile_missing") redirect("/login?error=profile_missing");
  if (ctx.status === "locked") redirect("/subscription-locked");
  if (ctx.status === "wrong_role") redirect(ctx.redirectTo);
  if (ctx.status === "teacher_missing" || ctx.status === "session_missing") {
    redirect("/login?error=profile_error");
  }
  return {
    user: ctx.user,
    profile: ctx.profile,
    school: ctx.school,
    teacher: ctx.teacher,
    session: ctx.session,
  };
}

/**
 * Route Handler guard for all `/api/teacher/**` routes.
 */
export async function requireTeacherApi(): Promise<RequireTeacherApiResult> {
  const ctx = await loadTeacherContext();
  if (ctx.status === "config_missing") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Server configuration missing." },
        { status: 500 }
      ),
    };
  }
  if (ctx.status === "offline") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Offline — unable to reach Supabase.", offline: true },
        { status: 503 }
      ),
    };
  }
  if (ctx.status === "unauthenticated") {
    return {
      authorized: false,
      response: NextResponse.json({ error: "Unauthorized." }, { status: 401 }),
    };
  }
  if (ctx.status === "profile_missing" || ctx.status === "wrong_role") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden: Teacher access only." },
        { status: 403 }
      ),
    };
  }
  if (ctx.status === "locked") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "School subscription is inactive or expired." },
        { status: 403 }
      ),
    };
  }
  if (ctx.status === "teacher_missing" || ctx.status === "session_missing") {
    return {
      authorized: false,
      response: NextResponse.json({ error: ctx.message }, { status: 403 }),
    };
  }

  return {
    authorized: true,
    supabase: ctx.supabase,
    user: ctx.user,
    profile: ctx.profile,
    school: ctx.school,
    teacher: ctx.teacher,
    session: ctx.session,
  };
}

/**
 * Computes all class IDs assigned to a teacher in the current session
 * via `teacher_assignments` OR `timetable_entries`.
 */
export async function getTeacherAssignedClassIds(
  supabase: SupabaseClient,
  schoolId: string,
  sessionId: string,
  teacherId: string
): Promise<{
  classIds: string[];
  classTeacherClassIds: string[];
  assignmentPairs: { class_id: string; subject_id: string | null; is_class_teacher: boolean }[];
}> {
  const [assignRes, ttRes] = await Promise.all([
    supabase
      .from("teacher_assignments")
      .select("class_id, subject_id, is_class_teacher")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("teacher_id", teacherId)
      .returns<
        { class_id: string; subject_id: string | null; is_class_teacher: boolean }[]
      >(),
    supabase
      .from("timetable_entries")
      .select("class_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("teacher_id", teacherId)
      .returns<{ class_id: string }[]>(),
  ]);

  const set = new Set<string>();
  const ctSet = new Set<string>();
  for (const a of assignRes.data ?? []) {
    set.add(a.class_id);
    if (a.is_class_teacher) ctSet.add(a.class_id);
  }
  for (const t of ttRes.data ?? []) {
    set.add(t.class_id);
  }

  return {
    classIds: Array.from(set),
    classTeacherClassIds: Array.from(ctSet),
    assignmentPairs: assignRes.data ?? [],
  };
}
