import { NextResponse } from "next/server";
import { runReleaseEmails } from "@/lib/car-location-campaign";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Runs once a day (see vercel.json). Until the App Store shows the iPhone
 * release with the car maps it only checks and returns; on the first run after
 * that it emails every renter and host, once (src/lib/car-location-campaign.ts).
 * Set APP_RELEASE_EMAILS=off in Vercel to stop it.
 */
export async function GET(req: Request) {
  // Vercel sends "Authorization: Bearer <CRON_SECRET>" when that variable is set.
  const secret = process.env.CRON_SECRET;
  const fromVercel = (req.headers.get("user-agent") ?? "").toLowerCase().includes("vercel-cron");
  if (secret ? req.headers.get("authorization") !== `Bearer ${secret}` : !fromVercel) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runReleaseEmails(createSupabaseAdminClient() as any);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[cron/app-release-emails] failed", error);
    return NextResponse.json({ message: "failed" }, { status: 500 });
  }
}
