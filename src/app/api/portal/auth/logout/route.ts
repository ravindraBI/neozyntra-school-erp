import { NextResponse } from "next/server";
import { clearPortalSessionCookie } from "@/lib/auth/portal-session";

export async function POST() {
  const response = NextResponse.json({ ok: true }, { status: 200 });
  clearPortalSessionCookie(response);
  return response;
}
