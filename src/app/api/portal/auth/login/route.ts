import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { evaluateSubscription } from "@/lib/auth/routing";
import {
  createPortalSessionToken,
  hashPortalPassword,
  loadPortalChildrenAndSession,
  normalizePortalPhone,
  setPortalSessionCookie,
  verifyPortalPassword,
} from "@/lib/auth/portal-session";
import { escapeLike } from "@/lib/school/academics-validation";
import { isValidUuid } from "@/lib/super-admin/validation";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FamilyAuthRow {
  id: string;
  school_id: string;
  family_code: string;
  father_name: string;
  mother_name: string | null;
  primary_phone: string;
  alt_phone: string | null;
  whatsapp_number: string | null;
  email: string | null;
  portal_enabled: boolean | null;
  portal_pin_hash: string | null;
  portal_password_hash: string | null;
  portal_last_login: string | null;
}

interface SchoolLookupRow {
  id: string;
  school_code: string;
  name: string;
  logo_url: string | null;
  phone: string | null;
  address: string | null;
  subscription_status: string;
  valid_until: string;
}

function parseIdentifier(raw: unknown): {
  type: "email" | "phone";
  value: string;
} | null {
  const str = String(raw ?? "").trim();
  if (!str) return null;
  if (str.includes("@")) {
    const email = str.toLowerCase();
    return EMAIL_RE.test(email) ? { type: "email", value: email } : null;
  }
  const phone = normalizePortalPhone(str);
  return phone ? { type: "phone", value: phone } : null;
}

function matchesChildFirstName(
  studentFullName: string,
  inputFirstName: string
): boolean {
  const query = inputFirstName
    .trim()
    .toLowerCase()
    .replace(/[^a-z\u0900-\u097f]/g, "");
  if (query.length < 2) return false;
  const normalizedFull = studentFullName.trim().toLowerCase();
  const parts = normalizedFull
    .split(/\s+/)
    .map((p) => p.replace(/[^a-z\u0900-\u097f]/g, ""))
    .filter(Boolean);
  return (
    parts.some((p) => p === query || p.startsWith(query) || (query.length >= 3 && p.includes(query))) ||
    (query.length >= 3 && normalizedFull.includes(query))
  );
}

async function lookupFamiliesByIdentifier(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  parsed: { type: "email" | "phone"; value: string },
  schoolIdFilter?: string | null
): Promise<{
  families: FamilyAuthRow[];
  schoolMap: Map<string, SchoolLookupRow>;
}> {
  let query = supabaseAdmin
    .from("families")
    .select(
      "id, school_id, family_code, father_name, mother_name, primary_phone, alt_phone, whatsapp_number, email, portal_enabled, portal_pin_hash, portal_password_hash, portal_last_login"
    );

  if (parsed.type === "email") {
    query = query.ilike("email", escapeLike(parsed.value));
  } else {
    query = query.or(
      `primary_phone.eq.${parsed.value},whatsapp_number.eq.${parsed.value},alt_phone.eq.${parsed.value}`
    );
  }

  if (schoolIdFilter && isValidUuid(schoolIdFilter)) {
    query = query.eq("school_id", schoolIdFilter);
  }

  const { data: rows } = await query.limit(20).returns<FamilyAuthRow[]>();
  const families = rows ?? [];
  if (families.length === 0) {
    return { families: [], schoolMap: new Map() };
  }

  const schoolIds = Array.from(new Set(families.map((f) => f.school_id)));
  const { data: schools } = await supabaseAdmin
    .from("schools")
    .select(
      "id, school_code, name, logo_url, phone, address, subscription_status, valid_until"
    )
    .in("id", schoolIds)
    .returns<SchoolLookupRow[]>();

  const schoolMap = new Map<string, SchoolLookupRow>();
  for (const s of schools ?? []) {
    const sub = evaluateSubscription({
      id: s.id,
      school_code: s.school_code,
      name: s.name,
      subscription_status: s.subscription_status,
      valid_until: s.valid_until,
    });
    if (sub.isValid) {
      schoolMap.set(s.id, s);
    }
  }

  const activeSchoolFamilies = families.filter((f) =>
    schoolMap.has(f.school_id)
  );
  return { families: activeSchoolFamilies, schoolMap };
}

