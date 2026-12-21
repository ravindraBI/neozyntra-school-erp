import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidIsoDate } from "@/lib/super-admin/validation";
import { ASSET_CONDITIONS, type AssetItem } from "@/types/sprint4d";

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const category = (searchParams.get("category") ?? "all").trim().toLowerCase();
  const condition = (searchParams.get("condition") ?? "all").trim().toLowerCase();
  const schoolId = auth.school.id;

  const { data, error } = await auth.supabase
    .from("assets")
    .select(
      "id, asset_code, name, category, location, quantity, purchase_date, purchase_cost, vendor_name, condition, warranty_until, notes, created_at"
    )
    .eq("school_id", schoolId)
    .order("created_at", { ascending: false })
    .returns<AssetItem[]>();

  if (error) {
    return NextResponse.json(
      { error: `Failed to load assets: ${error.message}` },
      { status: 500 }
    );
  }

  const allItems = (data ?? []).map((a) => ({
    ...a,
    quantity: Number(a.quantity) || 1,
    purchase_cost: Number(a.purchase_cost) || 0,
  }));

  const kpis = {
    totalAssets: allItems.reduce((sum, a) => sum + a.quantity, 0),
    totalValuation: roundCurrency(
      allItems.reduce((sum, a) => sum + a.purchase_cost * a.quantity, 0)
    ),
    needsRepair: allItems.filter(
      (a) => a.condition === "needs_repair" || a.condition === "damaged"
    ).length,
  };

  let maxCodeNum = 0;
  for (const a of allItems) {
    const m = a.asset_code.match(/^AST-(\d+)$/i);
    if (m) maxCodeNum = Math.max(maxCodeNum, Number(m[1]));
  }
  const suggestedCode = `AST-${String(maxCodeNum + 1).padStart(3, "0")}`;

  let filtered = allItems;
  if (category !== "all") filtered = filtered.filter((a) => a.category === category);
  if (condition !== "all")
    filtered = filtered.filter((a) => a.condition === condition);

  return NextResponse.json(
    { assets: filtered, kpis, suggestedCode },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin", "staff", "accountant"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const assetCode =
    String(body.asset_code ?? "").trim().toUpperCase().slice(0, 32) || "";
  const name = String(body.name ?? "").trim().slice(0, 140);
  const category = String(body.category ?? "furniture").trim().toLowerCase();
  const location = String(body.location ?? "").trim().slice(0, 120) || null;
  const quantity = Math.max(1, Math.floor(Number(body.quantity) || 1));
  const purchaseCost = Math.max(0, roundCurrency(Number(body.purchase_cost) || 0));
  const purchaseDate =
    typeof body.purchase_date === "string" && isValidIsoDate(body.purchase_date)
      ? body.purchase_date
      : null;
  const warrantyUntil =
    typeof body.warranty_until === "string" && isValidIsoDate(body.warranty_until)
      ? body.warranty_until
      : null;
  const vendorName = String(body.vendor_name ?? "").trim().slice(0, 120) || null;
  const condition = String(body.condition ?? "good").trim().toLowerCase();
  const notes = String(body.notes ?? "").trim().slice(0, 500) || null;

  if (!assetCode || name.length < 2) {
    return NextResponse.json(
      { error: "Asset code and name are required." },
      { status: 400 }
    );
  }
  if (!ASSET_CONDITIONS.includes(condition as (typeof ASSET_CONDITIONS)[number])) {
    return NextResponse.json({ error: "Invalid condition." }, { status: 400 });
  }

  const { data: inserted, error } = await auth.supabase
    .from("assets")
    .insert({
      school_id: auth.school.id,
      asset_code: assetCode,
      name,
      category,
      location,
      quantity,
      purchase_date: purchaseDate,
      purchase_cost: purchaseCost,
      vendor_name: vendorName,
      condition,
      warranty_until: warrantyUntil,
      notes,
    })
    .select(
      "id, asset_code, name, category, location, quantity, purchase_date, purchase_cost, vendor_name, condition, warranty_until, notes, created_at"
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to add asset: ${error.message}` },
      { status: error.message.toLowerCase().includes("duplicate") ? 409 : 500 }
    );
  }

  return NextResponse.json({ asset: inserted }, { status: 201 });
}
