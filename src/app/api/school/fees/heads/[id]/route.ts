import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { escapeLike } from "@/lib/school/academics-validation";
import { validateFeeHeadPatch } from "@/lib/fees/validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { FeeHeadRecord } from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid fee head ID." }, { status: 400 });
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

  const validation = validateFeeHeadPatch(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const schoolId = auth.school.id;

  const { data: existing } = await auth.supabase
    .from("fee_heads")
    .select("id, name")
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<{ id: string; name: string }>();

  if (!existing) {
    return NextResponse.json({ error: "Fee head not found." }, { status: 404 });
  }

  if (
    validation.data.name &&
    validation.data.name.toLowerCase() !== existing.name.toLowerCase()
  ) {
    const { data: dup } = await auth.supabase
      .from("fee_heads")
      .select("id")
      .eq("school_id", schoolId)
      .ilike("name", escapeLike(validation.data.name))
      .neq("id", id)
      .maybeSingle();

    if (dup) {
      return NextResponse.json(
        { error: `Fee head "${validation.data.name}" already exists.` },
        { status: 409 }
      );
    }
  }

  const { data: updated, error } = await auth.supabase
    .from("fee_heads")
    .update(validation.data)
    .eq("id", id)
    .eq("school_id", schoolId)
    .select("id, school_id, name, code, is_optional, is_active, created_at")
    .single<FeeHeadRecord>();

  if (error || !updated) {
    return NextResponse.json(
      { error: `Failed to update fee head: ${error?.message ?? "Unknown error"}` },
      { status: error?.code === "23505" ? 409 : 500 }
    );
  }

  return NextResponse.json({ head: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid fee head ID." }, { status: 400 });
  }

  const schoolId = auth.school.id;

  const [structRes, duesRes, concRes] = await Promise.all([
    auth.supabase
      .from("fee_structures")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("fee_head_id", id),
    auth.supabase
      .from("student_fee_dues")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("fee_head_id", id),
    auth.supabase
      .from("fee_concessions")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("fee_head_id", id),
  ]);

  if ((structRes.count ?? 0) > 0 || (duesRes.count ?? 0) > 0 || (concRes.count ?? 0) > 0) {
    return NextResponse.json(
      {
        error:
          "Cannot delete a fee head used in fee structures, dues, or concessions. Mark it inactive instead.",
      },
      { status: 409 }
    );
  }

  const { data: deleted, error } = await auth.supabase
    .from("fee_heads")
    .delete()
    .eq("id", id)
    .eq("school_id", schoolId)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to delete fee head: ${error.message}` },
      { status: error.code === "23503" ? 409 : 500 }
    );
  }
  if (!deleted) {
    return NextResponse.json({ error: "Fee head not found." }, { status: 404 });
  }

  return NextResponse.json({ success: true, id }, { status: 200 });
}
