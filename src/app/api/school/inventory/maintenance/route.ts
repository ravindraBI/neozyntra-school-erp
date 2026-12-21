import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  MAINTENANCE_STATUSES,
  type AssetMaintenanceItem,
} from "@/types/sprint4d";

interface MaintRow {
  id: string;
  asset_id: string;
  maintenance_date: string;
  maintenance_type: string;
  vendor_name: string | null;
  cost: number;
  status: string;
  next_due_date: string | null;
  notes: string | null;
  created_at: string;
}

export async function GET() {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const schoolId = auth.school.id;
  const [maintRes, assetsRes] = await Promise.all([
    auth.supabase
      .from("asset_maintenance")
      .select(
        "id, asset_id, maintenance_date, maintenance_type, vendor_name, cost, status, next_due_date, notes, created_at"
      )
      .eq("school_id", schoolId)
      .order("maintenance_date", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<MaintRow[]>(),
    auth.supabase
      .from("assets")
      .select("id, asset_code, name, condition")
      .eq("school_id", schoolId)
      .order("name", { ascending: true })
      .returns<
        { id: string; asset_code: string; name: string; condition: string }[]
      >(),
  ]);

  if (maintRes.error) {
    return NextResponse.json(
      { error: `Failed to load maintenance logs: ${maintRes.error.message}` },
      { status: 500 }
    );
  }

  const assetMap = new Map((assetsRes.data ?? []).map((a) => [a.id, a]));
  const records: AssetMaintenanceItem[] = (maintRes.data ?? []).map((m) => {
    const a = assetMap.get(m.asset_id);
    return {
      ...m,
      cost: Number(m.cost) || 0,
      asset_code: a?.asset_code ?? "-",
      asset_name: a?.name ?? "Asset",
    };
  });

  const kpis = {
    scheduled: records.filter((r) => r.status === "scheduled").length,
    inProgress: records.filter((r) => r.status === "in_progress").length,
    totalSpend: roundCurrency(
      records
        .filter((r) => r.status !== "cancelled")
        .reduce((sum, r) => sum + r.cost, 0)
    ),
  };

  return NextResponse.json(
    { records, kpis, assets: assetsRes.data ?? [] },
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

  const assetId = String(body.asset_id ?? "").trim();
  const maintenanceDate =
    String(body.maintenance_date ?? "").trim() || getTodayDateString();
  const maintenanceType =
    String(body.maintenance_type ?? "repair").trim().toLowerCase() || "repair";
  const vendorName = String(body.vendor_name ?? "").trim().slice(0, 120) || null;
  const cost = Math.max(0, roundCurrency(Number(body.cost) || 0));
  const status = String(body.status ?? "scheduled").trim().toLowerCase();
  const nextDueDate =
    typeof body.next_due_date === "string" && isValidIsoDate(body.next_due_date)
      ? body.next_due_date
      : null;
  const notes = String(body.notes ?? "").trim().slice(0, 500) || null;
  const markAssetNeedsRepair = Boolean(body.mark_needs_repair);

  if (!isValidUuid(assetId) || !isValidIsoDate(maintenanceDate)) {
    return NextResponse.json(
      { error: "Valid asset and maintenance date are required." },
      { status: 400 }
    );
  }
  if (
    !MAINTENANCE_STATUSES.includes(status as (typeof MAINTENANCE_STATUSES)[number])
  ) {
    return NextResponse.json({ error: "Invalid status." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const { data: asset } = await auth.supabase
    .from("assets")
    .select("id, asset_code, name")
    .eq("id", assetId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (!asset) {
    return NextResponse.json({ error: "Asset not found." }, { status: 404 });
  }

  const { data: inserted, error } = await auth.supabase
    .from("asset_maintenance")
    .insert({
      school_id: schoolId,
      asset_id: assetId,
      maintenance_date: maintenanceDate,
      maintenance_type: maintenanceType,
      vendor_name: vendorName,
      cost,
      status,
      next_due_date: nextDueDate,
      notes,
      recorded_by: auth.profile.id,
    })
    .select(
      "id, asset_id, maintenance_date, maintenance_type, vendor_name, cost, status, next_due_date, notes, created_at"
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to log maintenance: ${error.message}` },
      { status: 500 }
    );
  }

  if (status === "in_progress" && markAssetNeedsRepair) {
    await auth.supabase
      .from("assets")
      .update({ condition: "needs_repair", updated_at: new Date().toISOString() })
      .eq("id", assetId)
      .eq("school_id", schoolId);
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "ASSET_MAINTENANCE_LOGGED",
    entity_type: "asset_maintenance",
    details: {
      maintenance_id: inserted.id,
      asset_code: asset.asset_code,
      asset_name: asset.name,
      cost,
      status,
    },
  });

  return NextResponse.json({ record: inserted }, { status: 201 });
}
