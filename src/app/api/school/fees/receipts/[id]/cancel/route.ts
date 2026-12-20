import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";

const FEE_ROLES = ["school_admin", "accountant"] as const;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  // Verify role + subscription FIRST before touching supabaseAdmin.
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { id: transactionId } = await context.params;
  if (!isValidUuid(transactionId)) {
    return NextResponse.json({ error: "Invalid receipt ID." }, { status: 400 });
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

  const reason = String((rawBody as Record<string, unknown>)?.reason ?? "").trim();
  if (reason.length < 3 || reason.length > 300) {
    return NextResponse.json(
      { error: "Cancellation reason must be between 3 and 300 characters." },
      { status: 400 }
    );
  }

  const supabaseAdmin = createAdminClient();
  const { data, error: rpcError } = await supabaseAdmin.rpc(
    "cancel_fee_receipt",
    {
      p_school_id: auth.school.id,
      p_transaction_id: transactionId,
      p_cancelled_by: auth.profile.id,
      p_reason: reason,
    }
  );

  if (rpcError) {
    return NextResponse.json(
      { error: rpcError.message || "Failed to cancel receipt." },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      success: true,
      transaction_id: transactionId,
      status: "cancelled",
      result: data ?? null,
    },
    { status: 200 }
  );
}
