import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { AdminNotice } from "@/components/admin/admin-notice";
import { BlogEditor } from "@/components/admin/blog-editor";
import { PageHeader, dangerButtonClass } from "@/components/admin/admin-ui";
import { PendingSubmitButton } from "@/components/admin/pending-submit-button";
import { requireAdmin } from "@/lib/admin-auth";
import { isLive } from "@/lib/blog-core";
import { getAllBlogPosts } from "@/lib/blog";
import { deleteBlogPostAction } from "@/app/admin/blog/actions";

export const dynamic = "force-dynamic";

const NOTICES: Record<string, string> = {
  published: "Published. It's live on the blog now (or on its post date).",
  unpublished: "Taken down. The post is a draft again.",
  saved: "Saved.",
};

export default async function AdminBlogPostPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireAdmin("content.manage");
  const { id } = await params;
  const query = await searchParams;
  const post = id === "new" ? null : ((await getAllBlogPosts({ fresh: true })).find((p) => p.id === id) ?? null);
  if (id !== "new" && !post) notFound();

  return (
    <div className="space-y-6">
      <Link href="/admin/blog" className="inline-flex items-center gap-2 text-sm font-semibold text-gray-500 hover:text-brand">
        <ArrowLeft className="h-4 w-4" /> All posts
      </Link>
      <PageHeader
        eyebrow="Admin · Blog"
        title={post ? "Edit post" : "New post"}
        actions={
          post && isLive(post) ? (
            <Link href={`/blog/${post.slug}`} target="_blank" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-white px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50">
              View live <ExternalLink className="h-4 w-4" />
            </Link>
          ) : null
        }
      />
      {query.notice && NOTICES[query.notice] ? <AdminNotice tone="success" title={NOTICES[query.notice]} /> : null}
      {query.error ? <AdminNotice tone="error" title="Couldn't save" description={query.error} /> : null}

      <BlogEditor key={post?.updatedAt ?? "new"} post={post} />

      {post ? (
        <form action={deleteBlogPostAction} className="flex flex-wrap items-center gap-4 rounded-2xl border border-red-200 bg-red-50/40 p-5">
          <input type="hidden" name="id" value={post.id} />
          <label className="flex items-center gap-2 text-sm font-semibold text-red-900">
            <input type="checkbox" name="confirm" className="h-4 w-4 rounded border-red-300" />
            Yes, delete this post for good
          </label>
          <PendingSubmitButton className={dangerButtonClass} pendingLabel="Deleting…">
            Delete post
          </PendingSubmitButton>
        </form>
      ) : null}
    </div>
  );
}
