import { NextResponse } from "next/server";
import {
  hashPortalPin,
  isValidPortalPin,
  requirePortalSession,
  verifyPortalPin,
} from "@/lib/auth/portal-session";

export async function POST(request: Request) {
  const auth = await requirePortalSession({ parentOnly: true });
  if (!auth.authorized) return auth.response;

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
  const currentPin = String(body.current_pin ?? "").trim();
  const newPin = String(body.new_pin ?? "").trim();
  const confirmPin = String(body.confirm_pin ?? newPin).trim();

  if (!isValidPortalPin(newPin)) {
    return NextResponse.json(
      { error: "New PIN must be exactly 4 numeric digits (0-9)." },
      { status: 400 }
    );
  }
  if (newPin !== confirmPin) {
    return NextResponse.json(
      { error: "New PIN and Confirm PIN do not match." },
      { status: 400 }
    );
  }

  const { supabaseAdmin, session } = auth.ctx;

  const { data: familyRow, error: famErr } = await supabaseAdmin
    .from("families")
    .select("id, portal_pin_hash")
    .eq("id", session.familyId)
    .eq("school_id", session.schoolId)
    .maybeSingle<{ id: string; portal_pin_hash: string | null }>();

  if (famErr || !familyRow) {
    return NextResponse.json(
      { error: "Family account not found." },
      { status: 404 }
    );
  }

  if (familyRow.portal_pin_hash) {
    if (!isValidPortalPin(currentPin) || !verifyPortalPin(currentPin, familyRow.portal_pin_hash)) {
      return NextResponse.json(
        {
          error:
            "Current 4-digit PIN is incorrect. Ask your school office to reset your PIN if you forgot it.",
        },
        { status: 401 }
      );
    }
  }

  const pinHash = hashPortalPin(newPin);
  const { error: updErr } = await supabaseAdmin
    .from("families")
    .update({ portal_pin_hash: pinHash })
    .eq("id", session.familyId)
    .eq("school_id", session.schoolId);

  if (updErr) {
    return NextResponse.json(
      { error: `Failed to save PIN: ${updErr.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { ok: true, has_pin: true, message: "4-digit login PIN saved securely." },
    { status: 200 }
  );
}
