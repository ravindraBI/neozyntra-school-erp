import { redirect } from "next/navigation";
import { getVerifiedPortalContext } from "@/lib/auth/portal-session";
import { PortalLoginForm } from "@/components/portal/PortalLoginForm";

export const dynamic = "force-dynamic";

export default async function PortalLoginPage() {
  const existing = await getVerifiedPortalContext();
  if (existing.ok) {
    redirect("/portal");
  }
  return <PortalLoginForm />;
}
