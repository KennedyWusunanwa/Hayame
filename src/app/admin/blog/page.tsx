import Link from "next/link";
import { ExternalLink, Plus, Star } from "lucide-react";
import { AdminNotice } from "@/components/admin/admin-notice";
import { PageHeader, Panel, primaryButtonClass } from "@/components/admin/admin-ui";
import { requireAdmin } from "@/lib/admin-auth";
import { formatPostDate, isLive, readingMinutes, type BlogPost } from "@/lib/blog-core";
import { getAllBlogPosts } from "@/lib/blog";
import { postCover } from "@/components/blog/post-card";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

function statusOf(post: BlogPost, now: Date) {
  if (post.status !== "published") return { label: "Draft", className: "bg-gray-100 text-gray-700" };
  if (!isLive(post, now)) return { label: "Scheduled", className: "bg-amber-100 text-amber-900" };
  return { label: "Live", className: "bg-emerald-100 text-emerald-800" };
}

export default async function AdminBlogPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireAdmin("content.manage");
  const params = await searchParams;
  const posts = await getAllBlogPosts({ fresh: true });
  const now = new Date();
  const live = posts.filter((p) => isLive(p, now)).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin · Site"
        title="Blog"
        description={`Write and publish posts for hayamegh.com/blog. ${live} live, ${posts.length - live} draft or scheduled. Live posts are added to the sitemap for Google automatically.`}
        actions={
          <>
            <Link href="/blog" target="_blank" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-white px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50">
              View blog <ExternalLink className="h-4 w-4" />
            </Link>
            <Link href="/admin/blog/new" className={primaryButtonClass}>
              <Plus className="h-4 w-4" /> New post
            </Link>
          </>
        }
      />
      {params.notice === "deleted" ? <AdminNotice tone="success" title="Post deleted" /> : null}
      {params.error ? <AdminNotice tone="error" title="Something went wrong" description={params.error} /> : null}

      <Panel>
        {posts.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-500">No posts yet. Start with “New post”.</p>
        ) : (
          <ul className="divide-y divide-border/70">
            {posts.map((post) => {
              const status = statusOf(post, now);
              const cover = postCover(post);
              return (
                <li key={post.id} className="flex items-center gap-4 py-3.5">
                  <div className="h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                    {cover ? (
                       
                      <img src={cover} alt="" className="h-full w-full object-cover" loading="lazy" />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link href={`/admin/blog/${post.id}`} className="flex items-center gap-1.5 font-semibold text-[#0A2B54] hover:text-brand">
                      {post.featured ? <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Featured" /> : null}
                      <span className="truncate">{post.title}</span>
                    </Link>
                    <p className="mt-0.5 truncate text-xs text-gray-500">
                      {post.category} · {formatPostDate(post.publishedAt)} · {readingMinutes(post.body)} min · {post.author}
                    </p>
                  </div>
                  <span className={cn("hidden shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold sm:inline-flex", status.className)}>
                    {status.label}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <Link href={`/admin/blog/${post.id}`} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-brand hover:bg-brand/10">
                      Edit
                    </Link>
                    {status.label === "Live" ? (
                      <Link href={`/blog/${post.slug}`} target="_blank" className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100" aria-label="Open the post">
                        <ExternalLink className="h-4 w-4" />
                      </Link>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
