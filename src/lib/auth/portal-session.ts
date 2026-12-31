import "server-only";

import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { evaluateSubscription, extractDateOnly } from "@/lib/auth/routing";
import { isValidUuid } from "@/lib/super-admin/validation";
import type {
  PortalChildSummary,
  PortalFamilySummary,
  PortalMode,
  PortalSchoolBranding,
  PortalSessionContext,
  PortalSessionPayload,
} from "@/types/portal";

export const PORTAL_COOKIE_NAME = "nz_portal_session";
export const PORTAL_COOKIE_MAX_AGE = 14 * 24 * 60 * 60; // 14 days

const PIN_RE = /^\d{4}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function getSigningSecret(): string {
  const secret =
    process.env.PORTAL_SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!secret) {
    throw new Error(
      "Missing PORTAL_SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY for portal sessions."
    );
  }
  return secret;
}

export function normalizePortalPhone(raw: unknown): string {
  const digits = String(raw ?? "").replace(/[^\d]/g, "");
  if (digits.length < 10) return "";
  return digits.slice(-10);
}

export function isValidPortalPin(pin: string): boolean {
  return PIN_RE.test(pin);
}

export function isValidPortalDob(dob: string): boolean {
  if (!ISO_DATE_RE.test(dob)) return false;
  const [y, m, d] = dob.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function hashPortalPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pin, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPortalPin(pin: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, "hex");
    const derived = crypto.scryptSync(pin, salt, keyBuf.length);
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function hashPortalPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPortalPassword(
  password: string,
  storedHash: string | null
): boolean {
  return verifyPortalPin(password, storedHash);
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signPayload(payloadB64Url: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(payloadB64Url)
    .digest("base64url");
}

export function createPortalSessionToken(params: {
  schoolId: string;
  familyId: string;
  studentId?: string;
  mode: PortalMode;
}): string {
  const exp = Math.floor(Date.now() / 1000) + PORTAL_COOKIE_MAX_AGE;
  const payload: PortalSessionPayload = {
    schoolId: params.schoolId,
    familyId: params.familyId,
    ...(params.mode === "student" && params.studentId
      ? { studentId: params.studentId }
      : {}),
    mode: params.mode,
    exp,
  };
  const payloadB64Url = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = signPayload(payloadB64Url);
  return `${payloadB64Url}.${sig}`;
}

export function verifyPortalSessionToken(
  token: string | undefined | null
): PortalSessionPayload | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf(".")) return null;

  const payloadB64Url = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payloadB64Url || !sig) return null;

  let expectedSig: string;
  try {
    expectedSig = signPayload(payloadB64Url);
  } catch {
    return null;
  }

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64Url, "base64url").toString("utf8")
    ) as Partial<PortalSessionPayload>;

    if (
      !parsed ||
      typeof parsed.schoolId !== "string" ||
      typeof parsed.familyId !== "string" ||
      !isValidUuid(parsed.schoolId) ||
      !isValidUuid(parsed.familyId) ||
      (parsed.mode !== "parent" && parsed.mode !== "student") ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    if (parsed.mode === "student") {
      if (typeof parsed.studentId !== "string" || !isValidUuid(parsed.studentId)) {
        return null;
      }
    } else if (
      parsed.studentId !== undefined &&
      (typeof parsed.studentId !== "string" || !isValidUuid(parsed.studentId))
    ) {
      return null;
    }

    return {
      schoolId: parsed.schoolId,
      familyId: parsed.familyId,
      ...(typeof parsed.studentId === "string"
        ? { studentId: parsed.studentId }
        : {}),
      mode: parsed.mode,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function setPortalSessionCookie(
  response: NextResponse,
  token: string
): void {
  response.cookies.set(PORTAL_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: PORTAL_COOKIE_MAX_AGE,
  });
}

export function clearPortalSessionCookie(response: NextResponse): void {
  response.cookies.set(PORTAL_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export interface AuthenticatedPortalContext {
  supabaseAdmin: SupabaseClient;
  session: PortalSessionPayload;
  school: PortalSchoolBranding;
  family: PortalFamilySummary & { primary_phone: string; whatsapp_number: string | null };
  activeSession: {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
  } | null;
  children: PortalChildSummary[];
}

export async function loadPortalChildrenAndSession(
  supabaseAdmin: SupabaseClient,
  schoolId: string,
  familyId: string,
  restrictStudentId?: string | null
): Promise<{
  activeSession: {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
  } | null;
  children: PortalChildSummary[];
}> {
  let studentsQuery = supabaseAdmin
    .from("students")
    .select(
      "id, full_name, admission_no, scholar_no, gender, dob, photo_url, status"
    )
    .eq("school_id", schoolId)
    .eq("family_id", familyId)
    .eq("status", "active")
    .order("admission_date", { ascending: true })
    .order("full_name", { ascending: true });

  if (restrictStudentId) {
    studentsQuery = studentsQuery.eq("id", restrictStudentId);
  }

  const [sessionsRes, studentsRes, classesRes] = await Promise.all([
    supabaseAdmin
      .from("academic_sessions")
      .select("id, name, start_date, end_date, is_current")
      .eq("school_id", schoolId)
      .order("is_current", { ascending: false })
      .order("start_date", { ascending: false })
      .returns<
        {
          id: string;
          name: string;
          start_date: string;
          end_date: string;
          is_current: boolean;
        }[]
      >(),
    studentsQuery.returns<
      {
        id: string;
        full_name: string;
        admission_no: string;
        scholar_no: string | null;
        gender: string | null;
        dob: string | null;
        photo_url: string | null;
        status: string;
      }[]
    >(),
    supabaseAdmin
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string; section: string }[]>(),
  ]);

  const rawSession =
    (sessionsRes.data ?? []).find((s) => s.is_current) ??
    (sessionsRes.data ?? [])[0] ??
    null;

  const activeSession = rawSession
    ? {
        id: rawSession.id,
        name: rawSession.name,
        start_date: extractDateOnly(rawSession.start_date) ?? rawSession.start_date,
        end_date: extractDateOnly(rawSession.end_date) ?? rawSession.end_date,
      }
    : null;

  const rawStudents = studentsRes.data ?? [];
  if (rawStudents.length === 0) {
    return { activeSession, children: [] };
  }

  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const studentIds = rawStudents.map((s) => s.id);

  let enrollMap = new Map<string, { class_id: string; roll_no: string | null }>();
  const classTeacherNameByClass = new Map<string, string>();

  if (activeSession) {
    const { data: enrollData } = await supabaseAdmin
      .from("student_enrollments")
      .select("student_id, class_id, roll_no")
      .eq("school_id", schoolId)
      .eq("academic_session_id", activeSession.id)
      .in("student_id", studentIds)
      .returns<{ student_id: string; class_id: string; roll_no: string | null }[]>();

    enrollMap = new Map((enrollData ?? []).map((e) => [e.student_id, e]));
    const classIds = Array.from(
      new Set((enrollData ?? []).map((e) => e.class_id))
    );

    if (classIds.length > 0) {
      const { data: ctAssign } = await supabaseAdmin
        .from("teacher_assignments")
        .select("class_id, teacher_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", activeSession.id)
        .eq("is_class_teacher", true)
        .in("class_id", classIds)
        .returns<{ class_id: string; teacher_id: string }[]>();

      const teacherIds = Array.from(
        new Set((ctAssign ?? []).map((a) => a.teacher_id))
      );
      if (teacherIds.length > 0) {
        const { data: tRows } = await supabaseAdmin
          .from("teachers")
          .select("id, full_name")
          .eq("school_id", schoolId)
          .in("id", teacherIds)
          .returns<{ id: string; full_name: string }[]>();
        const tMap = new Map((tRows ?? []).map((t) => [t.id, t.full_name]));
        for (const a of ctAssign ?? []) {
          const name = tMap.get(a.teacher_id);
          if (name && !classTeacherNameByClass.has(a.class_id)) {
            classTeacherNameByClass.set(a.class_id, name);
          }
        }
      }
    }
  }

  const children: PortalChildSummary[] = rawStudents.map((s) => {
    const enroll = enrollMap.get(s.id);
    const cls = enroll ? classMap.get(enroll.class_id) : undefined;
    return {
      id: s.id,
      full_name: s.full_name,
      admission_no: s.admission_no,
      scholar_no: s.scholar_no,
      gender: s.gender,
      dob: extractDateOnly(s.dob),
      photo_url: s.photo_url,
      class_id: enroll?.class_id ?? null,
      class_name: cls?.name ?? null,
      class_section: cls?.section ?? null,
      class_label: cls ? `${cls.name} - ${cls.section}` : "Not Enrolled",
      roll_no: enroll?.roll_no ?? null,
      class_teacher_name: enroll
        ? classTeacherNameByClass.get(enroll.class_id) ?? null
        : null,
    };
  });

  return { activeSession, children };
}

export async function getVerifiedPortalContext(): Promise<
  | { ok: true; ctx: AuthenticatedPortalContext }
  | { ok: false; status: number; error: string }
> {
  const cookieStore = await cookies();
  const token = cookieStore.get(PORTAL_COOKIE_NAME)?.value;
  const session = verifyPortalSessionToken(token);

  if (!session) {
    return { ok: false, status: 401, error: "Portal session expired or invalid." };
  }

  const supabaseAdmin = createAdminClient();

  const [schoolRes, settingsRes, familyRes, loaded] = await Promise.all([
    supabaseAdmin
      .from("schools")
      .select(
        "id, school_code, name, logo_url, address, phone, subscription_status, valid_until"
      )
      .eq("id", session.schoolId)
      .maybeSingle<{
        id: string;
        school_code: string;
        name: string;
        logo_url: string | null;
        address: string | null;
        phone: string | null;
        subscription_status: string;
        valid_until: string;
      }>(),
    supabaseAdmin
      .from("school_settings")
      .select("tagline")
      .eq("school_id", session.schoolId)
      .maybeSingle<{ tagline: string | null }>(),
    supabaseAdmin
      .from("families")
      .select(
        "id, family_code, father_name, mother_name, primary_phone, whatsapp_number, portal_enabled, portal_pin_hash, portal_last_login"
      )
      .eq("id", session.familyId)
      .eq("school_id", session.schoolId)
      .maybeSingle<{
        id: string;
        family_code: string;
        father_name: string;
        mother_name: string | null;
        primary_phone: string;
        whatsapp_number: string | null;
        portal_enabled: boolean | null;
        portal_pin_hash: string | null;
        portal_last_login: string | null;
      }>(),
    loadPortalChildrenAndSession(
      supabaseAdmin,
      session.schoolId,
      session.familyId,
      session.mode === "student" ? session.studentId ?? null : null
    ),
  ]);

  if (schoolRes.error || !schoolRes.data) {
    return { ok: false, status: 401, error: "School account not found." };
  }

  const sub = evaluateSubscription({
    id: schoolRes.data.id,
    school_code: schoolRes.data.school_code,
    name: schoolRes.data.name,
    subscription_status: schoolRes.data.subscription_status,
    valid_until: schoolRes.data.valid_until,
  });
  if (!sub.isValid) {
    return {
      ok: false,
      status: 403,
      error:
        "School portal is currently unavailable because the school subscription is suspended or expired.",
    };
  }

  if (familyRes.error || !familyRes.data) {
    return { ok: false, status: 401, error: "Family account not found." };
  }

  if (familyRes.data.portal_enabled === false) {
    return {
      ok: false,
      status: 403,
      error:
        "Portal access has been disabled for your family. Please contact the school office.",
    };
  }

  if (loaded.children.length === 0) {
    return {
      ok: false,
      status: 403,
      error: "No active student record is linked to this portal session.",
    };
  }

  return {
    ok: true,
    ctx: {
      supabaseAdmin,
      session,
      school: {
        id: schoolRes.data.id,
        school_code: schoolRes.data.school_code,
        name: schoolRes.data.name,
        logo_url: schoolRes.data.logo_url,
        phone: schoolRes.data.phone,
        address: schoolRes.data.address,
        tagline: settingsRes.data?.tagline ?? null,
      },
      family: {
        id: familyRes.data.id,
        family_code: familyRes.data.family_code,
        father_name: familyRes.data.father_name,
        mother_name: familyRes.data.mother_name,
        primary_phone: familyRes.data.primary_phone,
        whatsapp_number: familyRes.data.whatsapp_number,
        has_pin: Boolean(familyRes.data.portal_pin_hash),
        portal_last_login: familyRes.data.portal_last_login,
      },
      activeSession: loaded.activeSession,
      children: loaded.children,
    },
  };
}

export async function requirePortalSession(options?: {
  parentOnly?: boolean;
}): Promise<
  | { authorized: true; ctx: AuthenticatedPortalContext }
  | { authorized: false; response: NextResponse }
> {
  const result = await getVerifiedPortalContext();
  if (!result.ok) {
    return {
      authorized: false,
      response: NextResponse.json({ error: result.error }, { status: result.status }),
    };
  }

  if (options?.parentOnly && result.ctx.session.mode !== "parent") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "This section is available in Parent Mode only." },
        { status: 403 }
      ),
    };
  }

  return { authorized: true, ctx: result.ctx };
}

