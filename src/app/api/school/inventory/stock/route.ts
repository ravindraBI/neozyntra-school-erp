import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { roundCurrency } from "@/lib/fees/calc";
import type { StockItemRecord } from "@/types/sprint4d";

interface StockRow {
  id: string;
  item_code: string;
  name: string;
  category: string;
  unit: string;
  current_qty: number;
  min_stock_level: number;
  unit_price: number;
  location: string | null;
  is_active: boolean;
  created_at: string;
}

export async function GET() {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { data, error } = await auth.supabase
    .from("stock_items")
    .select(
      "id, item_code, name, category, unit, current_qty, min_stock_level, unit_price, location, is_active, created_at"
    )
    .eq("school_id", auth.school.id)
    .order("name", { ascending: true })
    .returns<StockRow[]>();

  if (error) {
    return NextResponse.json(
      { error: `Failed to load stock items: ${error.message}` },
      { status: 500 }
    );
  }

  const items: StockItemRecord[] = (data ?? []).map((i) => {
    const qty = Number(i.current_qty) || 0;
    const minQty = Number(i.min_stock_level) || 0;
    const price = Number(i.unit_price) || 0;
    return {
      ...i,
      current_qty: qty,
      min_stock_level: minQty,
      unit_price: price,
      isLowStock: qty <= minQty,
    };
  });

  const kpis = {
    totalSkus: items.length,
    lowStockCount: items.filter((i) => i.isLowStock).length,
    valuation: roundCurrency(
      items.reduce((sum, i) => sum + i.current_qty * i.unit_price, 0)
    ),
  };

  let maxNum = 0;
  for (const i of items) {
    const m = i.item_code.match(/^STK-(\d+)$/i);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  const suggestedCode = `STK-${String(maxNum + 1).padStart(3, "0")}`;

  return NextResponse.json({ items, kpis, suggestedCode }, { status: 200 });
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

  const itemCode = String(body.item_code ?? "").trim().toUpperCase().slice(0, 32);
  const name = String(body.name ?? "").trim().slice(0, 140);
  const category = String(body.category ?? "stationery").trim().toLowerCase();
  const unit = String(body.unit ?? "pcs").trim().slice(0, 20) || "pcs";
  const currentQty = Math.max(0, roundCurrency(Number(body.current_qty) || 0));
  const minStockLevel = Math.max(
    0,
    roundCurrency(Number(body.min_stock_level) || 5)
  );
  const unitPrice = Math.max(0, roundCurrency(Number(body.unit_price) || 0));
  const location = String(body.location ?? "").trim().slice(0, 100) || null;

  if (!itemCode || name.length < 2) {
    return NextResponse.json(
      { error: "Item code and name are required." },
      { status: 400 }
    );
  }

  const { data: inserted, error } = await auth.supabase
    .from("stock_items")
    .insert({
      school_id: auth.school.id,
      item_code: itemCode,
      name,
      category,
      unit,
      current_qty: currentQty,
      min_stock_level: minStockLevel,
      unit_price: unitPrice,
      location,
      is_active: true,
    })
    .select(
      "id, item_code, name, category, unit, current_qty, min_stock_level, unit_price, location, is_active, created_at"
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to add stock item: ${error.message}` },
      { status: error.message.toLowerCase().includes("duplicate") ? 409 : 500 }
    );
  }

  return NextResponse.json({ item: inserted }, { status: 201 });
}
