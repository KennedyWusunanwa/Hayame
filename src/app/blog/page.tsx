import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BlogCover, PostCard, PostMeta } from "@/components/blog/post-card";
import { BLOG_CATEGORIES } from "@/lib/blog-core";
import { getLiveBlogPosts } from "@/lib/blog";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const DESCRIPTION =
  "News, guides and stories from Hayame: renting a car in Ghana, earning from the car you own, staying safe, and the young team building it.";

export const metadata: Metadata = {
  title: "Blog | Hayame",
  description: DESCRIPTION,
  alternates: {
    canonical: "/blog",
    types: { "application/rss+xml": [{ url: "/blog/rss.xml", title: "The Hayame blog" }] },
  },
  openGraph: { title: "The Hayame blog", description: DESCRIPTION, url: "/blog", type: "website" },
};

export default async function BlogIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const { category } = await searchParams;
  const posts = await getLiveBlogPosts();
  const active = BLOG_CATEGORIES.find((c) => c === category) ?? null;
  const used = BLOG_CATEGORIES.filter((c) => posts.some((p) => p.category === c));
  const filtered = active ? posts.filter((p) => p.category === active) : posts;
  const featured = active ? null : (posts.find((p) => p.featured) ?? posts[0] ?? null);
  const rest = featured ? filtered.filter((p) => p.id !== featured.id) : filtered;

  return (
    <div className="bg-[#F5F8FC]">
      <section className="border-b border-border/60 bg-white">
        <div className="mx-auto max-w-6xl px-6 pb-10 pt-14 sm:pt-16">
          <p className="text-sm font-bold uppercase tracking-[0.16em] text-brand">The Hayame blog</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-black tracking-tight text-[#0A2B54] sm:text-5xl">
            Stories from the road<span className="text-brand">.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-gray-600">{DESCRIPTION}</p>
          {used.length > 1 ? (
            <nav className="mt-8 flex flex-wrap gap-2" aria-label="Blog categories">
              <Link
                href="/blog"
                className={cn(
                  "rounded-full border px-4 py-2 text-sm font-semibold transition",
                  !active ? "border-[#0A2B54] bg-[#0A2B54] text-white" : "border-border bg-white text-gray-700 hover:border-brand hover:text-brand",
                )}
              >
                All posts
              </Link>
              {used.map((c) => (
                <Link
                  key={c}
                  href={`/blog?category=${encodeURIComponent(c)}`}
                  className={cn(
                    "rounded-full border px-4 py-2 text-sm font-semibold transition",
                    active === c ? "border-[#0A2B54] bg-[#0A2B54] text-white" : "border-border bg-white text-gray-700 hover:border-brand hover:text-brand",
                  )}
                >
                  {c}
                </Link>
              ))}
            </nav>
          ) : null}
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 py-12">
        {posts.length === 0 ? (
          <p className="rounded-3xl border border-border bg-white p-10 text-center text-gray-600">
            Our first stories are on the way. Check back soon.
          </p>
        ) : null}

        {featured ? (
          <article className="group overflow-hidden rounded-[2rem] border border-border/80 bg-white shadow-[0_1px_2px_rgba(10,43,84,0.05)]">
            <Link href={`/blog/${featured.slug}`} className="grid md:grid-cols-[1.25fr_1fr] md:items-center">
              <BlogCover post={featured} priority sizes="(max-width: 768px) 100vw, 640px" />
              <div className="flex flex-col justify-center p-7 sm:p-10">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand">
                  Featured · {featured.category}
                </p>
                <h2 className="mt-3 text-3xl font-black leading-tight tracking-tight text-[#0A2B54] group-hover:text-brand">
                  {featured.title}
                </h2>
                {featured.excerpt ? (
                  <p className="mt-4 text-lg leading-relaxed text-gray-600">{featured.excerpt}</p>
                ) : null}
                <PostMeta post={featured} className="mt-6" />
                <span className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-brand">
                  Read the story <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </span>
              </div>
            </Link>
          </article>
        ) : null}

        {rest.length > 0 ? (
          <div className={cn("grid gap-6 sm:grid-cols-2 lg:grid-cols-3", featured ? "mt-10" : "")}>
            {rest.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
        ) : active ? (
          <p className="text-gray-600">No posts in {active} yet.</p>
        ) : null}

        <section className="mt-16 overflow-hidden rounded-[2rem] bg-[#0A2B54] px-7 py-10 text-white sm:px-12 sm:py-12">
          <h2 className="text-3xl font-black tracking-tight text-white">
            Rent a car. <span className="text-[#5BB8F5]">Or earn from yours.</span>
          </h2>
          <p className="mt-3 max-w-xl text-white/75">
            Verified renters, payment held until you have the car, and Mobile Money built in. On the web, iPhone and Android.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/download" className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 font-semibold text-white transition hover:brightness-110">
              Get the app
            </Link>
            <Link href="/explore" className="inline-flex min-h-11 items-center rounded-xl border border-white/25 px-5 font-semibold text-white transition hover:bg-white/10">
              Browse cars
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
