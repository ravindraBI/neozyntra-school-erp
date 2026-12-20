import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeIndianPhone } from "@/lib/school/academics-validation";
import type { BulkImportApiResult } from "@/types/academics";

const MAX_ROWS_PER_IMPORT = 500;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;

interface IncomingTeacherRow {
  rowNumber?: number;
  emp_code?: string;
  full_name?: string;
  phone?: string;
  email?: string;
  designation?: string;
  specialization?: string;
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
    rows?: IncomingTeacherRow[];
    fileName?: string;
  };

  if (!Array.isArray(body.rows) || body.rows.length === 0) {
    return NextResponse.json(
      { error: "Provide at least one teacher row to import." },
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
    .from("teachers")
    .select("id, emp_code")
    .eq("school_id", schoolId)
    .returns<{ id: string; emp_code: string }[]>();

  if (fetchError) {
    return NextResponse.json(
      { error: `Failed to read existing teachers: ${fetchError.message}` },
      { status: 500 }
    );
  }

  const existingMap = new Map<string, string>();
  for (const row of existingRows ?? []) {
    existingMap.set(row.emp_code.trim().toUpperCase(), row.id);
  }

  let inserted = 0;
  let updated = 0;
  let failed = 0;
  const errors: BulkImportApiResult["errors"] = [];

  for (let i = 0; i < body.rows.length; i++) {
    const raw = body.rows[i] ?? {};
    const rowNumber = typeof raw.rowNumber === "number" ? raw.rowNumber : i + 2;
    const emp_code = String(raw.emp_code ?? "").trim().toUpperCase();
    const full_name = String(raw.full_name ?? "").trim();
    const phone = normalizeIndianPhone(String(raw.phone ?? ""));
    const emailRaw = String(raw.email ?? "").trim().toLowerCase();
    const designation = String(raw.designation ?? "").trim() || "Teacher";
    const specialization = String(raw.specialization ?? "").trim() || null;

    const identifier = emp_code || full_name || `Row ${rowNumber}`;

    if (emp_code.length < 2 || emp_code.length > 25) {
      failed += 1;
      errors.push({
        rowNumber,
        identifier,
        message: "emp_code must be between 2 and 25 characters.",
      });
      continue;
    }

    if (full_name.length < 2 || full_name.length > 100) {
      failed += 1;
      errors.push({
        rowNumber,
        identifier,
        message: "full_name must be between 2 and 100 characters.",
      });
      continue;
    }

    if (!INDIAN_MOBILE_RE.test(phone)) {
      failed += 1;
      errors.push({
        rowNumber,
        identifier,
        message: "phone must be a valid 10-digit Indian mobile number.",
      });
      continue;
    }

    if (emailRaw && !EMAIL_RE.test(emailRaw)) {
      failed += 1;
      errors.push({
        rowNumber,
        identifier,
        message: "Invalid email format.",
      });
      continue;
    }

    const existingId = existingMap.get(emp_code);

    if (existingId) {
      const { error: updErr } = await auth.supabase
        .from("teachers")
        .update({
          full_name,
          phone,
          ...(emailRaw ? { email: emailRaw } : {}),
          designation,
          specialization,
          updated_at: new Date().toISOString(),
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
        .from("teachers")
        .insert({
          school_id: schoolId,
          emp_code,
          full_name,
          phone,
          email: emailRaw || null,
          designation,
          specialization,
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
        existingMap.set(emp_code, insRow.id);
        inserted += 1;
      }
    }
  }

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "BULK_IMPORT_TEACHERS",
    entity_type: "teachers",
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
