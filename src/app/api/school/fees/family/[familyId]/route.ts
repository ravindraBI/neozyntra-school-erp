import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ familyId: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  // Strictly school_admin only (403 for accountants / other roles).
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { familyId } = await context.params;
  if (!isValidUuid(familyId)) {
    return NextResponse.json({ error: "Invalid family ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  if (!rawBody || typeof rawBody !== "object") {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }

  const body = rawBody as Record<string, unknown>;
  const updates: Record<string, unknown> = {};

  if ("old_fees_arrears" in body) {
    const val = roundCurrency(Number(body.old_fees_arrears));
    if (!Number.isFinite(val) || val < 0 || val > 50_000_000) {
      return NextResponse.json(
        { error: "old_fees_arrears must be a non-negative number." },
        { status: 400 }
      );
    }
    updates.old_fees_arrears = val;
  }

  if ("concession_amount" in body) {
    const val = roundCurrency(Number(body.concession_amount));
    if (!Number.isFinite(val) || val < 0 || val > 50_000_000) {
      return NextResponse.json(
        { error: "concession_amount must be a non-negative number." },
        { status: 400 }
      );
    }
    updates.concession_amount = val;
  }

  if ("concession_reason" in body) {
    const text = String(body.concession_reason ?? "").trim().slice(0, 250);
    updates.concession_reason = text || null;
  }

  if ("village" in body) {
    const text = String(body.village ?? "").trim().slice(0, 100);
    updates.village = text || null;
  }

  if ("whatsapp_number" in body) {
    const rawWa = String(body.whatsapp_number ?? "").trim();
    const cleaned = rawWa.replace(/[^\d+]/g, "").slice(0, 20);
    updates.whatsapp_number = cleaned || null;
  }

  if ("annual_income" in body) {
    if (
      body.annual_income === null ||
      body.annual_income === undefined ||
      body.annual_income === ""
    ) {
      updates.annual_income = null;
    } else {
      const val = roundCurrency(Number(body.annual_income));
      if (!Number.isFinite(val) || val < 0 || val > 1_000_000_000) {
        return NextResponse.json(
          { error: "annual_income must be a non-negative number." },
          { status: 400 }
        );
      }
      updates.annual_income = val;
    }
  }

  if ("portal_enabled" in body) {
    if (typeof body.portal_enabled !== "boolean") {
      return NextResponse.json(
        { error: "portal_enabled must be a boolean." },
        { status: 400 }
      );
    }
    updates.portal_enabled = body.portal_enabled;
  }

  let didResetPortalPin = false;
  if (body.reset_portal_pin === true) {
    updates.portal_pin_hash = null;
    didResetPortalPin = true;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: "No valid family account fields provided." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;

  const { data: existing, error: fetchErr } = await auth.supabase
    .from("families")
    .select(
      "id, family_code, father_name, old_fees_arrears, old_arrears_paid, village, whatsapp_number, concession_amount, concession_reason, annual_income, portal_enabled, portal_pin_hash, portal_last_login"
    )
    .eq("id", familyId)
    .eq("school_id", schoolId)
    .maybeSingle<Record<string, unknown>>();

  if (fetchErr) {
    return NextResponse.json(
      { error: `Failed to verify family: ${fetchErr.message}` },
      { status: 500 }
    );
  }
  if (!existing) {
    return NextResponse.json(
      { error: "Family not found in this school." },
      { status: 404 }
    );
  }

  const { data: updated, error: updErr } = await auth.supabase
    .from("families")
    .update(updates)
    .eq("id", familyId)
    .eq("school_id", schoolId)
    .select(
      "id, family_code, father_name, old_fees_arrears, old_arrears_paid, village, whatsapp_number, concession_amount, concession_reason, annual_income, portal_enabled, portal_pin_hash, portal_last_login"
    )
    .single<Record<string, unknown>>();

  if (updErr || !updated) {
    return NextResponse.json(
      {
        error: `Failed to update family account: ${
          updErr?.message ?? "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }

  const safeAfter = { ...updates };
  if ("portal_pin_hash" in safeAfter) {
    safeAfter.portal_pin_hash = "[RESET]";
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: didResetPortalPin
      ? "FAMILY_PORTAL_PIN_RESET"
      : "FAMILY_FEE_ACCOUNT_UPDATED",
    entity_type: "family",
    details: {
      family_id: familyId,
      family_code: existing.family_code,
      father_name: existing.father_name,
      before: {
        old_fees_arrears: Number(existing.old_fees_arrears ?? 0),
        village: existing.village ?? null,
        whatsapp_number: existing.whatsapp_number ?? null,
        concession_amount: Number(existing.concession_amount ?? 0),
        concession_reason: existing.concession_reason ?? null,
        annual_income: existing.annual_income ?? null,
        portal_enabled: existing.portal_enabled !== false,
      },
      after: safeAfter,
    },
  });

  const { portal_pin_hash, ...restUpdated } = updated;
  const safeUpdated = {
    ...restUpdated,
    portal_has_pin: Boolean(portal_pin_hash),
  };

  return NextResponse.json({ family: safeUpdated }, { status: 200 });
}
