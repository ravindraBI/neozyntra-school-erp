import { NextResponse } from "next/server";
import { getPublicPlatformSettings } from "@/lib/super-admin/platform-settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getPublicPlatformSettings();
  return NextResponse.json(
    { settings },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    }
  );
}
