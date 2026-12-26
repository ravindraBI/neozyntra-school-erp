import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "staff", "accountant"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid stock item ID." }, { status: 400 });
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

  if (body.min_stock_level !== undefined) {
    updates.min_stock_level = Math.max(
      0,
      roundCurrency(Number(body.min_stock_level) || 0)
    );
  }
  if (body.unit_price !== undefined) {
    updates.unit_price = Math.max(0, roundCurrency(Number(body.unit_price) || 0));
  }
  if (body.location !== undefined) {
    updates.location = String(body.location ?? "").trim().slice(0, 100) || null;
  }
  if (body.expiry_date !== undefined) {
    const rawExp = String(body.expiry_date ?? "").trim();
    if (rawExp && !isValidIsoDate(rawExp)) {
      return NextResponse.json(
        { error: "Expiry date must be a valid YYYY-MM-DD date." },
        { status: 400 }
      );
    }
    updates.expiry_date = rawExp || null;
  }

  const { data: updated, error } = await auth.supabase
    .from("stock_items")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id, min_stock_level, unit_price, location, expiry_date")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!updated)
    return NextResponse.json({ error: "Item not found." }, { status: 404 });

  return NextResponse.json({ item: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid stock item ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("stock_items")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!deleted)
    return NextResponse.json({ error: "Item not found." }, { status: 404 });

  return NextResponse.json({ deleted: true }, { status: 200 });
}
