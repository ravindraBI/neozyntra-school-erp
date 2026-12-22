import type { ReactNode } from "react";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { SchoolContextProvider } from "@/components/dashboard/SchoolContextProvider";
import { requireActiveSchoolContext } from "@/lib/auth/guards";
import { getPublicPlatformSettings } from "@/lib/super-admin/platform-settings";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [initialContext, platformSettings] = await Promise.all([
    requireActiveSchoolContext(),
    getPublicPlatformSettings(),
  ]);

  const activeAnnouncement =
    platformSettings.announcement_active &&
    platformSettings.announcement_banner.trim()
      ? platformSettings.announcement_banner.trim()
      : null;

  return (
    <SchoolContextProvider initialContext={initialContext}>
      <DashboardShell announcementBanner={activeAnnouncement}>
        {children}
      </DashboardShell>
    </SchoolContextProvider>
  );
}
