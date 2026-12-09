import Image from "next/image";
import Link from "next/link";
import { firstImage, formatPostDate, readingMinutes, type BlogPost } from "@/lib/blog-core";
import { cn } from "@/lib/utils";

export function postCover(post: BlogPost) {
  return post.cover || firstImage(post.body);
}

export function BlogCover({
  post,
  sizes,
  priority,
  className,
}: {
  post: BlogPost;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  const src = postCover(post);
  return (
    <div className={cn("relative aspect-[16/9] overflow-hidden bg-[#0A2B54]", className)}>
      {src ? (
        <Image
          src={src}
          alt={post.coverAlt || post.title}
          fill
          sizes={sizes}
          priority={priority}
          className="object-cover transition duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full items-center justify-center bg-gradient-to-br from-brand to-[#0A2B54] p-6">
          <span className="text-center text-xl font-black tracking-tight text-white">{post.title}</span>
        </div>
      )}
    </div>
  );
}

export function PostMeta({ post, className }: { post: BlogPost; className?: string }) {
  return (
    <p className={cn("text-sm text-gray-500", className)}>
      <time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt)}</time>
      <span aria-hidden="true"> · </span>
      {readingMinutes(post.body)} min read
    </p>
  );
}

export function PostCard({ post }: { post: BlogPost }) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-3xl border border-border/80 bg-white shadow-[0_1px_2px_rgba(10,43,84,0.05)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-20px_rgba(10,43,84,0.35)]">
      <Link href={`/blog/${post.slug}`} className="flex flex-1 flex-col" aria-label={post.title}>
        <BlogCover post={post} sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 400px" />
        <div className="flex flex-1 flex-col p-6">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand">{post.category}</p>
          <h3 className="mt-2 text-xl font-black leading-snug tracking-tight text-[#0A2B54] group-hover:text-brand">
            {post.title}
          </h3>
          {post.excerpt ? (
            <p className="mt-3 line-clamp-3 text-[0.95rem] leading-relaxed text-gray-600">{post.excerpt}</p>
          ) : null}
          <PostMeta post={post} className="mt-auto pt-5" />
        </div>
      </Link>
    </article>
  );
}
