"use client";

import { useRef, useState, type ChangeEvent } from "react";
import {
  Bold,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Upload,
  X,
} from "lucide-react";
import { BlogMarkdown } from "@/components/blog/markdown";
import { PendingSubmitButton } from "@/components/admin/pending-submit-button";
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/admin/admin-ui";
import { Spinner } from "@/components/ui/spinner";
import { createBlogUploadAction, saveBlogPostAction } from "@/app/admin/blog/actions";
import {
  BLOG_CATEGORIES,
  EXCERPT_MAX,
  TITLE_MAX,
  readingMinutes,
  slugify,
  type BlogPost,
} from "@/lib/blog-core";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const AUTHORS = [
  { name: "Kennedy Wusunanwa Abubakar", role: "Co-founder & CTO" },
  { name: "Stanley Wusunchiri Abubakar", role: "Co-founder & Head of Supply" },
  { name: "Hayame Team", role: "Hayame" },
];

/** Shrinks big photos in the browser before upload (long side 2400 px, WebP). */
async function prepareImage(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const max = 2400;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 1.5 * 1024 * 1024) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.86));
  return blob && blob.size < file.size ? blob : file;
}

async function uploadImage(file: File): Promise<string> {
  const blob = await prepareImage(file);
  const type = blob.type || file.type;
  const slot = await createBlogUploadAction(type);
  if (!slot.ok) throw new Error(slot.error);
  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.storage
    .from("blog-media")
    .uploadToSignedUrl(slot.path, slot.token, blob, { contentType: type, cacheControl: "31536000" });
  if (error) throw new Error(error.message);
  return slot.publicUrl;
}

