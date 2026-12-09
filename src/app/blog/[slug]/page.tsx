import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BlogMarkdown } from "@/components/blog/markdown";
import { PostCard, PostMeta, postCover } from "@/components/blog/post-card";
import { getLiveBlogPost, getLiveBlogPosts } from "@/lib/blog";

export const dynamic = "force-dynamic";

const SITE = "https://www.hayamegh.com";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getLiveBlogPost(slug);
  if (!post) return { title: "Post not found | Hayame" };
  const cover = postCover(post);
  const title = post.seoTitle || post.title;
  const description = post.seoDescription || post.excerpt;
  return {
    title: `${title} | Hayame`,
    description,
    alternates: {
      canonical: `/blog/${post.slug}`,
      types: { "application/rss+xml": [{ url: "/blog/rss.xml", title: "The Hayame blog" }] },
    },
    authors: [{ name: post.author }],
    openGraph: {
      type: "article",
      title,
      description,
      url: `/blog/${post.slug}`,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      authors: [post.author],
      tags: post.tags,
      ...(cover ? { images: [{ url: cover, alt: post.coverAlt || post.title }] } : {}),
    },
    twitter: {
      card: cover ? "summary_large_image" : "summary",
      title,
      description,
      ...(cover ? { images: [cover] } : {}),
    },
  };
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

function ShareLinks({ url, title }: { url: string; title: string }) {
  const text = encodeURIComponent(`${title} ${url}`);
  const links = [
    { label: "WhatsApp", href: `https://wa.me/?text=${text}` },
    { label: "X", href: `https://x.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}` },
    { label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` },
    { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}` },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-sm font-semibold text-gray-500">Share</span>
      {links.map((link) => (
        <a
          key={link.label}
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full border border-border bg-white px-3.5 py-1.5 text-sm font-semibold text-gray-700 transition hover:border-brand hover:text-brand"
        >
          {link.label}
        </a>
      ))}
    </div>
  );
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = await getLiveBlogPost(slug);
  if (!post) notFound();

  const all = await getLiveBlogPosts();
  const others = all.filter((p) => p.id !== post.id);
  const related = [
    ...others.filter((p) => p.category === post.category),
    ...others.filter((p) => p.category !== post.category),
  ].slice(0, 3);
  const cover = postCover(post);
  const url = `${SITE}/blog/${post.slug}`;

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    mainEntityOfPage: url,
    url,
    ...(cover ? { image: [cover.startsWith("/") ? `${SITE}${cover}` : cover] } : {}),
    articleSection: post.category,
    keywords: post.tags.join(", "),
    author:
      post.author === "Hayame Team"
        ? { "@type": "Organization", name: "Hayame", url: SITE }
        : { "@type": "Person", name: post.author, jobTitle: post.authorRole || undefined },
    publisher: {
      "@type": "Organization",
      "@id": `${SITE}/#organization`,
      name: "Hayame",
      logo: { "@type": "ImageObject", url: `${SITE}/logo.png` },
    },
  };

  return (
    <div className="bg-white">
      <script
        type="application/ld+json"
        // JSON.stringify output with "<" escaped cannot close the script tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}
      />
      <article>
        <header className="mx-auto max-w-3xl px-6 pt-10 sm:pt-14">
          <Link href="/blog" className="inline-flex items-center gap-2 text-sm font-semibold text-gray-500 transition hover:text-brand">
            <ArrowLeft className="h-4 w-4" /> All posts
          </Link>
          <p className="mt-8 text-xs font-bold uppercase tracking-[0.16em] text-brand">
            <Link href={`/blog?category=${encodeURIComponent(post.category)}`} className="hover:underline">
              {post.category}
            </Link>
          </p>
          <h1 className="mt-3 text-4xl font-black leading-[1.1] tracking-tight text-[#0A2B54] sm:text-5xl">{post.title}</h1>
          {post.excerpt ? <p className="mt-5 text-xl leading-relaxed text-gray-600">{post.excerpt}</p> : null}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-y border-border/70 py-5">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0A2B54] text-sm font-bold text-white" aria-hidden="true">
                {initials(post.author)}
              </span>
              <div>
                <p className="text-sm font-bold text-[#0A2B54]">{post.author}</p>
                <PostMeta post={post} className="mt-0.5" />
              </div>
            </div>
            <ShareLinks url={url} title={post.title} />
          </div>
        </header>

        {cover ? (
          <div className="mx-auto mt-10 max-w-5xl px-6">
            <div className="relative aspect-[16/9] overflow-hidden rounded-[1.75rem] bg-[#0A2B54]">
              <Image
                src={cover}
                alt={post.coverAlt || post.title}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 1024px"
                className="object-cover"
              />
            </div>
          </div>
        ) : null}

        <div className="mx-auto max-w-3xl px-6 pb-6 pt-10">
          <BlogMarkdown body={post.body} />
          {post.tags.length ? (
            <ul className="mt-12 flex flex-wrap gap-2" aria-label="Tags">
              {post.tags.map((tag) => (
                <li key={tag} className="rounded-full bg-[#F0F6FC] px-3 py-1 text-sm font-medium text-[#0A2B54]">
                  #{tag}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-10 rounded-3xl bg-[#0A2B54] p-7 text-white sm:p-9">
            <p className="text-2xl font-black tracking-tight text-white">
              Rent a car. <span className="text-[#5BB8F5]">Or earn from yours.</span>
            </p>
            <p className="mt-2 text-white/75">Hayame is on the web, iPhone and Android.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/download" className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 font-semibold text-white transition hover:brightness-110">
                Get the app
              </Link>
              <Link href="/become-host" className="inline-flex min-h-11 items-center rounded-xl border border-white/25 px-5 font-semibold text-white transition hover:bg-white/10">
                List your car
              </Link>
            </div>
          </div>
          <div className="mt-8">
            <ShareLinks url={url} title={post.title} />
          </div>
        </div>
      </article>

      {related.length ? (
        <section className="mt-10 bg-[#F5F8FC] py-14">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="text-2xl font-black tracking-tight text-[#0A2B54]">More from the blog</h2>
            <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((p) => (
                <PostCard key={p.id} post={p} />
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
