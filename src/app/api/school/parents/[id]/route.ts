import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const PHONE_RE = /^\d{10}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeOptionalPhone(raw: unknown): string | null {
  const str = String(raw ?? "").trim();
  if (!str) return null;
  const digits = str.replace(/[^\d]/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid family ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const fatherName = String(body.father_name ?? "").trim().slice(0, 120);
  if (fatherName.length < 2) {
    return NextResponse.json(
      { error: "Father name is required (min 2 characters)." },
      { status: 400 }
    );
  }

  const primaryPhone = normalizeOptionalPhone(body.primary_phone) ?? "";
  if (!PHONE_RE.test(primaryPhone)) {
    return NextResponse.json(
      { error: "Primary phone must be a valid 10-digit number." },
      { status: 400 }
    );
  }

  const altPhone = normalizeOptionalPhone(body.alt_phone);
  if (altPhone && !PHONE_RE.test(altPhone)) {
    return NextResponse.json(
      { error: "Alternate phone must be a valid 10-digit number." },
      { status: 400 }
    );
  }

  const guardianPhone = normalizeOptionalPhone(body.guardian_phone);
  if (guardianPhone && !PHONE_RE.test(guardianPhone)) {
    return NextResponse.json(
      { error: "Guardian phone must be a valid 10-digit number." },
      { status: 400 }
    );
  }

  const email = String(body.email ?? "").trim().slice(0, 160) || null;
  if (email && !EMAIL_RE.test(email)) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  const updatePayload = {
    father_name: fatherName,
    mother_name: String(body.mother_name ?? "").trim().slice(0, 120) || null,
    primary_phone: primaryPhone,
    alt_phone: altPhone,
    email,
    father_occupation:
      String(body.father_occupation ?? "").trim().slice(0, 100) || null,
    mother_occupation:
      String(body.mother_occupation ?? "").trim().slice(0, 100) || null,
    guardian_name: String(body.guardian_name ?? "").trim().slice(0, 120) || null,
    guardian_phone: guardianPhone,
    guardian_relation:
      String(body.guardian_relation ?? "").trim().slice(0, 60) || null,
    address: String(body.address ?? "").trim().slice(0, 300) || null,
    notes: String(body.notes ?? "").trim().slice(0, 500) || null,
  };

  const schoolId = auth.school.id;
  const { data: updated, error } = await auth.supabase
    .from("families")
    .update(updatePayload)
    .eq("id", id)
    .eq("school_id", schoolId)
    .select(
      "id, family_code, father_name, mother_name, primary_phone, alt_phone, email, father_occupation, mother_occupation, guardian_name, guardian_phone, guardian_relation, address, notes"
    )
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update family: ${error.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json({ error: "Family not found." }, { status: 404 });
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "FAMILY_UPDATED",
    entity_type: "family",
    details: {
      family_id: id,
      family_code: updated.family_code,
      primary_phone: updated.primary_phone,
    },
  });

  return NextResponse.json({ family: updated }, { status: 200 });
}
