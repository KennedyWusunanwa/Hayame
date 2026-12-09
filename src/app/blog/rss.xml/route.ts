// RSS feed of the live blog posts, with each post in full. Other sites
// (Dev.to's RSS import, Feedly, news aggregators) copy posts from here; every
// copy links back to the original on hayamegh.com.
import { markdownToHtml } from "@/lib/blog-core";
import { postCover } from "@/components/blog/post-card";
import { getLiveBlogPosts } from "@/lib/blog";

export const dynamic = "force-dynamic";

const SITE = "https://www.hayamegh.com";

function xml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function cdata(text: string) {
  return `<![CDATA[${text.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
}

export async function GET() {
  const posts = (await getLiveBlogPosts()).slice(0, 50);
  const items = posts
    .map((post) => {
      const url = `${SITE}/blog/${post.slug}`;
      const cover = postCover(post);
      const coverUrl = cover ? (cover.startsWith("/") ? `${SITE}${cover}` : cover) : null;
      const html =
        (coverUrl ? `<p><img src="${xml(coverUrl)}" alt="${xml(post.coverAlt || post.title)}" /></p>\n` : "") +
        markdownToHtml(post.body) +
        `\n<p><em>This post first appeared on the <a href="${url}">Hayame blog</a>.</em></p>`;
      return `    <item>
      <title>${xml(post.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(`${post.publishedAt}T09:00:00Z`).toUTCString()}</pubDate>
      <dc:creator>${xml(post.author)}</dc:creator>
      <category>${xml(post.category)}</category>
${post.tags.map((tag) => `      <category>${xml(tag)}</category>`).join("\n")}
      <description>${xml(post.excerpt)}</description>
      <content:encoded>${cdata(html)}</content:encoded>${
        coverUrl ? `\n      <enclosure url="${xml(coverUrl)}" type="image/jpeg" length="0" />` : ""
      }
    </item>`;
    })
    .join("\n");

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>The Hayame blog</title>
    <link>${SITE}/blog</link>
    <atom:link href="${SITE}/blog/rss.xml" rel="self" type="application/rss+xml" />
    <description>News, guides and stories from Hayame, Ghana's peer-to-peer car rental marketplace.</description>
    <language>en-gh</language>
    <image><url>${SITE}/logo.png</url><title>The Hayame blog</title><link>${SITE}/blog</link></image>
${posts[0] ? `    <lastBuildDate>${new Date(posts[0].updatedAt).toUTCString()}</lastBuildDate>\n` : ""}${items}
  </channel>
</rss>`;

  return new Response(body, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=600, stale-while-revalidate=3600",
    },
  });
}
