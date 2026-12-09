"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-auth";
import { pingIndexNow } from "@/lib/indexnow";
import { logAdminAction } from "@/lib/admin-audit";
import { normalizeBlogPost, slugify, type BlogPost } from "@/lib/blog-core";
import {
  createBlogUploadSlot,
  getAllBlogPosts,
  newBlogPostId,
  saveBlogPosts,
} from "@/lib/blog";

function field(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function back(id: string, query: Record<string, string>): never {
  const qs = new URLSearchParams(query).toString();
  redirect(`/admin/blog/${id}${qs ? `?${qs}` : ""}`);
}

export async function saveBlogPostAction(formData: FormData) {
  const actor = await requireAdmin("content.manage");
  const intent = field(formData, "intent"); // save | publish | unpublish
  const existingId = field(formData, "id");
  const posts = await getAllBlogPosts({ fresh: true });
  const existing = existingId ? posts.find((p) => p.id === existingId) : undefined;
  if (existingId && !existing) redirect("/admin/blog?error=That%20post%20no%20longer%20exists");

  const id = existing?.id ?? newBlogPostId();
  const title = field(formData, "title");
  if (!title) back(existing ? id : "new", { error: "Give the post a title." });

  // A unique address: the typed slug (or the title), with -2, -3… if taken.
  const base = slugify(field(formData, "slug") || title) || "post";
  let slug = base;
  for (let n = 2; posts.some((p) => p.slug === slug && p.id !== id); n++) slug = `${base}-${n}`;

  const status =
    intent === "publish" ? "published" : intent === "unpublish" ? "draft" : (existing?.status ?? "draft");
  const now = new Date().toISOString();
  const post = normalizeBlogPost({
    id,
    slug,
    title,
    excerpt: field(formData, "excerpt"),
    body: String(formData.get("body") ?? ""),
    category: field(formData, "category"),
    tags: field(formData, "tags").split(","),
    author: field(formData, "author"),
    authorRole: field(formData, "authorRole"),
    cover: field(formData, "cover"),
    coverAlt: field(formData, "coverAlt"),
    status,
    featured: formData.get("featured") === "on",
    publishedAt: field(formData, "publishedAt"),
    seoTitle: field(formData, "seoTitle"),
    seoDescription: field(formData, "seoDescription"),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    updatedBy: actor.email,
  });
  if (!post) back(existing ? id : "new", { error: "The post could not be read. Check the title." });

  // Only one featured post at a time.
  const others: BlogPost[] = posts
    .filter((p) => p.id !== id)
    .map((p) => (post!.featured && p.featured ? { ...p, featured: false } : p));

  try {
    await saveBlogPosts([...others, post!]);
  } catch (error) {
    back(existing ? id : "new", {
      error: error instanceof Error ? error.message : "Could not save the post.",
    });
  }

  const wasLive = existing?.status === "published";
  const action =
    intent === "publish" && !wasLive
      ? "blog.published"
      : intent === "unpublish" && wasLive
        ? "blog.unpublished"
        : "blog.updated";
  await logAdminAction({
    action,
    summary:
      action === "blog.published"
        ? `${actor.name} published the blog post "${post!.title}"`
        : action === "blog.unpublished"
          ? `${actor.name} took down the blog post "${post!.title}"`
          : `${actor.name} edited the blog post "${post!.title}"`,
    targetType: "blog_post",
    targetId: id,
    metadata: { slug: post!.slug, status: post!.status },
    actor,
  });
  // Tell Bing and the other IndexNow search engines straight away.
  if (post!.status === "published" || wasLive) {
    await pingIndexNow([`/blog/${post!.slug}`, "/blog"]);
  }
  back(id, { notice: intent === "publish" ? "published" : intent === "unpublish" ? "unpublished" : "saved" });
}

export async function deleteBlogPostAction(formData: FormData) {
  const actor = await requireAdmin("content.manage");
  const id = field(formData, "id");
  if (formData.get("confirm") !== "on") back(id, { error: "Tick the box to confirm the delete." });
  const posts = await getAllBlogPosts({ fresh: true });
  const post = posts.find((p) => p.id === id);
  if (!post) redirect("/admin/blog");
  try {
    await saveBlogPosts(posts.filter((p) => p.id !== id));
  } catch (error) {
    back(id, { error: error instanceof Error ? error.message : "Could not delete the post." });
  }
  await logAdminAction({
    action: "blog.deleted",
    summary: `${actor.name} deleted the blog post "${post!.title}"`,
    targetType: "blog_post",
    targetId: id,
    metadata: { slug: post!.slug },
    actor,
  });
  redirect(`/admin/blog?notice=deleted`);
}

/** A one-time upload slot for a picture; the browser uploads straight to storage. */
export async function createBlogUploadAction(contentType: string) {
  await requireAdmin("content.manage");
  try {
    return { ok: true as const, ...(await createBlogUploadSlot(contentType)) };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Upload failed." };
  }
}
