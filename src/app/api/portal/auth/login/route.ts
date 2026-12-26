import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { evaluateSubscription, extractDateOnly } from "@/lib/auth/routing";
import {
  createPortalSessionToken,
  isValidPortalDob,
  isValidPortalPin,
  loadPortalChildrenAndSession,
  normalizePortalPhone,
  safeCompareStrings,
  setPortalSessionCookie,
  verifyPortalPin,
} from "@/lib/auth/portal-session";
import { escapeLike } from "@/lib/school/academics-validation";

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

interface FamilyAuthRow {
  id: string;
  school_id: string;
  family_code: string;
  father_name: string;
  mother_name: string | null;
  primary_phone: string;
  alt_phone: string | null;
  whatsapp_number: string | null;
  portal_enabled: boolean | null;
  portal_pin_hash: string | null;
  portal_last_login: string | null;
}

interface StudentAuthRow {
  id: string;
  school_id: string;
  family_id: string | null;
  admission_no: string;
  scholar_no: string | null;
  full_name: string;
  dob: string | null;
  status: string;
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
  const mode = String(body.mode ?? "parent").trim().toLowerCase();
  const schoolCode = String(body.school_code ?? "").trim().toUpperCase();

  if (mode !== "parent" && mode !== "student") {
    return NextResponse.json(
      { error: "Login mode must be 'parent' or 'student'." },
      { status: 400 }
    );
  }

  if (!schoolCode || schoolCode.length < 2 || schoolCode.length > 40) {
    return NextResponse.json(
      { error: "Please enter a valid School Code." },
      { status: 400 }
    );
  }

  const supabaseAdmin = createAdminClient();

  const { data: school, error: schoolErr } = await supabaseAdmin
    .from("schools")
    .select(
      "id, school_code, name, logo_url, phone, address, subscription_status, valid_until"
    )
    .ilike("school_code", escapeLike(schoolCode))
    .maybeSingle<SchoolLookupRow>();

  if (schoolErr) {
    return NextResponse.json(
      { error: "Unable to verify school code right now. Please try again." },
      { status: 500 }
    );
  }
  if (!school) {
    return NextResponse.json(
      { error: "School Code not found. Please check with your school office." },
      { status: 404 }
    );
  }

  const sub = evaluateSubscription({
    id: school.id,
    school_code: school.school_code,
    name: school.name,
    subscription_status: school.subscription_status,
    valid_until: school.valid_until,
  });
  if (!sub.isValid) {
    return NextResponse.json(
      {
        error:
          sub.reason === "suspended"
            ? "This school's portal is temporarily suspended. Please contact the school office."
            : "This school's subscription has expired. Please contact the school office.",
      },
      { status: 403 }
    );
  }

  const { data: settings } = await supabaseAdmin
    .from("school_settings")
    .select("tagline")
    .eq("school_id", school.id)
    .maybeSingle<{ tagline: string | null }>();

  const schoolBranding = {
    id: school.id,
    school_code: school.school_code,
    name: school.name,
    logo_url: school.logo_url,
    phone: school.phone,
    address: school.address,
    tagline: settings?.tagline ?? null,
  };

