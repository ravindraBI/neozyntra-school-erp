import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import type { BulkImportApiResult } from "@/types/academics";

const MAX_ROWS_PER_IMPORT = 500;

interface IncomingClassRow {
  rowNumber?: number;
  name?: string;
  section?: string;
  wing?: string;
  room_no?: string;
  display_order?: string | number;
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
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

  const body = (rawBody ?? {}) as {
    rows?: IncomingClassRow[];
    fileName?: string;
  };

  if (!Array.isArray(body.rows) || body.rows.length === 0) {
    return NextResponse.json(
      { error: "Provide at least one class row to import." },
      { status: 400 }
    );
  }

  if (body.rows.length > MAX_ROWS_PER_IMPORT) {
    return NextResponse.json(
      { error: `Maximum ${MAX_ROWS_PER_IMPORT} rows allowed per import.` },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;

  const { data: existingRows, error: fetchError } = await auth.supabase
    .from("classes")
    .select("id, name, section")
    .eq("school_id", schoolId)
    .returns<{ id: string; name: string; section: string }[]>();

  if (fetchError) {
    return NextResponse.json(
      { error: `Failed to read existing classes: ${fetchError.message}` },
      { status: 500 }
    );
  }

  const existingMap = new Map<string, string>();
  for (const row of existingRows ?? []) {
    existingMap.set(
      `${row.name.trim().toLowerCase()}||${row.section.trim().toLowerCase()}`,
      row.id
    );
  }

  let inserted = 0;
  let updated = 0;
  let failed = 0;
  const errors: BulkImportApiResult["errors"] = [];

  for (let i = 0; i < body.rows.length; i++) {
    const raw = body.rows[i] ?? {};
    const rowNumber = typeof raw.rowNumber === "number" ? raw.rowNumber : i + 2;
    const name = String(raw.name ?? "").trim();
    const section = String(raw.section ?? "").trim().toUpperCase();
    const wing = String(raw.wing ?? "").trim() || "General";
    const room_no = String(raw.room_no ?? "").trim() || null;
    const orderRaw =
      raw.display_order === undefined || raw.display_order === ""
        ? 0
        : Number(raw.display_order);

    const identifier = `${name || "?"} - ${section || "?"}`;

    if (!name || name.length > 50 || !section || section.length > 10) {
      failed += 1;
      errors.push({
        rowNumber,
        identifier,
        message: "Valid name (1-50 chars) and section (1-10 chars) are required.",
      });
      continue;
    }

    if (!Number.isInteger(orderRaw) || orderRaw < 0 || orderRaw > 999) {
      failed += 1;
      errors.push({
        rowNumber,
        identifier,
        message: "display_order must be an integer between 0 and 999.",
      });
      continue;
    }

    const key = `${name.toLowerCase()}||${section.toLowerCase()}`;
    const existingId = existingMap.get(key);

    if (existingId) {
      const { error: updErr } = await auth.supabase
        .from("classes")
        .update({
          wing,
          room_no,
          display_order: orderRaw,
        })
        .eq("id", existingId)
        .eq("school_id", schoolId);

      if (updErr) {
        failed += 1;
        errors.push({ rowNumber, identifier, message: updErr.message });
      } else {
        updated += 1;
      }
    } else {
      const { data: insRow, error: insErr } = await auth.supabase
        .from("classes")
        .insert({
          school_id: schoolId,
          name,
          section,
          wing,
          room_no,
          display_order: orderRaw,
          is_active: true,
        })
        .select("id")
        .single<{ id: string }>();

      if (insErr || !insRow) {
        failed += 1;
        errors.push({
          rowNumber,
          identifier,
          message: insErr?.message ?? "Insert failed.",
        });
      } else {
        existingMap.set(key, insRow.id);
        inserted += 1;
      }
    }
  }

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "BULK_IMPORT_CLASSES",
    entity_type: "classes",
    details: {
      file_name: String(body.fileName ?? "unknown"),
      total_rows: body.rows.length,
      inserted,
      updated,
      failed,
    },
  });

  const result: BulkImportApiResult = {
    inserted,
    updated,
    failed,
    errors,
    ...(auditError
      ? { auditWarning: `Import finished, but audit log failed: ${auditError.message}` }
      : {}),
  };

  return NextResponse.json(result, { status: 200 });
}
