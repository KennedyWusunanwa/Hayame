import Link from "next/link";
import type { ReactNode } from "react";
import { parseMarkdown, type Block, type Inline } from "@/lib/blog-core";
import { cn } from "@/lib/utils";

function renderInline(nodes: Inline[], keyPrefix = ""): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}${index}`;
    switch (node.type) {
      case "text":
        return node.text;
      case "strong":
        return (
          <strong key={key} className="font-semibold text-[#0A2B54]">
            {renderInline(node.children, `${key}-`)}
          </strong>
        );
      case "em":
        return <em key={key}>{renderInline(node.children, `${key}-`)}</em>;
      case "link": {
        const children = renderInline(node.children, `${key}-`);
        const className =
          "font-medium text-brand underline decoration-brand/30 underline-offset-4 transition hover:decoration-brand";
        if (node.href.startsWith("/") || node.href.startsWith("#")) {
          return (
            <Link key={key} href={node.href} className={className}>
              {children}
            </Link>
          );
        }
        return (
          <a key={key} href={node.href} className={className} target="_blank" rel="noopener noreferrer">
            {children}
          </a>
        );
      }
    }
  });
}

function renderBlock(block: Block, index: number) {
  switch (block.type) {
    case "heading":
      return block.level === 2 ? (
        <h2 key={index} id={block.id} className="mt-12 scroll-mt-28 text-2xl font-black tracking-tight text-[#0A2B54] sm:text-[1.7rem]">
          {renderInline(block.children)}
        </h2>
      ) : (
        <h3 key={index} id={block.id} className="mt-8 scroll-mt-28 text-xl font-bold tracking-tight text-[#0A2B54]">
          {renderInline(block.children)}
        </h3>
      );
    case "paragraph":
      return (
        <p key={index} className="mt-5 text-[1.075rem] leading-[1.8] text-gray-700">
          {renderInline(block.children)}
        </p>
      );
    case "image":
      return (
        <figure key={index} className="my-9">
          {/* Post pictures come from storage at any size, so a plain lazy image. */}
          <img
            src={block.src}
            alt={block.alt}
            loading="lazy"
            decoding="async"
            className="mx-auto max-h-[42rem] w-auto max-w-full rounded-2xl border border-border/70 bg-gray-50 object-contain"
          />
          {block.alt ? (
            <figcaption className="mt-3 text-center text-sm text-gray-500">{block.alt}</figcaption>
          ) : null}
        </figure>
      );
    case "quote":
      return (
        <blockquote key={index} className="my-8 border-l-4 border-brand pl-5 text-xl font-semibold leading-relaxed text-[#0A2B54]">
          {renderInline(block.children)}
        </blockquote>
      );
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag
          key={index}
          className={cn(
            "mt-5 space-y-2.5 pl-6 text-[1.075rem] leading-[1.75] text-gray-700 marker:text-brand",
            block.ordered ? "list-decimal marker:font-bold" : "list-disc",
          )}
        >
          {block.items.map((item, itemIndex) => (
            <li key={itemIndex} className="pl-1.5">
              {renderInline(item, `${index}-${itemIndex}-`)}
            </li>
          ))}
        </Tag>
      );
    }
  }
}

export function BlogMarkdown({ body, className }: { body: string; className?: string }) {
  const blocks = parseMarkdown(body);
  return <div className={cn("[&>*:first-child]:mt-0", className)}>{blocks.map(renderBlock)}</div>;
}
