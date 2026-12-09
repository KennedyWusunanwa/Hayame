// Blog posts: types, validation and a small Markdown reader shared by the
// server (storage, pages) and the admin editor's live preview. No server-only
// imports here.

export const BLOG_CATEGORIES = [
  "Our story",
  "News",
  "Guides",
  "Hosts",
  "Safety",
  "Product",
] as const;
export type BlogCategory = (typeof BLOG_CATEGORIES)[number];

export type BlogStatus = "draft" | "published";

export type BlogPost = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  /** Markdown: ## / ### headings, paragraphs, **bold**, *italic*, [links](url), lists, > quotes, ![images](url). */
  body: string;
  category: BlogCategory;
  tags: string[];
  author: string;
  authorRole: string;
  /** Public image URL (blog-media bucket) or a site path. */
  cover: string | null;
  coverAlt: string;
  status: BlogStatus;
  featured: boolean;
  /** YYYY-MM-DD, shown as the post date and used for ordering. */
  publishedAt: string;
  seoTitle: string;
  seoDescription: string;
  createdAt: string;
  updatedAt: string;
  updatedBy: string | null;
};

export const TITLE_MAX = 120;
export const EXCERPT_MAX = 280;
export const BODY_MAX = 60_000;

export function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

function str(value: unknown, max = 500) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function isoDate(value: unknown) {
  const text = str(value, 40);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : "";
}

/** Coerces one stored or submitted post into a valid shape; null when it cannot be saved. */
export function normalizeBlogPost(raw: unknown): BlogPost | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = str(r.title, TITLE_MAX);
  const slug = slugify(str(r.slug, 120) || title);
  const id = str(r.id, 64);
  if (!title || !slug || !id) return null;
  const category = (BLOG_CATEGORIES as readonly string[]).includes(
    str(r.category, 40),
  )
    ? (str(r.category, 40) as BlogCategory)
    : "News";
  const tags = (Array.isArray(r.tags) ? r.tags : [])
    .map((tag) => str(tag, 40).toLowerCase())
    .filter(Boolean)
    .slice(0, 10);
  const now = new Date().toISOString();
  return {
    id,
    slug,
    title,
    excerpt: str(r.excerpt, EXCERPT_MAX),
    body: typeof r.body === "string" ? r.body.slice(0, BODY_MAX) : "",
    category,
    tags,
    author: str(r.author, 80) || "Hayame Team",
    authorRole: str(r.authorRole, 80),
    cover: str(r.cover, 600) || null,
    coverAlt: str(r.coverAlt, 200),
    status: r.status === "published" ? "published" : "draft",
    featured: r.featured === true,
    publishedAt: isoDate(r.publishedAt) || now.slice(0, 10),
    seoTitle: str(r.seoTitle, 90),
    seoDescription: str(r.seoDescription, 200),
    createdAt: str(r.createdAt, 40) || now,
    updatedAt: str(r.updatedAt, 40) || now,
    updatedBy: str(r.updatedBy, 200) || null,
  };
}

export function normalizeBlogPosts(raw: unknown): BlogPost[] {
  const list =
    raw && typeof raw === "object" && Array.isArray((raw as any).posts)
      ? (raw as any).posts
      : [];
  const seen = new Set<string>();
  const posts: BlogPost[] = [];
  for (const item of list) {
    const post = normalizeBlogPost(item);
    if (!post || seen.has(post.id)) continue;
    seen.add(post.id);
    posts.push(post);
  }
  return sortPosts(posts);
}

export function sortPosts(posts: BlogPost[]) {
  return [...posts].sort(
    (a, b) =>
      b.publishedAt.localeCompare(a.publishedAt) ||
      b.createdAt.localeCompare(a.createdAt),
  );
}

/** A post is public once published and its date has come (Ghana time = GMT). */
export function isLive(post: BlogPost, now = new Date()) {
  return (
    post.status === "published" &&
    post.publishedAt <= now.toISOString().slice(0, 10)
  );
}

export function readingMinutes(body: string) {
  const words = body.replace(/!\[[^\]]*\]\([^)]*\)/g, "").split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

export function formatPostDate(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

// ---------------------------------------------------------------------------
// Markdown: a deliberately small subset, parsed to plain data and rendered as
// React elements (never as raw HTML), so a post can't inject markup or script.

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "link"; href: string; children: Inline[] };

export type Block =
  | { type: "heading"; level: 2 | 3; children: Inline[]; id: string }
  | { type: "paragraph"; children: Inline[] }
  | { type: "image"; src: string; alt: string }
  | { type: "quote"; children: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] };

/** Only web links, site paths, mail and phone links survive. */
export function safeHref(href: string) {
  const value = href.trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(value)) return value;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  if (value.startsWith("#")) return value;
  return null;
}

