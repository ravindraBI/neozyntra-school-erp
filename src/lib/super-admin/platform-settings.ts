import "server-only";

import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  DEFAULT_PLATFORM_SETTINGS,
  normalizePlatformSettings,
  type PlatformSettings,
} from "@/types/platform";

export const PLATFORM_SETTINGS_COLUMNS =
  "id, brand_name, company_name, tagline, app_version, apk_version, apk_download_url, support_whatsapp, support_phone, support_email, website_url, office_address, announcement_banner, announcement_active, changelog, plan_catalog, updated_at";

/**
 * Per-request memoized loader for the singleton public platform_settings row.
 * Exposes ONLY non-secret branding, support, app version, changelog, banner, and plan catalog fields.
 */
export const getPublicPlatformSettings = cache(
  async (): Promise<PlatformSettings> => {
    if (!isSupabaseConfigured()) {
      return DEFAULT_PLATFORM_SETTINGS;
    }
    try {
      const supabaseAdmin = createAdminClient();
      const { data, error } = await supabaseAdmin
        .from("platform_settings")
        .select(PLATFORM_SETTINGS_COLUMNS)
        .eq("id", "default")
        .maybeSingle();

      if (error || !data) {
        return DEFAULT_PLATFORM_SETTINGS;
      }
      return normalizePlatformSettings(data);
    } catch {
      return DEFAULT_PLATFORM_SETTINGS;
    }
  }
);
