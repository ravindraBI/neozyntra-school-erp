import { NextResponse } from "next/server";
import { requireSuperAdminApi } from "@/lib/auth/require-super-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getPublicPlatformSettings,
  PLATFORM_SETTINGS_COLUMNS,
} from "@/lib/super-admin/platform-settings";
import {
  normalizeChangelog,
  normalizePlanCatalog,
  normalizePlatformSettings,
  sanitizeHttpUrl,
} from "@/types/platform";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET() {
  const auth = await requireSuperAdminApi();
  if (!auth.authorized) return auth.response;

  const settings = await getPublicPlatformSettings();
  return NextResponse.json({ settings }, { status: 200 });
}

export async function PUT(request: Request) {
  const auth = await requireSuperAdminApi();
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

  if (!rawBody || typeof rawBody !== "object") {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const body = rawBody as Record<string, unknown>;
  const existing = await getPublicPlatformSettings();

  const brandName =
    "brand_name" in body
      ? String(body.brand_name ?? "").trim().slice(0, 100)
      : existing.brand_name;
  if (!brandName || brandName.length < 2) {
    return NextResponse.json(
      { error: "Brand name must be at least 2 characters." },
      { status: 400 }
    );
  }

  const companyName =
    "company_name" in body
      ? String(body.company_name ?? "").trim().slice(0, 120)
      : existing.company_name;
  const tagline =
    "tagline" in body
      ? String(body.tagline ?? "").trim().slice(0, 200)
      : existing.tagline;
  const appVersion =
    "app_version" in body
      ? String(body.app_version ?? "").trim().slice(0, 60)
      : existing.app_version;
  const apkVersion =
    "apk_version" in body
      ? String(body.apk_version ?? "").trim().slice(0, 40)
      : existing.apk_version;

  let apkDownloadUrl: string | null = existing.apk_download_url || null;
  if ("apk_download_url" in body) {
    const rawUrl = String(body.apk_download_url ?? "").trim();
    if (!rawUrl) {
      apkDownloadUrl = null;
    } else {
      const safe = sanitizeHttpUrl(rawUrl);
      if (!safe) {
        return NextResponse.json(
          { error: "APK download URL must start with https:// or http://." },
          { status: 400 }
        );
      }
      apkDownloadUrl = safe.slice(0, 500);
    }
  }

  let websiteUrl: string | null = existing.website_url || null;
  if ("website_url" in body) {
    const rawUrl = String(body.website_url ?? "").trim();
    if (!rawUrl) {
      websiteUrl = null;
    } else {
      const safe = sanitizeHttpUrl(rawUrl);
      if (!safe) {
        return NextResponse.json(
          { error: "Website URL must start with https:// or http://." },
          { status: 400 }
        );
      }
      websiteUrl = safe.slice(0, 300);
    }
  }

  let supportEmail: string | null = existing.support_email || null;
  if ("support_email" in body) {
    const rawEmail = String(body.support_email ?? "").trim();
    if (!rawEmail) {
      supportEmail = null;
    } else if (!EMAIL_RE.test(rawEmail)) {
      return NextResponse.json(
        { error: "Please provide a valid support email address." },
        { status: 400 }
      );
    } else {
      supportEmail = rawEmail.slice(0, 160);
    }
  }

  const supportWhatsapp =
    "support_whatsapp" in body
      ? String(body.support_whatsapp ?? "").trim().slice(0, 30) || null
      : existing.support_whatsapp || null;
  const supportPhone =
    "support_phone" in body
      ? String(body.support_phone ?? "").trim().slice(0, 30) || null
      : existing.support_phone || null;
  const officeAddress =
    "office_address" in body
      ? String(body.office_address ?? "").trim().slice(0, 300) || null
      : existing.office_address || null;
  const announcementBanner =
    "announcement_banner" in body
      ? String(body.announcement_banner ?? "").trim().slice(0, 400) || null
      : existing.announcement_banner || null;
  const announcementActive =
    "announcement_active" in body
      ? Boolean(body.announcement_active)
      : existing.announcement_active;

  const changelog =
    "changelog" in body
      ? normalizeChangelog(body.changelog)
      : existing.changelog;
  const planCatalog =
    "plan_catalog" in body
      ? normalizePlanCatalog(body.plan_catalog)
      : existing.plan_catalog;

  try {
    const supabaseAdmin = createAdminClient();
    const { data, error } = await supabaseAdmin
      .from("platform_settings")
      .upsert(
        {
          id: "default",
          brand_name: brandName,
          company_name: companyName || existing.company_name,
          tagline: tagline || existing.tagline,
          app_version: appVersion || existing.app_version,
          apk_version: apkVersion || existing.apk_version,
          apk_download_url: apkDownloadUrl,
          support_whatsapp: supportWhatsapp,
          support_phone: supportPhone,
          support_email: supportEmail,
          website_url: websiteUrl,
          office_address: officeAddress,
          announcement_banner: announcementBanner,
          announcement_active: announcementActive,
          changelog,
          plan_catalog: planCatalog,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      )
      .select(PLATFORM_SETTINGS_COLUMNS)
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: `Failed to save platform settings: ${error?.message ?? "Unknown error"}` },
        { status: 500 }
      );
    }

    await supabaseAdmin.from("audit_logs").insert({
      school_id: null,
      user_id: auth.user.id,
      action: "PLATFORM_SETTINGS_UPDATED",
      entity_type: "platform_settings",
      details: {
        updated_keys: Object.keys(body),
        announcement_active: announcementActive,
        apk_version: apkVersion || existing.apk_version,
      },
    });

    return NextResponse.json(
      { settings: normalizePlatformSettings(data) },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to update platform settings.",
      },
      { status: 500 }
    );
  }
}
