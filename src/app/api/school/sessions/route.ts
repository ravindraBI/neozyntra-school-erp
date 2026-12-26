import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { extractDateOnly } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateCreateSessionPayload } from "@/lib/school/validation";
import type { AcademicSessionRecord } from "@/types/school";

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) {
    return auth.response;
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

  const validation = validateCreateSessionPayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;
  const supabaseAdmin = createAdminClient();

  const escapedName = input.name.replace(/[\\%_]/g, "\\$&");
  const { data: duplicate, error: dupError } = await supabaseAdmin
    .from("academic_sessions")
    .select("id")
    .eq("school_id", schoolId)
    .ilike("name", escapedName)
    .maybeSingle();

  if (dupError) {
    return NextResponse.json(
      { error: `Failed to check existing sessions: ${dupError.message}` },
      { status: 500 }
    );
  }

  if (duplicate) {
    return NextResponse.json(
      { error: `Academic session "${input.name}" already exists.` },
      { status: 409 }
    );
  }

  // Insert first so existing current session stays untouched if insert fails.
  const { data: inserted, error: insertError } = await supabaseAdmin
    .from("academic_sessions")
    .insert({
      school_id: schoolId,
      name: input.name,
      start_date: input.start_date,
      end_date: input.end_date,
      is_current: input.is_current,
    })
    .select("id, school_id, name, start_date, end_date, is_current, fee_rollover_completed_at, fee_rollover_by, created_at")
    .single<AcademicSessionRecord>();

  if (insertError || !inserted) {
    return NextResponse.json(
      {
        error: `Failed to create academic session: ${
          insertError?.message ?? "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }

  if (input.is_current) {
    const { error: resetError } = await supabaseAdmin
      .from("academic_sessions")
      .update({ is_current: false })
      .eq("school_id", schoolId)
      .neq("id", inserted.id);

    if (resetError) {
      return NextResponse.json(
        {
          error: `Session created, but failed to clear previous current session: ${resetError.message}`,
        },
        { status: 500 }
      );
    }
  }

  const { data: allSessions, error: listError } = await supabaseAdmin
    .from("academic_sessions")
    .select("id, school_id, name, start_date, end_date, is_current, fee_rollover_completed_at, fee_rollover_by, created_at")
    .eq("school_id", schoolId)
    .order("start_date", { ascending: false })
    .order("created_at", { ascending: false })
    .returns<AcademicSessionRecord[]>();

  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "ACADEMIC_SESSION_CREATED",
    entity_type: "academic_session",
    details: {
      session_id: inserted.id,
      session_name: inserted.name,
      start_date: inserted.start_date,
      end_date: inserted.end_date,
      is_current: inserted.is_current,
    },
  });

  const normalizeSession = (row: AcademicSessionRecord): AcademicSessionRecord => ({
    ...row,
    start_date: extractDateOnly(row.start_date) ?? row.start_date,
    end_date: extractDateOnly(row.end_date) ?? row.end_date,
  });

  return NextResponse.json(
    {
      session: normalizeSession(inserted),
      sessions: listError
        ? undefined
        : (allSessions ?? []).map(normalizeSession),
      ...(auditError
        ? {
            auditWarning: `Session created, but audit log write failed: ${auditError.message}`,
          }
        : {}),
    },
    { status: 201 }
  );
}
