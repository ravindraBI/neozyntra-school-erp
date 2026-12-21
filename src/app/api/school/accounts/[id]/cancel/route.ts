import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";

const FINANCE_ROLES = ["school_admin", "accountant"] as const;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(FINANCE_ROLES);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid entry ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const reason = String((rawBody as Record<string, unknown>)?.reason ?? "")
    .trim()
    .slice(0, 250);
  if (reason.length < 3) {
    return NextResponse.json(
      { error: "Cancellation reason (min 3 chars) is required." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const { data: updated, error } = await auth.supabase
    .from("account_transactions")
    .update({ status: "cancelled", remarks: `Cancelled: ${reason}` })
    .eq("id", id)
    .eq("school_id", schoolId)
    .eq("status", "completed")
    .select("id, title, amount, txn_type")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to cancel entry: ${error.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json(
      { error: "Entry not found or already cancelled." },
      { status: 404 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "ACCOUNT_ENTRY_CANCELLED",
    entity_type: "account_transaction",
    details: { id, reason, title: updated.title, amount: updated.amount },
  });

  return NextResponse.json({ cancelled: true }, { status: 200 });
}
