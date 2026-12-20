import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { extractDateOnly } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateSchoolSettingsPatch } from "@/lib/school/validation";
import type { SchoolDetails, SchoolSettingsRecord } from "@/types/school";

export async function PATCH(request: Request) {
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

  const validation = validateSchoolSettingsPatch(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const { schoolUpdates, settingsUpdates } = validation.data;
  const supabaseAdmin = createAdminClient();
  const schoolId = auth.school.id;

  let updatedSchool: SchoolDetails = auth.school;
  let updatedSettings: SchoolSettingsRecord | null = null;
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const changedSchoolFields: string[] = [];
  const changedSettingsFields: string[] = [];

  // Update allowed branding fields on schools strictly scoped to auth.school.id
  if (Object.keys(schoolUpdates).length > 0) {
    const { data: schoolRow, error: schoolUpdateError } = await supabaseAdmin
      .from("schools")
      .update({
        ...(schoolUpdates.name !== undefined ? { name: schoolUpdates.name } : {}),
        ...("phone" in schoolUpdates ? { phone: schoolUpdates.phone ?? null } : {}),
        ...("address" in schoolUpdates
          ? { address: schoolUpdates.address ?? null }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", schoolId)
      .select(
        "id, school_code, name, logo_url, address, phone, email, plan_type, max_students, subscription_status, valid_until, created_at, updated_at"
      )
      .single<SchoolDetails>();

    if (schoolUpdateError || !schoolRow) {
      return NextResponse.json(
        {
          error: `Failed to update school profile: ${
            schoolUpdateError?.message ?? "Unknown error"
          }`,
        },
        { status: 500 }
      );
    }

    updatedSchool = {
      ...schoolRow,
      valid_until: extractDateOnly(schoolRow.valid_until) ?? schoolRow.valid_until,
    };

    for (const key of Object.keys(schoolUpdates) as (keyof typeof schoolUpdates)[]) {
      if (auth.school[key] !== updatedSchool[key]) {
        changedSchoolFields.push(key);
        before[key] = auth.school[key];
        after[key] = updatedSchool[key];
      }
    }
  }

  // Fetch current school_settings (or create if missing) scoped to auth.school.id
  const { data: existingSettings, error: existingSettingsError } =
    await supabaseAdmin
      .from("school_settings")
      .select(
        "id, school_id, school_start_time, school_end_time, receipt_prefix, tc_prefix, whatsapp_config, updated_at"
      )
      .eq("school_id", schoolId)
      .maybeSingle<SchoolSettingsRecord>();

  if (existingSettingsError) {
    return NextResponse.json(
      {
        error: `Failed to read existing school settings: ${existingSettingsError.message}`,
      },
      { status: 500 }
    );
  }

  if (Object.keys(settingsUpdates).length > 0) {
    const effectiveStart =
      settingsUpdates.school_start_time ??
      existingSettings?.school_start_time ??
      "08:00:00";
    const effectiveEnd =
      settingsUpdates.school_end_time ??
      existingSettings?.school_end_time ??
      "14:00:00";

    if (effectiveEnd <= effectiveStart) {
      return NextResponse.json(
        { error: "School end time must be after start time." },
        { status: 400 }
      );
    }

    if (existingSettings) {
      const { data: settingsRow, error: settingsUpdateError } =
        await supabaseAdmin
          .from("school_settings")
          .update({
            ...settingsUpdates,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingSettings.id)
          .eq("school_id", schoolId)
          .select(
            "id, school_id, school_start_time, school_end_time, receipt_prefix, tc_prefix, whatsapp_config, updated_at"
          )
          .single<SchoolSettingsRecord>();

      if (settingsUpdateError || !settingsRow) {
        return NextResponse.json(
          {
            error: `Failed to update school settings: ${
              settingsUpdateError?.message ?? "Unknown error"
            }`,
          },
          { status: 500 }
        );
      }

      updatedSettings = settingsRow;

      for (const key of Object.keys(
        settingsUpdates
      ) as (keyof typeof settingsUpdates)[]) {
        if (existingSettings[key] !== settingsRow[key]) {
          changedSettingsFields.push(key);
          before[key] = existingSettings[key];
          after[key] = settingsRow[key];
        }
      }
    } else {
      const { data: insertedSettings, error: insertError } = await supabaseAdmin
        .from("school_settings")
        .insert({
          school_id: schoolId,
          school_start_time: effectiveStart,
          school_end_time: effectiveEnd,
          receipt_prefix: settingsUpdates.receipt_prefix ?? "REC",
          tc_prefix: settingsUpdates.tc_prefix ?? "TC",
          whatsapp_config: {},
          updated_at: new Date().toISOString(),
        })
        .select(
          "id, school_id, school_start_time, school_end_time, receipt_prefix, tc_prefix, whatsapp_config, updated_at"
        )
        .single<SchoolSettingsRecord>();

      if (insertError || !insertedSettings) {
        return NextResponse.json(
          {
            error: `Failed to initialize school settings: ${
              insertError?.message ?? "Unknown error"
            }`,
          },
          { status: 500 }
        );
      }

      updatedSettings = insertedSettings;
      changedSettingsFields.push(...Object.keys(settingsUpdates));
      Object.assign(after, settingsUpdates);
    }
  } else {
    updatedSettings = existingSettings;
  }

  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "SCHOOL_SETTINGS_UPDATED",
    entity_type: "school_settings",
    details: {
      school_code: updatedSchool.school_code,
      changed_school_fields: changedSchoolFields,
      changed_settings_fields: changedSettingsFields,
      before,
      after,
    },
  });

  return NextResponse.json(
    {
      school: updatedSchool,
      settings: updatedSettings,
      ...(auditError
        ? {
            auditWarning: `Settings saved, but audit log write failed: ${auditError.message}`,
          }
        : {}),
    },
    { status: 200 }
  );
}
