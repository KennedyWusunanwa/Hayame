export const SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || "support@hayamegh.com";
export const SUPPORT_ADDRESS =
  process.env.NEXT_PUBLIC_SUPPORT_ADDRESS?.trim() ||
  "Accra Digital Centre, Ring Road West";
/** Hayame's YouTube channel (how-to videos and news). */
export const YOUTUBE_CHANNEL_URL =
  process.env.NEXT_PUBLIC_YOUTUBE_URL?.trim() ||
  "https://www.youtube.com/channel/UCTVQIFG7luHCJINREQTYzjg";
/** Hayame's official social accounts, in the order the footer shows them. */
export const INSTAGRAM_URL =
  process.env.NEXT_PUBLIC_INSTAGRAM_URL?.trim() ||
  "https://www.instagram.com/hayameofficial/";
export const FACEBOOK_URL =
  process.env.NEXT_PUBLIC_FACEBOOK_URL?.trim() ||
  "https://web.facebook.com/people/Hayame/61586173402672/";
export const TIKTOK_URL =
  process.env.NEXT_PUBLIC_TIKTOK_URL?.trim() ||
  "https://www.tiktok.com/@hayameofficial";
export const X_URL =
  process.env.NEXT_PUBLIC_X_URL?.trim() || "https://x.com/hayameofficial";
export const SNAPCHAT_URL =
  process.env.NEXT_PUBLIC_SNAPCHAT_URL?.trim() ||
  "https://snapchat.com/t/Dyf51i3d";
/** Every video on the channel, newest first. */
export const YOUTUBE_VIDEOS_URL = "https://www.youtube.com/@hayameofficial/videos";
/**
 * The how-to videos on YouTube. Each audience has one for the app and one for
 * the website. Replace a link here when a video is re-uploaded.
 */
export const HOW_TO_VIDEOS = {
  renter: {
    app: "https://www.youtube.com/shorts/3KXh-GVkSto",
    web: "https://www.youtube.com/watch?v=ZcyO84ElqbA",
  },
  host: {
    app: "https://www.youtube.com/shorts/toGCxl4-xF0",
    web: "https://www.youtube.com/watch?v=nqU7U90P5PY",
  },
} as const;
export const IOS_APP_STORE_URL =
  process.env.NEXT_PUBLIC_IOS_APP_STORE_URL?.trim() ||
  "https://apps.apple.com/gh/app/hayame/id6760410961";
export const ANDROID_PLAY_STORE_URL =
  process.env.NEXT_PUBLIC_ANDROID_PLAY_STORE_URL?.trim() || "";
export const ANDROID_APK_URL =
  process.env.NEXT_PUBLIC_ANDROID_APK_URL?.trim() ||
  "/downloads/hayame-android.apk";

export function getSupportEmailHref(value = SUPPORT_EMAIL) {
  return value ? `mailto:${value}` : "";
}

export function buildWebFallbackUrl(currentUrl: URL) {
  const fallbackUrl = new URL(currentUrl.toString());
  fallbackUrl.searchParams.set("web", "1");
  return fallbackUrl.toString();
}

export function getAppStoreFallback(
  platform: "ios" | "android",
  currentUrl: URL,
) {
  if (platform === "ios" && IOS_APP_STORE_URL) return IOS_APP_STORE_URL;
  if (platform === "android" && ANDROID_PLAY_STORE_URL)
    return ANDROID_PLAY_STORE_URL;
  return buildWebFallbackUrl(currentUrl);
}
