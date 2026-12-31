import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { extractDateOnly } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateSchoolSettingsPatch } from "@/lib/school/validation";
import type { SchoolDetails, SchoolSettingsRecord } from "@/types/school";

const SETTINGS_SELECT =
  "id, school_id, school_start_time, school_end_time, receipt_prefix, tc_prefix, tagline, principal_signature_url, school_stamp_url, ui_preferences, whatsapp_templates, fee_config, grading_scale, hall_ticket_config, udise_code, short_name, working_days, campus_lat, campus_lng, attendance_radius_meters, whatsapp_config, updated_at";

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
  const changedSchoolFields: string[] = [];
  const changedSettingsFields: string[] = [];

  if (Object.keys(schoolUpdates).length > 0) {
    const { data: schoolRow, error: schoolUpdateError } = await supabaseAdmin
      .from("schools")
      .update({
        ...(schoolUpdates.name !== undefined ? { name: schoolUpdates.name } : {}),
        ...("phone" in schoolUpdates ? { phone: schoolUpdates.phone ?? null } : {}),
        ...("email" in schoolUpdates ? { email: schoolUpdates.email ?? null } : {}),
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

    changedSchoolFields.push(...Object.keys(schoolUpdates));
  }

  const { data: existingSettings, error: existingSettingsError } =
    await supabaseAdmin
      .from("school_settings")
      .select(SETTINGS_SELECT)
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
      const mergedUiPrefs = settingsUpdates.ui_preferences
        ? {
            ...(existingSettings.ui_preferences ?? {}),
            ...settingsUpdates.ui_preferences,
            ...(settingsUpdates.ui_preferences.rules
              ? { rules: settingsUpdates.ui_preferences.rules }
              : {}),
          }
        : undefined;

      const { data: settingsRow, error: settingsUpdateError } =
        await supabaseAdmin
          .from("school_settings")
          .update({
            ...settingsUpdates,
            ...(mergedUiPrefs ? { ui_preferences: mergedUiPrefs } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingSettings.id)
          .eq("school_id", schoolId)
          .select(SETTINGS_SELECT)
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
      changedSettingsFields.push(...Object.keys(settingsUpdates));
    } else {
      const { data: insertedSettings, error: insertError } = await supabaseAdmin
        .from("school_settings")
        .insert({
          school_id: schoolId,
          school_start_time: effectiveStart,
          school_end_time: effectiveEnd,
          receipt_prefix: settingsUpdates.receipt_prefix ?? "REC",
          tc_prefix: settingsUpdates.tc_prefix ?? "TC",
          tagline: settingsUpdates.tagline ?? null,
          ui_preferences: settingsUpdates.ui_preferences ?? {},
          whatsapp_templates: settingsUpdates.whatsapp_templates ?? {},
          fee_config: settingsUpdates.fee_config ?? {},
          grading_scale: settingsUpdates.grading_scale ?? null,
          hall_ticket_config: settingsUpdates.hall_ticket_config ?? null,
          udise_code: settingsUpdates.udise_code ?? null,
          short_name: settingsUpdates.short_name ?? null,
          working_days: settingsUpdates.working_days ?? [
            "Mon",
            "Tue",
            "Wed",
            "Thu",
            "Fri",
            "Sat",
          ],
          campus_lat: settingsUpdates.campus_lat ?? null,
          campus_lng: settingsUpdates.campus_lng ?? null,
          attendance_radius_meters:
            settingsUpdates.attendance_radius_meters ?? 150,
          whatsapp_config: {},
          updated_at: new Date().toISOString(),
        })
        .select(SETTINGS_SELECT)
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
    }
  } else {
    updatedSettings = existingSettings;
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "SCHOOL_SETTINGS_UPDATED",
    entity_type: "school_settings",
    details: {
      school_code: updatedSchool.school_code,
      changed_school_fields: changedSchoolFields,
      changed_settings_fields: changedSettingsFields,
    },
  });

  return NextResponse.json(
    {
      school: updatedSchool,
      settings: updatedSettings,
    },
    { status: 200 }
  );
}