export function BlogEditor({ post }: { post: BlogPost | null }) {
  const [title, setTitle] = useState(post?.title ?? "");
  const [slug, setSlug] = useState(post?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(post));
  const [excerpt, setExcerpt] = useState(post?.excerpt ?? "");
  const [body, setBody] = useState(post?.body ?? "");
  const [cover, setCover] = useState(post?.cover ?? "");
  const [author, setAuthor] = useState(post?.author ?? AUTHORS[0].name);
  const [authorRole, setAuthorRole] = useState(post?.authorRole ?? AUTHORS[0].role);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [busy, setBusy] = useState<null | "cover" | "body">(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const bodyInput = useRef<HTMLInputElement>(null);

  const live = post?.status === "published";

  function edit(transform: (selected: string) => { text: string; select?: [number, number] }) {
    const area = bodyRef.current;
    if (!area) return;
    const start = area.selectionStart;
    const end = area.selectionEnd;
    const { text, select } = transform(body.slice(start, end));
    const next = body.slice(0, start) + text + body.slice(end);
    setBody(next);
    requestAnimationFrame(() => {
      area.focus();
      const [a, b] = select ?? [text.length, text.length];
      area.setSelectionRange(start + a, start + b);
    });
  }

  const wrap = (mark: string, placeholder: string) =>
    edit((s) => {
      const inner = s || placeholder;
      return { text: `${mark}${inner}${mark}`, select: [mark.length, mark.length + inner.length] };
    });

  const linePrefix = (prefix: string, placeholder: string) =>
    edit((s) => {
      const lines = (s || placeholder).split("\n").map((line, i) =>
        prefix === "1. " ? `${i + 1}. ${line}` : `${prefix}${line}`,
      );
      const text = `\n${lines.join("\n")}\n`;
      return { text, select: [1, text.length - 1] };
    });

  const link = () =>
    edit((s) => {
      const label = s || "link text";
      const text = `[${label}](https://)`;
      return { text, select: [label.length + 3, text.length - 1] };
    });

  async function onCoverFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy("cover");
    setUploadError(null);
    try {
      setCover(await uploadImage(file));
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(null);
    }
  }

  async function onBodyFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    setBusy("body");
    setUploadError(null);
    try {
      const lines: string[] = [];
      for (const file of files) {
        const url = await uploadImage(file);
        const alt = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
        lines.push(`![${alt}](${url})`);
      }
      edit(() => ({ text: `\n\n${lines.join("\n\n")}\n\n` }));
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(null);
    }
  }

  const toolbar = [
    { label: "Heading", icon: Heading2, run: () => linePrefix("## ", "Heading") },
    { label: "Subheading", icon: Heading3, run: () => linePrefix("### ", "Subheading") },
    { label: "Bold", icon: Bold, run: () => wrap("**", "bold text") },
    { label: "Italic", icon: Italic, run: () => wrap("*", "italic text") },
    { label: "Link", icon: Link2, run: link },
    { label: "Bullet list", icon: List, run: () => linePrefix("- ", "List item") },
    { label: "Numbered list", icon: ListOrdered, run: () => linePrefix("1. ", "First step") },
    { label: "Quote", icon: Quote, run: () => linePrefix("> ", "A line worth repeating") },
  ];

  return (
    <form action={saveBlogPostAction} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <input type="hidden" name="id" value={post?.id ?? ""} />
      <input type="hidden" name="body" value={body} />
      <input type="hidden" name="cover" value={cover} />

      <div className="min-w-0 space-y-5">
        <section className="rounded-2xl border border-border/80 bg-white p-5 sm:p-6">
          <label className="block text-sm font-semibold text-gray-700" htmlFor="title">Title</label>
          <input
            id="title"
            name="title"
            required
            maxLength={TITLE_MAX}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (!slugTouched) setSlug(slugify(e.target.value));
            }}
            className={cn(inputClass, "mt-2 text-lg font-bold")}
            placeholder="How to rent a car in Accra"
          />
          <div className="mt-3 flex items-center gap-2 text-sm text-gray-500">
            <span className="shrink-0">hayamegh.com/blog/</span>
            <input
              name="slug"
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              onBlur={() => setSlug(slugify(slug || title))}
              className={cn(inputClass, "py-1.5")}
              aria-label="Web address"
            />
          </div>
          <label className="mt-5 block text-sm font-semibold text-gray-700" htmlFor="excerpt">
            Summary <span className="font-normal text-gray-400">(card text and Google description, {excerpt.length}/{EXCERPT_MAX})</span>
          </label>
          <textarea
            id="excerpt"
            name="excerpt"
            rows={2}
            maxLength={EXCERPT_MAX}
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            className={cn(inputClass, "mt-2")}
          />
        </section>

        <section className="overflow-hidden rounded-2xl border border-border/80 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
            <div className="flex flex-wrap items-center gap-0.5">
              {toolbar.map(({ label, icon: Icon, run }) => (
                <button
                  key={label}
                  type="button"
                  title={label}
                  aria-label={label}
                  disabled={tab !== "write"}
                  onClick={run}
                  className="rounded-lg p-2 text-gray-600 transition hover:bg-gray-100 hover:text-[#0A2B54] disabled:opacity-40"
                >
                  <Icon className="h-4 w-4" />
                </button>
              ))}
              <button
                type="button"
                disabled={tab !== "write" || busy !== null}
                onClick={() => bodyInput.current?.click()}
                className="ml-1 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-semibold text-brand transition hover:bg-brand/10 disabled:opacity-50"
              >
                {busy === "body" ? <Spinner size={14} /> : <ImagePlus className="h-4 w-4" />} Add pictures
              </button>
              <input ref={bodyInput} type="file" accept="image/*" multiple hidden onChange={onBodyFiles} />
            </div>
            <div className="flex rounded-lg bg-gray-100 p-0.5 text-sm font-semibold">
              {(["write", "preview"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={cn("rounded-md px-3 py-1.5 capitalize", tab === t ? "bg-white text-[#0A2B54] shadow-sm" : "text-gray-500")}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          {tab === "write" ? (
            <textarea
              ref={bodyRef}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={28}
              className="block w-full resize-y border-0 p-5 font-mono text-[0.92rem] leading-7 text-gray-800 focus:outline-none focus:ring-0"
              placeholder={"Write the post here.\n\n## A heading\n\nA paragraph with **bold** words and a [link](/download).\n\n- A list item"}
            />
          ) : (
            <div className="max-h-[48rem] overflow-y-auto p-6 sm:p-8">
              {body.trim() ? <BlogMarkdown body={body} /> : <p className="text-gray-400">Nothing to preview yet.</p>}
            </div>
          )}
          <p className="border-t border-border/70 px-5 py-2.5 text-xs text-gray-500">
            {readingMinutes(body)} min read · ## heading, **bold**, *italic*, [text](link), - list, 1. list, &gt; quote, ![caption](picture)
          </p>
        </section>
        {uploadError ? <p className="text-sm font-semibold text-red-700">{uploadError}</p> : null}
      </div>

      <aside className="space-y-5">
        <section className="rounded-2xl border border-border/80 bg-white p-5">
          <p className="text-sm font-semibold text-gray-700">
            Status:{" "}
            <span className={live ? "text-emerald-700" : "text-amber-700"}>{live ? "Published" : "Draft"}</span>
          </p>
          <div className="mt-4 grid gap-2">
            <PendingSubmitButton name="intent" value="publish" className={primaryButtonClass} pendingLabel="Saving…">
              {live ? "Update published post" : "Publish"}
            </PendingSubmitButton>
            <PendingSubmitButton name="intent" value="save" className={secondaryButtonClass} pendingLabel="Saving…">
              {live ? "Save without unpublishing" : "Save draft"}
            </PendingSubmitButton>
            {live ? (
              <PendingSubmitButton name="intent" value="unpublish" className={secondaryButtonClass} pendingLabel="Saving…">
                Unpublish (back to draft)
              </PendingSubmitButton>
            ) : null}
          </div>
          <label className="mt-5 block text-sm font-semibold text-gray-700" htmlFor="publishedAt">Post date</label>
          <input
            id="publishedAt"
            name="publishedAt"
            type="date"
            defaultValue={post?.publishedAt ?? new Date().toISOString().slice(0, 10)}
            className={cn(inputClass, "mt-2")}
          />
          <p className="mt-1.5 text-xs text-gray-500">A published post with a future date goes live on that day.</p>
          <label className="mt-4 flex items-center gap-2 text-sm font-semibold text-gray-700">
            <input type="checkbox" name="featured" defaultChecked={post?.featured ?? false} className="h-4 w-4 rounded border-border" />
            Feature at the top of the blog
          </label>
        </section>

        <section className="rounded-2xl border border-border/80 bg-white p-5">
          <p className="text-sm font-semibold text-gray-700">Cover picture</p>
          <div className="relative mt-3 aspect-[16/9] overflow-hidden rounded-xl bg-gray-100">
            {cover ? (
               
              <img src={cover} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-gray-400">No cover yet</div>
            )}
            {busy === "cover" ? (
              <div className="absolute inset-0 flex items-center justify-center bg-white/70"><Spinner size={22} /></div>
            ) : null}
            {cover ? (
              <button
                type="button"
                aria-label="Remove cover"
                onClick={() => setCover("")}
                className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => coverInput.current?.click()}
            className={cn(secondaryButtonClass, "mt-3 w-full")}
          >
            <Upload className="h-4 w-4" /> {cover ? "Change cover" : "Upload cover"}
          </button>
          <input ref={coverInput} type="file" accept="image/*" hidden onChange={onCoverFile} />
          <p className="mt-1.5 text-xs text-gray-500">Landscape, 16:9 works best (1600 × 900).</p>
          <label className="mt-4 block text-sm font-semibold text-gray-700" htmlFor="coverAlt">Describe the picture</label>
          <input id="coverAlt" name="coverAlt" defaultValue={post?.coverAlt ?? ""} className={cn(inputClass, "mt-2")} />
        </section>

        <section className="rounded-2xl border border-border/80 bg-white p-5">
          <label className="block text-sm font-semibold text-gray-700" htmlFor="category">Category</label>
          <select id="category" name="category" defaultValue={post?.category ?? "News"} className={cn(inputClass, "mt-2")}>
            {BLOG_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <label className="mt-4 block text-sm font-semibold text-gray-700" htmlFor="tags">Tags <span className="font-normal text-gray-400">(comma separated)</span></label>
          <input id="tags" name="tags" defaultValue={post?.tags.join(", ") ?? ""} className={cn(inputClass, "mt-2")} placeholder="accra, car rental" />
          <label className="mt-4 block text-sm font-semibold text-gray-700" htmlFor="author">Author</label>
          <input
            id="author"
            name="author"
            list="blog-authors"
            value={author}
            onChange={(e) => {
              setAuthor(e.target.value);
              const known = AUTHORS.find((a) => a.name === e.target.value);
              if (known) setAuthorRole(known.role);
            }}
            className={cn(inputClass, "mt-2")}
          />
          <datalist id="blog-authors">
            {AUTHORS.map((a) => (
              <option key={a.name} value={a.name} />
            ))}
          </datalist>
          <label className="mt-4 block text-sm font-semibold text-gray-700" htmlFor="authorRole">Author&apos;s role</label>
          <input id="authorRole" name="authorRole" value={authorRole} onChange={(e) => setAuthorRole(e.target.value)} className={cn(inputClass, "mt-2")} />
        </section>

        <details className="rounded-2xl border border-border/80 bg-white p-5">
          <summary className="cursor-pointer text-sm font-semibold text-gray-700">Search engine settings (optional)</summary>
          <label className="mt-4 block text-sm font-semibold text-gray-700" htmlFor="seoTitle">Google title</label>
          <input id="seoTitle" name="seoTitle" maxLength={90} defaultValue={post?.seoTitle ?? ""} className={cn(inputClass, "mt-2")} placeholder={title} />
          <label className="mt-4 block text-sm font-semibold text-gray-700" htmlFor="seoDescription">Google description</label>
          <textarea id="seoDescription" name="seoDescription" rows={3} maxLength={200} defaultValue={post?.seoDescription ?? ""} className={cn(inputClass, "mt-2")} placeholder={excerpt} />
        </details>
      </aside>
    </form>
  );
}
