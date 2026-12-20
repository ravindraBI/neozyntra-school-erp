import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isFeeFrequency } from "@/types/fees";
import { isValidUuid } from "@/lib/super-admin/validation";

const FEE_ROLES = ["school_admin", "accountant"] as const;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid structure ID." }, { status: 400 });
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

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {};

  if ("amount" in body && body.amount !== undefined) {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) {
      return NextResponse.json(
        { error: "Amount must be a non-negative number." },
        { status: 400 }
      );
    }
    updates.amount = Math.round(amount * 100) / 100;
  }

  if ("frequency" in body && body.frequency !== undefined) {
    if (!isFeeFrequency(body.frequency)) {
      return NextResponse.json({ error: "Invalid frequency." }, { status: 400 });
    }
    updates.frequency = body.frequency;
  }

  if ("due_day" in body && body.due_day !== undefined) {
    const dueDay = Number(body.due_day);
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      return NextResponse.json(
        { error: "Due day must be between 1 and 31." },
        { status: 400 }
      );
    }
    updates.due_day = dueDay;
  }

  if ("is_active" in body && body.is_active !== undefined) {
    updates.is_active = Boolean(body.is_active);
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: "No valid fields provided." },
      { status: 400 }
    );
  }

  const { data: updated, error } = await auth.supabase
    .from("fee_structures")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select(
      "id, school_id, academic_session_id, class_id, fee_head_id, amount, frequency, due_day, is_active, created_at"
    )
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update fee structure: ${error.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json(
      { error: "Fee structure rule not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ structure: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid structure ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("fee_structures")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to delete fee structure: ${error.message}` },
      { status: 500 }
    );
  }
  if (!deleted) {
    return NextResponse.json(
      { error: "Fee structure rule not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, id }, { status: 200 });
}
