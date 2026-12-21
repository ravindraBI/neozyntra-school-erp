import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { mergeIdCardConfig } from "@/types/sprint4b";

export async function GET() {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const schoolId = auth.school.id;

  const [settingsRes, sessionRes] = await Promise.all([
    auth.supabase
      .from("school_settings")
      .select("tagline, id_card_config")
      .eq("school_id", schoolId)
      .maybeSingle<{ tagline: string | null; id_card_config: unknown }>(),
    resolveSchoolSession(auth.supabase, schoolId, null),
  ]);

  const config = mergeIdCardConfig(settingsRes.data?.id_card_config, {
    schoolName: auth.school.name,
    schoolTagline:
      settingsRes.data?.tagline || "Excellence in Education & Character",
    academicSession: sessionRes.session?.name ?? "2026-2027",
    logoUrl: auth.school.logo_url ?? "",
    address: auth.school.address ?? "",
    phone: auth.school.phone ?? "",
  });

  return NextResponse.json(
    {
      config,
      schoolCode: auth.school.school_code,
      tagline: settingsRes.data?.tagline ?? "",
    },
    { status: 200 }
  );
}

export async function PUT(request: Request) {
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

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const merged = mergeIdCardConfig(body.config ?? body);
  const tagline = String(
    body.tagline ?? merged.schoolTagline ?? ""
  )
    .trim()
    .slice(0, 140);
  merged.schoolTagline = tagline;

  const schoolId = auth.school.id;
  const supabaseAdmin = createAdminClient();

  const { error: updErr } = await supabaseAdmin
    .from("school_settings")
    .update({
      tagline: tagline || null,
      id_card_config: merged,
      updated_at: new Date().toISOString(),
    })
    .eq("school_id", schoolId);

  if (updErr) {
    return NextResponse.json(
      { error: `Failed to save ID card template: ${updErr.message}` },
      { status: 500 }
    );
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "ID_CARD_TEMPLATE_UPDATED",
    entity_type: "school_settings",
    details: {
      cardsPerPage: merged.cardsPerPage,
      fontFamily: merged.fontFamily,
      cardHeight: merged.cardHeight,
    },
  });

  return NextResponse.json({ config: merged, tagline }, { status: 200 });
}
