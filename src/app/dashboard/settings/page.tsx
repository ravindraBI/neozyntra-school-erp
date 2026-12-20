import {
  SchoolSettingsView,
  type SettingsTabKey,
} from "@/components/settings/SchoolSettingsView";

interface SettingsPageProps {
  searchParams: Promise<{ tab?: string | string[] }>;
}

const VALID_TABS: readonly SettingsTabKey[] = ["branding", "sessions", "audit"];

export default async function SchoolSettingsPage({
  searchParams,
}: SettingsPageProps) {
  const params = await searchParams;
  const rawTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const initialTab = VALID_TABS.includes(rawTab as SettingsTabKey)
    ? (rawTab as SettingsTabKey)
    : "branding";

  return <SchoolSettingsView initialTab={initialTab} />;
}
