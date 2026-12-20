import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid assignment ID." },
      { status: 400 }
    );
  }

  const { data: deleted, error } = await auth.supabase
    .from("teacher_assignments")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to remove assignment: ${error.message}` },
      { status: 500 }
    );
  }

  if (!deleted) {
    return NextResponse.json(
      { error: "Assignment not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, id }, { status: 200 });
}
