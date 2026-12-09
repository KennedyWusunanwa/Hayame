// Blog posts live in one JSON file (blog-posts.json) in the private
// `app-config` Storage bucket, like the seasonal themes, so the blog needs no
// SQL to be run. Pictures go to the public `blog-media` bucket. Both are read
// and written with the service role on the server only.
import "server-only";
import { randomUUID } from "node:crypto";
import {
  isLive,
  normalizeBlogPosts,
  sortPosts,
  type BlogPost,
} from "@/lib/blog-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const CONFIG_BUCKET = "app-config";
const OBJECT = "blog-posts.json";
export const BLOG_MEDIA_BUCKET = "blog-media";
const CACHE_TTL_MS = 30_000;

let cache: { at: number; value: BlogPost[] } | null = null;

export function invalidateBlogCache() {
  cache = null;
}

/** Every post, drafts included, newest first. Empty if storage can't be read. */
export async function getAllBlogPosts(options?: { fresh?: boolean }): Promise<BlogPost[]> {
  const now = Date.now();
  if (!options?.fresh && cache && now - cache.at < CACHE_TTL_MS) return cache.value;
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("storage not configured");
    // Same cache-busting read as the seasonal themes: a fresh copy every time.
    const res = await fetch(
      `${url}/storage/v1/object/authenticated/${CONFIG_BUCKET}/${OBJECT}?v=${now}`,
      {
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Cache-Control": "no-cache" },
        cache: "no-store",
        signal: AbortSignal.timeout(5_000),
      },
    );
    if (!res.ok) {
      if (res.status === 400 || res.status === 404) {
        cache = { at: now, value: [] };
        return [];
      }
      if (cache) return cache.value;
      return [];
    }
    const value = normalizeBlogPosts(await res.json());
    cache = { at: now, value };
    return value;
  } catch {
    return cache?.value ?? [];
  }
}

/** Published posts whose date has come, newest first. */
export async function getLiveBlogPosts() {
  const now = new Date();
  return (await getAllBlogPosts()).filter((post) => isLive(post, now));
}

export async function getLiveBlogPost(slug: string) {
  return (await getLiveBlogPosts()).find((post) => post.slug === slug) ?? null;
}

async function ensureBucket(name: string, isPublic: boolean) {
  const admin = createSupabaseAdminClient() as any;
  const { error } = await admin.storage.createBucket(name, {
    public: isPublic,
    ...(isPublic
      ? {
          fileSizeLimit: 15 * 1024 * 1024,
          allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"],
        }
      : {}),
  });
  if (error && !/already exists|duplicate/i.test(error.message ?? "")) {
    throw new Error(`Could not prepare blog storage: ${error.message}`);
  }
  return admin;
}

export async function saveBlogPosts(posts: BlogPost[]) {
  const admin = await ensureBucket(CONFIG_BUCKET, false);
  const sorted = sortPosts(posts);
  const body = JSON.stringify({ version: 1, posts: sorted }, null, 2);
  const { error } = await admin.storage
    .from(CONFIG_BUCKET)
    .upload(OBJECT, new Blob([body], { type: "application/json" }), {
      upsert: true,
      contentType: "application/json",
      cacheControl: "0",
    });
  if (error) throw new Error(`Could not save the blog: ${error.message}`);
  cache = { at: Date.now(), value: sorted };
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

/**
 * A one-time upload slot in the public media bucket. The admin's browser sends
 * the picture straight to storage, so large photos never pass through a
 * server function (whose request size is limited).
 */
export async function createBlogUploadSlot(contentType: string) {
  const ext = EXTENSIONS[contentType];
  if (!ext) throw new Error("Use a JPG, PNG, WebP, GIF or AVIF picture.");
  const admin = await ensureBucket(BLOG_MEDIA_BUCKET, true);
  const month = new Date().toISOString().slice(0, 7);
  const path = `${month}/${randomUUID()}.${ext}`;
  const { data, error } = await admin.storage
    .from(BLOG_MEDIA_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) throw new Error(`Could not start the upload: ${error?.message ?? "unknown error"}`);
  const { data: pub } = admin.storage.from(BLOG_MEDIA_BUCKET).getPublicUrl(path);
  return { path, token: data.token as string, publicUrl: pub.publicUrl as string };
}

export function newBlogPostId() {
  return randomUUID();
}
