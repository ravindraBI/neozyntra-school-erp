import type { ReactNode } from "react";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { SchoolContextProvider } from "@/components/dashboard/SchoolContextProvider";
import { requireActiveSchoolContext } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const initialContext = await requireActiveSchoolContext();

  return (
    <SchoolContextProvider initialContext={initialContext}>
      <DashboardShell>{children}</DashboardShell>
    </SchoolContextProvider>
  );
}
