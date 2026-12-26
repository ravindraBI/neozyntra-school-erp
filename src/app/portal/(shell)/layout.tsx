import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import {
  getVerifiedPortalContext,
  toPublicPortalSessionContext,
} from "@/lib/auth/portal-session";
import { PortalShell } from "@/components/portal/PortalShell";

export const dynamic = "force-dynamic";

export default async function PortalShellLayout({
  children,
}: {
  children: ReactNode;
}) {
  const result = await getVerifiedPortalContext();
  if (!result.ok) {
    redirect("/portal/login");
  }

  const publicContext = toPublicPortalSessionContext(result.ctx);
  return <PortalShell initialContext={publicContext}>{children}</PortalShell>;
}
