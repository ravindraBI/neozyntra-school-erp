import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidUuid } from "@/lib/super-admin/validation";
import { ASSET_CONDITIONS } from "@/types/sprint4d";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "staff", "accountant"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid asset ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (typeof body.condition === "string") {
    const c = body.condition.trim().toLowerCase();
    if (!ASSET_CONDITIONS.includes(c as (typeof ASSET_CONDITIONS)[number])) {
      return NextResponse.json({ error: "Invalid condition." }, { status: 400 });
    }
    updates.condition = c;
  }
  if (typeof body.location === "string") {
    updates.location = body.location.trim().slice(0, 120) || null;
  }
  if (body.quantity !== undefined) {
    updates.quantity = Math.max(1, Math.floor(Number(body.quantity) || 1));
  }
  if (body.purchase_cost !== undefined) {
    updates.purchase_cost = Math.max(
      0,
      roundCurrency(Number(body.purchase_cost) || 0)
    );
  }
  if (body.notes !== undefined) {
    updates.notes = String(body.notes ?? "").trim().slice(0, 500) || null;
  }

  const { data: updated, error } = await auth.supabase
    .from("assets")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id, condition, location, quantity, purchase_cost")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!updated)
    return NextResponse.json({ error: "Asset not found." }, { status: 404 });

  return NextResponse.json({ asset: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid asset ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("assets")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!deleted)
    return NextResponse.json({ error: "Asset not found." }, { status: 404 });

  return NextResponse.json({ deleted: true }, { status: 200 });
}
