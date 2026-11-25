import { NextResponse } from "next/server";
import { ANDROID_APK_URL, IOS_APP_STORE_URL } from "@/lib/support";

export const dynamic = "force-dynamic";

/**
 * One link for "get or update the app": iPhones and iPads go straight to the
 * App Store, Android phones straight to the APK download, everything else to
 * the download page. Used in announcements, push notifications and emails.
 */
export function GET(req: Request) {
  const agent = req.headers.get("user-agent") ?? "";
  const site = new URL(req.url).origin;
  let target = `${site}/download`;
  if (/iPhone|iPad|iPod/i.test(agent) && IOS_APP_STORE_URL) {
    target = IOS_APP_STORE_URL;
  } else if (/Android/i.test(agent) && ANDROID_APK_URL) {
    target = ANDROID_APK_URL.startsWith("/")
      ? `${site}${ANDROID_APK_URL}`
      : ANDROID_APK_URL;
  }
  return NextResponse.redirect(target, {
    status: 302,
    headers: { "Cache-Control": "no-store" },
  });
}