async function issuePortalSessionResponse(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  school: SchoolLookupRow,
  family: FamilyAuthRow
) {
  const loaded = await loadPortalChildrenAndSession(
    supabaseAdmin,
    school.id,
    family.id
  );
  if (loaded.children.length === 0) {
    return NextResponse.json(
      {
        error:
          "No active students are linked to this family account. Please contact the school office.",
      },
      { status: 403 }
    );
  }

  const { data: settings } = await supabaseAdmin
    .from("school_settings")
    .select("tagline")
    .eq("school_id", school.id)
    .maybeSingle<{ tagline: string | null }>();

  const nowIso = new Date().toISOString();
  await supabaseAdmin
    .from("families")
    .update({ portal_last_login: nowIso })
    .eq("id", family.id)
    .eq("school_id", school.id);

  const token = createPortalSessionToken({
    schoolId: school.id,
    familyId: family.id,
    mode: "parent",
  });

  const response = NextResponse.json(
    {
      ok: true,
      mode: "parent",
      school: {
        id: school.id,
        school_code: school.school_code,
        name: school.name,
        logo_url: school.logo_url,
        phone: school.phone,
        address: school.address,
        tagline: settings?.tagline ?? null,
      },
      family: {
        id: family.id,
        family_code: family.family_code,
        father_name: family.father_name,
        mother_name: family.mother_name,
        has_pin: Boolean(family.portal_pin_hash),
        has_password: true,
        portal_last_login: nowIso,
      },
      children: loaded.children,
    },
    { status: 200 }
  );
  setPortalSessionCookie(response, token);
  return response;
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const action = String(body.action ?? "login").trim().toLowerCase();
  const parsed = parseIdentifier(body.identifier ?? body.phone ?? body.email);
  const schoolIdFilter =
    typeof body.schoolId === "string" && isValidUuid(body.schoolId)
      ? body.schoolId
      : null;

  if (!parsed) {
    return NextResponse.json(
      {
        error:
          "Please enter a valid Email Address or registered 10-digit Mobile Number.",
      },
      { status: 400 }
    );
  }

  const supabaseAdmin = createAdminClient();
  const { families, schoolMap } = await lookupFamiliesByIdentifier(
    supabaseAdmin,
    parsed,
    schoolIdFilter
  );

  if (families.length === 0) {
    return NextResponse.json(
      {
        error:
          "No active parent account found for this Email or Mobile Number. Please check with your school office.",
      },
      { status: 404 }
    );
  }

  // Deduplicate schools for picker (only exposing school name & city/address snippet)
  const distinctSchools = Array.from(
    new Map(
      families
        .map((f) => schoolMap.get(f.school_id))
        .filter((s): s is SchoolLookupRow => Boolean(s))
        .map((s) => [
          s.id,
          { id: s.id, name: s.name, address: s.address ?? null },
        ])
    ).values()
  );

  /* ---- ACTION 1: CHECK IF FIRST-TIME PARENT NEEDS PASSWORD SETUP ---- */
  if (action === "check_first_time") {
    if (distinctSchools.length > 1 && !schoolIdFilter) {
      return NextResponse.json(
        {
          ok: true,
          requiresSchoolSelection: true,
          schools: distinctSchools,
        },
        { status: 200 }
      );
    }

    const enabledFamilies = families.filter((f) => f.portal_enabled !== false);
    if (enabledFamilies.length === 0) {
      return NextResponse.json(
        {
          error:
            "Portal access is currently disabled for this family. Please contact the school office.",
        },
        { status: 403 }
      );
    }

    const needsPasswordSetup = enabledFamilies.some(
      (f) => !f.portal_password_hash
    );
    const chosenSchool = schoolMap.get(enabledFamilies[0].school_id)!;

    return NextResponse.json(
      {
        ok: true,
        needsPasswordSetup,
        schoolId: chosenSchool.id,
        schoolName: chosenSchool.name,
      },
      { status: 200 }
    );
  }

  /* ---- ACTION 2: FIRST-TIME PASSWORD SETUP (Child's First Name Verification) ---- */
  if (action === "setup_password") {
    const childFirstName = String(body.childFirstName ?? "").trim();
    const password = String(body.password ?? "");
    const confirmPassword = String(body.confirmPassword ?? password);

    if (childFirstName.length < 2) {
      return NextResponse.json(
        { error: "Please enter any child's first name to verify your account." },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: "Please choose a password with at least 6 characters." },
        { status: 400 }
      );
    }
    if (password !== confirmPassword) {
      return NextResponse.json(
        { error: "Password and Confirm Password do not match." },
        { status: 400 }
      );
    }

    if (distinctSchools.length > 1 && !schoolIdFilter) {
      return NextResponse.json(
        {
          ok: false,
          requiresSchoolSelection: true,
          schools: distinctSchools,
          error: "Please select your child's school to continue.",
        },
        { status: 409 }
      );
    }

    const eligibleFamilies = families.filter((f) => f.portal_enabled !== false);
    if (eligibleFamilies.length === 0) {
      return NextResponse.json(
        {
          error:
            "Portal access is currently disabled for this family. Please contact the school office.",
        },
        { status: 403 }
      );
    }

    const withoutPassword = eligibleFamilies.filter(
      (f) => !f.portal_password_hash
    );
    if (withoutPassword.length === 0) {
      return NextResponse.json(
        {
          error:
            "A password is already set for this account. Please sign in with your password, or ask the school office to reset it.",
        },
        { status: 409 }
      );
    }

    const familyIds = withoutPassword.map((f) => f.id);
    const { data: students } = await supabaseAdmin
      .from("students")
      .select("id, family_id, full_name, status")
      .eq("status", "active")
      .in("family_id", familyIds)
      .returns<
        { id: string; family_id: string | null; full_name: string; status: string }[]
      >();

    const kidsByFamily = new Map<string, string[]>();
    for (const s of students ?? []) {
      if (!s.family_id) continue;
      const list = kidsByFamily.get(s.family_id) ?? [];
      list.push(s.full_name);
      kidsByFamily.set(s.family_id, list);
    }

    const verifiedFamily = withoutPassword.find((fam) => {
      const names = kidsByFamily.get(fam.id) ?? [];
      return names.some((n) => matchesChildFirstName(n, childFirstName));
    });

    if (!verifiedFamily) {
      return NextResponse.json(
        {
          error:
            "Child's first name did not match our school records for this account. Please try again or contact the school office.",
        },
        { status: 401 }
      );
    }

    const passwordHash = hashPortalPassword(password);
    const updateFields: Record<string, string> = {
      portal_password_hash: passwordHash,
    };
    if (parsed.type === "email" && !verifiedFamily.email) {
      updateFields.email = parsed.value;
    }

    const { error: updErr } = await supabaseAdmin
      .from("families")
      .update(updateFields)
      .eq("id", verifiedFamily.id)
      .eq("school_id", verifiedFamily.school_id);

    if (updErr) {
      return NextResponse.json(
        { error: `Failed to save password: ${updErr.message}` },
        { status: 500 }
      );
    }

    const school = schoolMap.get(verifiedFamily.school_id)!;
    return issuePortalSessionResponse(supabaseAdmin, school, {
      ...verifiedFamily,
      portal_password_hash: passwordHash,
    });
  }

  /* ---- ACTION 3: RETURNING PARENT LOGIN (Email / Mobile + Password) ---- */
  const password = String(body.password ?? "");
  if (!password) {
    // Allow frontend to discover if first-time setup is needed
    const enabledFamilies = families.filter((f) => f.portal_enabled !== false);
    if (enabledFamilies.length > 0 && enabledFamilies.every((f) => !f.portal_password_hash)) {
      return NextResponse.json(
        {
          error: "Welcome! Please create your password to access Parent Portal.",
          needsPasswordSetup: true,
          ...(distinctSchools.length > 1 && !schoolIdFilter
            ? { requiresSchoolSelection: true, schools: distinctSchools }
            : { schoolId: enabledFamilies[0].school_id }),
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Please enter your password." },
      { status: 400 }
    );
  }

  // If multiple schools match and user hasn't picked one yet, let them pick cleanly
  if (distinctSchools.length > 1 && !schoolIdFilter) {
    return NextResponse.json(
      {
        ok: false,
        requiresSchoolSelection: true,
        schools: distinctSchools,
        error: "Multiple schools found for this account. Please select your child's school.",
      },
      { status: 409 }
    );
  }

  const enabledFamilies = families.filter((f) => f.portal_enabled !== false);
  if (enabledFamilies.length === 0) {
    return NextResponse.json(
      {
        error:
          "Portal access is currently disabled for this family. Please contact the school office.",
      },
      { status: 403 }
    );
  }

  const anyHasPassword = enabledFamilies.some((f) =>
    Boolean(f.portal_password_hash)
  );
  if (!anyHasPassword) {
    const chosenSchool = schoolMap.get(enabledFamilies[0].school_id)!;
    return NextResponse.json(
      {
        error:
          "First time logging in! Set your password right now using your child's first name.",
        needsPasswordSetup: true,
        schoolId: chosenSchool.id,
        schoolName: chosenSchool.name,
      },
      { status: 409 }
    );
  }

  const matchedFamily = enabledFamilies.find(
    (f) =>
      f.portal_password_hash &&
      verifyPortalPassword(password, f.portal_password_hash)
  );

  if (!matchedFamily) {
    return NextResponse.json(
      {
        error:
          "Invalid Email/Mobile or Password. Forgot your password? Ask the school office to reset it.",
      },
      { status: 401 }
    );
  }

  const school = schoolMap.get(matchedFamily.school_id)!;
  return issuePortalSessionResponse(supabaseAdmin, school, matchedFamily);
}
