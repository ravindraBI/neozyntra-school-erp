import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import type { StockTransactionItem } from "@/types/sprint4d";

interface TxnRow {
  id: string;
  item_id: string;
  txn_type: string;
  quantity: number;
  unit_price: number;
  txn_date: string;
  party_or_dept: string | null;
  reference_no: string | null;
  remarks: string | null;
  created_at: string;
}

export async function GET() {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const schoolId = auth.school.id;
  const [txnsRes, itemsRes] = await Promise.all([
    auth.supabase
      .from("stock_transactions")
      .select(
        "id, item_id, txn_type, quantity, unit_price, txn_date, party_or_dept, reference_no, remarks, created_at"
      )
      .eq("school_id", schoolId)
      .order("txn_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100)
      .returns<TxnRow[]>(),
    auth.supabase
      .from("stock_items")
      .select("id, item_code, name, unit")
      .eq("school_id", schoolId)
      .returns<{ id: string; item_code: string; name: string; unit: string }[]>(),
  ]);

  if (txnsRes.error) {
    return NextResponse.json(
      { error: `Failed to load movements: ${txnsRes.error.message}` },
      { status: 500 }
    );
  }

  const itemMap = new Map((itemsRes.data ?? []).map((i) => [i.id, i]));
  const transactions: StockTransactionItem[] = (txnsRes.data ?? []).map((t) => {
    const it = itemMap.get(t.item_id);
    return {
      ...t,
      quantity: Number(t.quantity) || 0,
      unit_price: Number(t.unit_price) || 0,
      item_code: it?.item_code ?? "-",
      item_name: it?.name ?? "Item",
      unit: it?.unit ?? "pcs",
    };
  });

  return NextResponse.json({ transactions }, { status: 200 });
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

  const itemId = String(body.item_id ?? "").trim();
  const txnType = String(body.txn_type ?? "").trim().toLowerCase();
  const quantity = roundCurrency(Number(body.quantity) || 0);
  const unitPrice = Math.max(0, roundCurrency(Number(body.unit_price) || 0));
  const txnDate =
    typeof body.txn_date === "string" && isValidIsoDate(body.txn_date)
      ? body.txn_date
      : getTodayDateString();
  const partyOrDept =
    String(body.party_or_dept ?? "").trim().slice(0, 120) || null;
  const referenceNo =
    String(body.reference_no ?? "").trim().slice(0, 60) || null;
  const remarks = String(body.remarks ?? "").trim().slice(0, 400) || null;

  if (!isValidUuid(itemId)) {
    return NextResponse.json({ error: "Valid stock item is required." }, { status: 400 });
  }
  if (!["in", "out", "adjustment"].includes(txnType)) {
    return NextResponse.json(
      { error: "Transaction type must be in, out, or adjustment." },
      { status: 400 }
    );
  }
  if (txnType !== "adjustment" && quantity <= 0) {
    return NextResponse.json(
      { error: "Quantity must be greater than 0." },
      { status: 400 }
    );
  }
  if (txnType === "adjustment" && quantity < 0) {
    return NextResponse.json(
      { error: "Adjusted stock quantity cannot be negative." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const { data: item, error: itemErr } = await auth.supabase
    .from("stock_items")
    .select("id, item_code, name, unit, current_qty, unit_price")
    .eq("id", itemId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (itemErr || !item) {
    return NextResponse.json({ error: "Stock item not found." }, { status: 404 });
  }

  const prevQty = Number(item.current_qty) || 0;
  let newQty = prevQty;
  if (txnType === "in") {
    newQty = roundCurrency(prevQty + quantity);
  } else if (txnType === "out") {
    if (quantity > prevQty) {
      return NextResponse.json(
        {
          error: `Insufficient stock: only ${prevQty} ${item.unit} available.`,
        },
        { status: 400 }
      );
    }
    newQty = roundCurrency(prevQty - quantity);
  } else {
    // adjustment sets absolute stock count after physical verification
    newQty = roundCurrency(quantity);
  }

  const effectiveUnitPrice = unitPrice > 0 ? unitPrice : Number(item.unit_price) || 0;

  const { data: inserted, error: insErr } = await auth.supabase
    .from("stock_transactions")
    .insert({
      school_id: schoolId,
      item_id: itemId,
      txn_type: txnType,
      quantity,
      unit_price: effectiveUnitPrice,
      txn_date: txnDate,
      party_or_dept: partyOrDept,
      reference_no: referenceNo,
      remarks,
      recorded_by: auth.profile.id,
    })
    .select(
      "id, item_id, txn_type, quantity, unit_price, txn_date, party_or_dept, reference_no, remarks, created_at"
    )
    .single();

  if (insErr) {
    return NextResponse.json(
      { error: `Failed to record movement: ${insErr.message}` },
      { status: 500 }
    );
  }

  const { error: updErr } = await auth.supabase
    .from("stock_items")
    .update({
      current_qty: newQty,
      ...(txnType === "in" && unitPrice > 0 ? { unit_price: unitPrice } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", itemId)
    .eq("school_id", schoolId);

  if (updErr) {
    // Roll back transaction row so ledger stays consistent
    await auth.supabase
      .from("stock_transactions")
      .delete()
      .eq("id", inserted.id)
      .eq("school_id", schoolId);
    return NextResponse.json(
      { error: `Failed to update stock quantity: ${updErr.message}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "STOCK_MOVEMENT",
    entity_type: "stock_item",
    details: {
      item_code: item.item_code,
      item_name: item.name,
      txn_type: txnType,
      quantity,
      prev_qty: prevQty,
      new_qty: newQty,
    },
  });

  return NextResponse.json(
    { transaction: inserted, current_qty: newQty },
    { status: 201 }
  );
}
