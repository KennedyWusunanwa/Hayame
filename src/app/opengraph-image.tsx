import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { socialImageAlt, socialImageSize } from "@/components/seo/social-preview-image";

// The picture shown next to Hayame in Google results and in link previews
// (WhatsApp, X, Facebook): a real photo of the Hayame stand, served as a
// small JPEG so every app shows it (WhatsApp skips previews over ~300 KB).
export const runtime = "nodejs";
export const alt = socialImageAlt;
export const size = socialImageSize;
export const contentType = "image/jpeg";

export default async function Image() {
  const photo = await readFile(join(process.cwd(), "public", "og", "hayame-stand.jpg"));
  return new Response(new Uint8Array(photo), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" },
  });
}