  if (mode === "parent") {
    const phone = normalizePortalPhone(body.phone);
    const credential = String(body.credential ?? "").trim();

    if (!phone) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit registered mobile number." },
        { status: 400 }
      );
    }
    if (!credential) {
      return NextResponse.json(
        {
          error:
            "Please enter your 4-digit PIN or any child's Date of Birth (YYYY-MM-DD).",
        },
        { status: 400 }
      );
    }

    const { data: matchedFamilies, error: famErr } = await supabaseAdmin
      .from("families")
      .select(
        "id, school_id, family_code, father_name, mother_name, primary_phone, alt_phone, whatsapp_number, portal_enabled, portal_pin_hash, portal_last_login"
      )
      .eq("school_id", school.id)
      .or(
        `primary_phone.eq.${phone},whatsapp_number.eq.${phone},alt_phone.eq.${phone}`
      )
      .returns<FamilyAuthRow[]>();

    if (famErr) {
      return NextResponse.json(
        { error: "Unable to verify family account right now." },
        { status: 500 }
      );
    }

    if (!matchedFamilies || matchedFamilies.length === 0) {
      return NextResponse.json(
        {
          error:
            "No family found for this mobile number in the selected school.",
        },
        { status: 401 }
      );
    }

    const familyIds = matchedFamilies.map((f) => f.id);
    const { data: familyStudents } = await supabaseAdmin
      .from("students")
      .select("id, family_id, dob, status")
      .eq("school_id", school.id)
      .eq("status", "active")
      .in("family_id", familyIds)
      .returns<
        { id: string; family_id: string | null; dob: string | null; status: string }[]
      >();

    const studentsByFamily = new Map<
      string,
      { id: string; dob: string | null }[]
    >();
    for (const s of familyStudents ?? []) {
      if (!s.family_id) continue;
      const list = studentsByFamily.get(s.family_id) ?? [];
      list.push({ id: s.id, dob: extractDateOnly(s.dob) });
      studentsByFamily.set(s.family_id, list);
    }

    let authenticatedFamily: FamilyAuthRow | null = null;
    let sawCustomPinSet = false;
    let sawDisabledFamily = false;

    for (const fam of matchedFamilies) {
      const kids = studentsByFamily.get(fam.id) ?? [];
      if (fam.portal_pin_hash) {
        if (isValidPortalPin(credential) && verifyPortalPin(credential, fam.portal_pin_hash)) {
          if (fam.portal_enabled === false) {
            sawDisabledFamily = true;
            continue;
          }
          authenticatedFamily = fam;
          break;
        }
        sawCustomPinSet = true;
      } else if (isValidPortalDob(credential)) {
        const dobMatch = kids.some(
          (k) => k.dob && safeCompareStrings(k.dob, credential)
        );
        if (dobMatch) {
          if (fam.portal_enabled === false) {
            sawDisabledFamily = true;
            continue;
          }
          authenticatedFamily = fam;
          break;
        }
      }
    }

    if (!authenticatedFamily) {
      if (sawDisabledFamily) {
        return NextResponse.json(
          {
            error:
              "Portal access is currently disabled for this family. Please contact the school office.",
          },
          { status: 403 }
        );
      }
      if (sawCustomPinSet && isValidPortalDob(credential)) {
        return NextResponse.json(
          {
            error:
              "A custom 4-digit PIN is already set for this family. Please sign in with your PIN, or ask the school office to reset it.",
          },
          { status: 401 }
        );
      }
      return NextResponse.json(
        { error: "Invalid mobile number, PIN, or child's Date of Birth." },
        { status: 401 }
      );
    }

    const loaded = await loadPortalChildrenAndSession(
      supabaseAdmin,
      school.id,
      authenticatedFamily.id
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

    const nowIso = new Date().toISOString();
    await supabaseAdmin
      .from("families")
      .update({ portal_last_login: nowIso })
      .eq("id", authenticatedFamily.id)
      .eq("school_id", school.id);

    const token = createPortalSessionToken({
      schoolId: school.id,
      familyId: authenticatedFamily.id,
      mode: "parent",
    });

    const response = NextResponse.json(
      {
        ok: true,
        mode: "parent",
        school: schoolBranding,
        family: {
          id: authenticatedFamily.id,
          family_code: authenticatedFamily.family_code,
          father_name: authenticatedFamily.father_name,
          mother_name: authenticatedFamily.mother_name,
          has_pin: Boolean(authenticatedFamily.portal_pin_hash),
          portal_last_login: nowIso,
        },
        children: loaded.children,
      },
      { status: 200 }
    );
    setPortalSessionCookie(response, token);
    return response;
  }

  // Student Mode: school_code + scholar_or_admission_no + dob (YYYY-MM-DD)
  const identifier = String(body.scholar_or_admission_no ?? "").trim();
  const dob = String(body.dob ?? "").trim();

  if (!identifier || identifier.length > 60) {
    return NextResponse.json(
      { error: "Please enter your Scholar No or Admission No." },
      { status: 400 }
    );
  }
  if (!isValidPortalDob(dob)) {
    return NextResponse.json(
      { error: "Please enter a valid Date of Birth (YYYY-MM-DD)." },
      { status: 400 }
    );
  }

  const escapedId = escapeLike(identifier);
  const { data: matchedStudents, error: stuErr } = await supabaseAdmin
    .from("students")
    .select(
      "id, school_id, family_id, admission_no, scholar_no, full_name, dob, status"
    )
    .eq("school_id", school.id)
    .eq("status", "active")
    .or(`admission_no.ilike.${escapedId},scholar_no.ilike.${escapedId}`)
    .returns<StudentAuthRow[]>();

  if (stuErr) {
    return NextResponse.json(
      { error: "Unable to verify student credentials right now." },
      { status: 500 }
    );
  }

  const matchedStudent = (matchedStudents ?? []).find((s) => {
    const sDob = extractDateOnly(s.dob);
    return sDob && safeCompareStrings(sDob, dob);
  });

  if (!matchedStudent) {
    return NextResponse.json(
      { error: "Invalid Scholar/Admission No or Date of Birth." },
      { status: 401 }
    );
  }

  if (!matchedStudent.family_id) {
    return NextResponse.json(
      {
        error:
          "Your student record is not yet linked to a family profile. Please contact the school office.",
      },
      { status: 403 }
    );
  }

  const { data: family } = await supabaseAdmin
    .from("families")
    .select(
      "id, family_code, father_name, mother_name, portal_enabled, portal_pin_hash"
    )
    .eq("id", matchedStudent.family_id)
    .eq("school_id", school.id)
    .maybeSingle<{
      id: string;
      family_code: string;
      father_name: string;
      mother_name: string | null;
      portal_enabled: boolean | null;
      portal_pin_hash: string | null;
    }>();

  if (!family) {
    return NextResponse.json(
      { error: "Linked family profile not found. Please contact school office." },
      { status: 403 }
    );
  }
  if (family.portal_enabled === false) {
    return NextResponse.json(
      {
        error:
          "Portal access is currently disabled for your family. Please contact the school office.",
      },
      { status: 403 }
    );
  }

  const loaded = await loadPortalChildrenAndSession(
    supabaseAdmin,
    school.id,
    family.id,
    matchedStudent.id
  );

  const nowIso = new Date().toISOString();
  await supabaseAdmin
    .from("families")
    .update({ portal_last_login: nowIso })
    .eq("id", family.id)
    .eq("school_id", school.id);

  const token = createPortalSessionToken({
    schoolId: school.id,
    familyId: family.id,
    studentId: matchedStudent.id,
    mode: "student",
  });

  const response = NextResponse.json(
    {
      ok: true,
      mode: "student",
      school: schoolBranding,
      family: {
        id: family.id,
        family_code: family.family_code,
        father_name: family.father_name,
        mother_name: family.mother_name,
        has_pin: Boolean(family.portal_pin_hash),
        portal_last_login: nowIso,
      },
      children: loaded.children,
    },
    { status: 200 }
  );
  setPortalSessionCookie(response, token);
  return response;
}
