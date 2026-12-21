import { redirect } from "next/navigation";
import {
  SchoolSettingsView,
  type SettingsTabKey,
} from "@/components/settings/SchoolSettingsView";

interface SettingsPageProps {
  searchParams: Promise<{ tab?: string | string[] }>;
}

const VALID_TABS: readonly SettingsTabKey[] = [
  "branding",
  "appearance",
  "rules",
  "whatsapp",
  "security",
];

export default async function SchoolSettingsPage({
  searchParams,
}: SettingsPageProps) {
  const params = await searchParams;
  const rawTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;

  // Preserve legacy tab deep-links cleanly
  if (rawTab === "audit") {
    redirect("/dashboard/logs");
  }
  const normalizedTab = rawTab === "sessions" ? "rules" : rawTab;

  const initialTab = VALID_TABS.includes(normalizedTab as SettingsTabKey)
    ? (normalizedTab as SettingsTabKey)
    : "branding";

  return <SchoolSettingsView initialTab={initialTab} />;
}