function safeImage(src: string) {
  const value = src.trim();
  if (/^https:\/\//i.test(value)) return value;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  return null;
}

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let buffer = "";
  const flush = () => {
    if (buffer) out.push({ type: "text", text: buffer });
    buffer = "";
  };
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest);
    if (link) {
      const href = safeHref(link[2]);
      flush();
      if (href) out.push({ type: "link", href, children: parseInline(link[1]) });
      else out.push(...parseInline(link[1]));
      i += link[0].length;
      continue;
    }
    const strong = /^\*\*([^*]+(?:\*(?!\*)[^*]*)*)\*\*/.exec(rest);
    if (strong) {
      flush();
      out.push({ type: "strong", children: parseInline(strong[1]) });
      i += strong[0].length;
      continue;
    }
    const em = /^\*([^*\s][^*]*)\*/.exec(rest) ?? /^_([^_\s][^_]*)_(?![A-Za-z0-9])/.exec(rest);
    if (em && (i === 0 || !/[A-Za-z0-9]/.test(text[i - 1]))) {
      flush();
      out.push({ type: "em", children: parseInline(em[1]) });
      i += em[0].length;
      continue;
    }
    buffer += text[i];
    i += 1;
  }
  flush();
  return out;
}

export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((node) => (node.type === "text" ? node.text : inlineText(node.children)))
    .join("");
}

export function parseMarkdown(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  const usedIds = new Set<string>();
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let quote: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: "paragraph", children: parseInline(paragraph.join(" ")) });
    }
    paragraph = [];
  };
  const flushList = () => {
    if (list) {
      blocks.push({
        type: "list",
        ordered: list.ordered,
        items: list.items.map((item) => parseInline(item)),
      });
    }
    list = null;
  };
  const flushQuote = () => {
    if (quote.length) blocks.push({ type: "quote", children: parseInline(quote.join(" ")) });
    quote = [];
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) {
      flushAll();
      continue;
    }
    const heading = /^(#{2,3})\s+(.+)$/.exec(trimmed);
    if (heading) {
      flushAll();
      const children = parseInline(heading[2]);
      let id = slugify(inlineText(children)) || "section";
      while (usedIds.has(id)) id = `${id}-2`;
      usedIds.add(id);
      blocks.push({ type: "heading", level: heading[1].length as 2 | 3, children, id });
      continue;
    }
    const image = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(trimmed);
    if (image) {
      flushAll();
      const src = safeImage(image[2]);
      if (src) blocks.push({ type: "image", src, alt: image[1] });
      continue;
    }
    if (trimmed.startsWith(">")) {
      flushParagraph();
      flushList();
      quote.push(trimmed.replace(/^>\s?/, ""));
      continue;
    }
    const bullet = /^[-*]\s+(.+)$/.exec(trimmed);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(trimmed);
    if (bullet || numbered) {
      flushParagraph();
      flushQuote();
      const ordered = Boolean(numbered);
      const current = list as { ordered: boolean; items: string[] } | null;
      if (!current || current.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list!.items.push((bullet ?? numbered)![1]);
      continue;
    }
    if (list && /^\s{2,}\S/.test(line)) {
      // Continuation of the previous list item.
      const current = list as { ordered: boolean; items: string[] };
      current.items[current.items.length - 1] += ` ${trimmed}`;
      continue;
    }
    flushList();
    flushQuote();
    paragraph.push(trimmed);
  }
  flushAll();
  return blocks;
}

/** First image in the body, for posts without a cover. */
export function firstImage(body: string) {
  const block = parseMarkdown(body).find((b) => b.type === "image");
  return block && block.type === "image" ? block.src : null;
}

// ---------------------------------------------------------------------------
// HTML for the RSS feed (other sites copy posts from it). Built from the same
// parsed blocks, with every piece of text escaped.

const SITE_URL = "https://www.hayamegh.com";

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function absolute(url: string) {
  return url.startsWith("/") ? `${SITE_URL}${url}` : url;
}

function inlineHtml(nodes: Inline[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case "text":
          return escapeHtml(node.text);
        case "strong":
          return `<strong>${inlineHtml(node.children)}</strong>`;
        case "em":
          return `<em>${inlineHtml(node.children)}</em>`;
        case "link":
          return `<a href="${escapeHtml(absolute(node.href))}">${inlineHtml(node.children)}</a>`;
      }
    })
    .join("");
}

export function markdownToHtml(markdown: string) {
  return parseMarkdown(markdown)
    .map((block) => {
      switch (block.type) {
        case "heading":
          return `<h${block.level}>${inlineHtml(block.children)}</h${block.level}>`;
        case "paragraph":
          return `<p>${inlineHtml(block.children)}</p>`;
        case "image":
          return `<figure><img src="${escapeHtml(absolute(block.src))}" alt="${escapeHtml(block.alt)}" />${
            block.alt ? `<figcaption>${escapeHtml(block.alt)}</figcaption>` : ""
          }</figure>`;
        case "quote":
          return `<blockquote><p>${inlineHtml(block.children)}</p></blockquote>`;
        case "list": {
          const tag = block.ordered ? "ol" : "ul";
          return `<${tag}>${block.items.map((item) => `<li>${inlineHtml(item)}</li>`).join("")}</${tag}>`;
        }
      }
    })
    .join("\n");
}
