import { NextResponse } from "next/server";
import { requireSuperAdminApi } from "@/lib/auth/require-super-admin";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  PAYMENT_MODES,
  normalizePlanKey,
  type PlatformPaymentRecord,
  type PlatformPaymentsResponse,
} from "@/types/platform";

interface RawPaymentRow {
  id: string;
  school_id: string;
  plan_name: string;
  amount: number | string;
  payment_mode: string;
  reference_no: string | null;
  valid_from: string | null;
  valid_until: string;
  notes: string | null;
  recorded_by: string | null;
  created_at: string;
  schools:
    | { id: string; name: string; school_code: string }
    | { id: string; name: string; school_code: string }[]
    | null;
}

function getIstMonthPrefix(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 7);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).format(date);
}

export async function GET(request: Request) {
  const auth = await requireSuperAdminApi();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = (searchParams.get("schoolId") ?? "").trim();
  const paymentMode = (searchParams.get("paymentMode") ?? "").trim().toLowerCase();
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();

  try {
    const supabaseAdmin = createAdminClient();
    let query = supabaseAdmin
      .from("platform_payments")
      .select(
        "id, school_id, plan_name, amount, payment_mode, reference_no, valid_from, valid_until, notes, recorded_by, created_at, schools(id, name, school_code)"
      )
      .order("created_at", { ascending: false });

    if (schoolId && isValidUuid(schoolId)) {
      query = query.eq("school_id", schoolId);
    }
    if (paymentMode && paymentMode !== "all") {
      query = query.eq("payment_mode", paymentMode);
    }

    const { data, error } = await query.returns<RawPaymentRow[]>();
    if (error) {
      return NextResponse.json(
        { error: `Failed to fetch payments: ${error.message}` },
        { status: 500 }
      );
    }

    const currentMonthPrefix = getTodayDateString().slice(0, 7);
    let allTimeTotal = 0;
    let thisMonthTotal = 0;

    const mapped: PlatformPaymentRecord[] = (data ?? []).map((row) => {
      const schoolObj = Array.isArray(row.schools)
        ? row.schools[0] ?? null
        : row.schools;
      const amt = Number(row.amount) || 0;
      allTimeTotal += amt;
      if (getIstMonthPrefix(row.created_at) === currentMonthPrefix) {
        thisMonthTotal += amt;
      }
      return {
        id: row.id,
        school_id: row.school_id,
        school_name: schoolObj?.name ?? "Unknown School",
        school_code: schoolObj?.school_code ?? "—",
        plan_name: row.plan_name,
        amount: amt,
        payment_mode: row.payment_mode,
        reference_no: row.reference_no,
        valid_from: row.valid_from,
        valid_until: row.valid_until,
        notes: row.notes,
        recorded_by: row.recorded_by,
        created_at: row.created_at,
      };
    });

    const filtered = search
      ? mapped.filter((p) => {
          const hay = [
            p.school_name,
            p.school_code,
            p.plan_name,
            p.reference_no ?? "",
            p.payment_mode,
            p.notes ?? "",
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(search);
        })
      : mapped;

    const response: PlatformPaymentsResponse = {
      payments: filtered,
      summary: {
        thisMonthTotal,
        allTimeTotal,
        totalCount: filtered.length,
      },
    };

    return NextResponse.json(response, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load payments ledger.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireSuperAdminApi();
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

  if (!rawBody || typeof rawBody !== "object") {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const body = rawBody as Record<string, unknown>;
  const schoolId = String(body.school_id ?? "").trim();
  const rawPlanName = String(body.plan_name ?? "starter").trim();
  const amount = Number(body.amount);
  const paymentMode = String(body.payment_mode ?? "upi").trim().toLowerCase();
  const referenceNo = String(body.reference_no ?? "").trim().slice(0, 120) || null;
  const today = getTodayDateString();
  const validFrom = String(body.valid_from ?? today).trim() || today;
  const validUntil = String(body.valid_until ?? "").trim();
  const notes = String(body.notes ?? "").trim().slice(0, 500) || null;
  const hasMaxStudents =
    body.max_students !== undefined &&
    body.max_students !== null &&
    String(body.max_students).trim() !== "";
  const maxStudents = hasMaxStudents ? Number(body.max_students) : null;

  if (!isValidUuid(schoolId)) {
    return NextResponse.json(
      { error: "Please select a valid school." },
      { status: 400 }
    );
  }
  if (!Number.isFinite(amount) || amount < 0 || amount > 100_000_000) {
    return NextResponse.json(
      { error: "Payment amount must be a valid non-negative number." },
      { status: 400 }
    );
  }
  if (!(PAYMENT_MODES as readonly string[]).includes(paymentMode)) {
    return NextResponse.json(
      { error: "Invalid payment mode selected." },
      { status: 400 }
    );
  }
  if (!isValidIsoDate(validFrom) || !isValidIsoDate(validUntil)) {
    return NextResponse.json(
      { error: "Valid from and valid until must be YYYY-MM-DD dates." },
      { status: 400 }
    );
  }
  if (validUntil < validFrom) {
    return NextResponse.json(
      { error: "Valid until date must be on or after valid from date." },
      { status: 400 }
    );
  }
  if (
    maxStudents !== null &&
    (!Number.isInteger(maxStudents) || maxStudents < 1 || maxStudents > 100_000)
  ) {
    return NextResponse.json(
      { error: "Max students must be an integer between 1 and 100,000." },
      { status: 400 }
    );
  }

  const normalizedPlanType = normalizePlanKey(rawPlanName);
  const storedPlanName = rawPlanName.slice(0, 40) || normalizedPlanType;
  const supabaseAdmin = createAdminClient();

  const { data: school, error: schoolErr } = await supabaseAdmin
    .from("schools")
    .select("id, name, school_code, plan_type, max_students, valid_until, subscription_status")
    .eq("id", schoolId)
    .maybeSingle();

  if (schoolErr) {
    return NextResponse.json(
      { error: `Failed to verify school: ${schoolErr.message}` },
      { status: 500 }
    );
  }
  if (!school) {
    return NextResponse.json({ error: "School not found." }, { status: 404 });
  }

  const { data: payment, error: insertErr } = await supabaseAdmin
    .from("platform_payments")
    .insert({
      school_id: schoolId,
      plan_name: storedPlanName,
      amount,
      payment_mode: paymentMode,
      reference_no: referenceNo,
      valid_from: validFrom,
      valid_until: validUntil,
      notes,
      recorded_by: auth.user.id,
    })
    .select(
      "id, school_id, plan_name, amount, payment_mode, reference_no, valid_from, valid_until, notes, recorded_by, created_at"
    )
    .single();

  if (insertErr || !payment) {
    return NextResponse.json(
      { error: `Failed to record payment: ${insertErr?.message ?? "Unknown error"}` },
      { status: 500 }
    );
  }

  const schoolUpdates: Record<string, unknown> = {
    plan_type: normalizedPlanType,
    valid_until: validUntil,
    subscription_status: "active",
    updated_at: new Date().toISOString(),
  };
  if (maxStudents !== null) {
    schoolUpdates.max_students = maxStudents;
  }

  const { error: updateErr } = await supabaseAdmin
    .from("schools")
    .update(schoolUpdates)
    .eq("id", schoolId);

  if (updateErr) {
    // Roll back payment row so billing ledger and school validity never drift
    await supabaseAdmin.from("platform_payments").delete().eq("id", payment.id);
    return NextResponse.json(
      { error: `Failed to renew school subscription (rolled back): ${updateErr.message}` },
      { status: 500 }
    );
  }

  const { error: auditErr } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.user.id,
    action: "SCHOOL_RENEWED",
    entity_type: "platform_payment",
    details: {
      payment_id: payment.id,
      school_code: school.school_code,
      school_name: school.name,
      plan_name: storedPlanName,
      plan_type: normalizedPlanType,
      amount,
      payment_mode: paymentMode,
      reference_no: referenceNo,
      previous_valid_until: school.valid_until,
      new_valid_until: validUntil,
      max_students: maxStudents ?? school.max_students,
    },
  });

  return NextResponse.json(
    {
      payment: {
        ...payment,
        amount: Number(payment.amount) || 0,
        school_name: school.name,
        school_code: school.school_code,
      },
      ...(auditErr
        ? { auditWarning: `Renewal saved, audit log warning: ${auditErr.message}` }
        : {}),
    },
    { status: 201 }
  );
}