export function resolveAuthorizedPortalChild(
  ctx: AuthenticatedPortalContext,
  requestedStudentId: string | null | undefined
):
  | { ok: true; child: PortalChildSummary }
  | { ok: false; response: NextResponse } {
  const trimmed = (requestedStudentId ?? "").trim();

  if (ctx.session.mode === "student") {
    const lockedId = ctx.session.studentId;
    if (trimmed && trimmed !== lockedId) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Forbidden: You can only view your own student profile." },
          { status: 403 }
        ),
      };
    }
    const found = ctx.children.find((c) => c.id === lockedId) ?? ctx.children[0];
    return { ok: true, child: found };
  }

  if (trimmed) {
    if (!isValidUuid(trimmed)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Invalid studentId parameter." },
          { status: 400 }
        ),
      };
    }
    const match = ctx.children.find((c) => c.id === trimmed);
    if (!match) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Forbidden: Student does not belong to your family." },
          { status: 403 }
        ),
      };
    }
    return { ok: true, child: match };
  }

  return { ok: true, child: ctx.children[0] };
}

export function toPublicPortalSessionContext(
  ctx: AuthenticatedPortalContext
): PortalSessionContext {
  return {
    mode: ctx.session.mode,
    school: ctx.school,
    family: {
      id: ctx.family.id,
      family_code: ctx.family.family_code,
      father_name: ctx.family.father_name,
      mother_name: ctx.family.mother_name,
      has_pin: ctx.family.has_pin,
      portal_last_login: ctx.family.portal_last_login,
    },
    session: ctx.activeSession,
    children: ctx.children,
    lockedStudentId:
      ctx.session.mode === "student" ? ctx.session.studentId ?? null : null,
  };
}
