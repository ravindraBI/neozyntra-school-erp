import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidUuid } from "@/lib/super-admin/validation";

export async function PATCH(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const type = String(body.type ?? "").trim();
  const id = String(body.id ?? "").trim();
  if (!isValidUuid(id) || !["student", "teacher"].includes(type)) {
    return NextResponse.json(
      { error: "Valid type (student/teacher) and id are required." },
      { status: 400 }
    );
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if ("blood_group" in body) {
    const bg = String(body.blood_group ?? "").trim().toUpperCase().slice(0, 10);
    updates.blood_group = bg || null;
  }
  if (type === "teacher" && "address" in body) {
    const addr = String(body.address ?? "").trim().slice(0, 250);
    updates.address = addr || null;
  }

  const table = type === "student" ? "students" : "teachers";
  const { error } = await auth.supabase
    .from(table)
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id);

  if (error) {
    return NextResponse.json(
      { error: `Failed to update ${type}: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ updated: true }, { status: 200 });
}
