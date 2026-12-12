import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CarCard } from "@/components/car-card";
import type { Database } from "@/lib/database.types";
import { deriveHostBadgeType } from "@/lib/host-badges";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import type { Car } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";

const SITE = "https://www.hayamegh.com";

type Faq = { question: string; answer: string };
type Section = { heading: string; paragraphs: string[] };
type LinkItem = { href: string; label: string };

/** Which live cars a landing page shows. Omit to show none. */
export type LandingCars = {
  carType?: string;
  region?: string;
  sort?: "newest" | "price_low";
  limit?: number;
  /** Explore link under the grid, with the same filter. */
  exploreHref: string;
};

type Facts = {
  count: number;
  from: number | null;
  to: number | null;
  areas: string[];
  models: string[];
};

type Props = {
  path: string;
  kicker: string;
  title: string;
  /**
   * Paragraphs under the title. {count}, {from}, {to}, {areas} and {models} are
   * filled in from the live cars; a sentence whose number is missing is dropped.
   */
  intro: string[];
  cars?: LandingCars;
  carsHeading?: string;
  sections: Section[];
  faqs: Faq[];
  related: LinkItem[];
  cta: { href: string; label: string };
};

type Row = Database["public"]["Views"]["car_search_view"]["Row"];

const SELECT = [
  "id",
  "title",
  "city",
  "region",
  "daily_price",
  "avg_rating",
  "reviews_count",
  "car_type",
  "brand",
  "model",
  "description",
  "image_url",
  "host_name",
  "host_avatar",
  "host_type",
  "host_level",
  "id_verified",
  "phone_verified",
  "email_verified",
  "created_at",
].join(",");

async function loadCars(filter?: LandingCars) {
  if (!filter) return { cars: [] as Car[], all: [] as Row[] };
  try {
    const supabase = createSupabasePublicClient();
    let query = (supabase as any).from("car_search_view").select(SELECT).eq("approval_status", "approved");
    if (filter.carType) query = query.eq("car_type", filter.carType);
    if (filter.region) query = query.eq("region", filter.region);
    query =
      filter.sort === "price_low"
        ? query.order("daily_price", { ascending: true })
        : query.order("created_at", { ascending: false });
    const { data, error } = await query.limit(200);
    if (error) throw error;
    const all = ((data ?? []) as Row[]).filter((row) => row.id);
    const cars: Car[] = all.slice(0, filter.limit ?? 8).map((car) => ({
      id: car.id ?? "",
      title: car.title ?? "Car listing",
      city: car.city ?? "",
      region: car.region ?? "",
      daily_price: Number(car.daily_price ?? 0),
      rating: typeof car.avg_rating === "number" ? Number(car.avg_rating) : undefined,
      reviews: Number(car.reviews_count ?? 0),
      car_type: car.car_type ?? "",
      description: car.description ?? "",
      image_url: car.image_url ?? "",
      host_name: car.host_name ?? "Host",
      host_avatar: car.host_avatar ?? "",
      host_type: deriveHostBadgeType({
        hostType: car.host_type,
        hostLevel: car.host_level,
        idVerified: car.id_verified,
        phoneVerified: car.phone_verified,
        emailVerified: car.email_verified,
      }),
    }));
    return { cars, all };
  } catch {
    // Show no cars rather than invented ones; the page text still stands.
    return { cars: [] as Car[], all: [] as Row[] };
  }
}

function factsFrom(rows: Row[]): Facts {
  const prices = rows.map((r) => Number(r.daily_price ?? 0)).filter((p) => p > 0);
  const ranked = (items: (string | null | undefined)[]) => {
    const tally = new Map<string, number>();
    for (const item of items) {
      const key = item?.trim();
      if (key) tally.set(key, (tally.get(key) ?? 0) + 1);
    }
    return [...tally.entries()].sort((a, b) => b[1] - a[1]).map(([key]) => key);
  };
  return {
    count: rows.length,
    from: prices.length ? Math.min(...prices) : null,
    to: prices.length ? Math.max(...prices) : null,
    areas: ranked(rows.map((r) => r.city)).filter((a) => a !== "Accra").slice(0, 6),
    models: ranked(rows.map((r) => [r.brand, r.model].filter(Boolean).join(" ") || null)).slice(0, 6),
  };
}

function joinList(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function fill(text: string, facts: Facts) {
  const values: Record<string, string | null> = {
    count: facts.count ? String(facts.count) : null,
    from: facts.from ? formatCurrency(facts.from) : null,
    to: facts.to ? formatCurrency(facts.to) : null,
    areas: facts.areas.length ? joinList(facts.areas) : null,
    models: facts.models.length ? joinList(facts.models) : null,
  };
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => [...sentence.matchAll(/\{(\w+)\}/g)].every((m) => values[m[1]]))
    .map((sentence) => sentence.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? ""))
    .join(" ");
}

/**
 * A search landing page (rent a car in Accra, SUV rental, …): real words that
 * answer the search, the live cars that match it, and FAQs with FAQPage data.
 * Everything shown comes from the listings or from how Hayame works today.
 */
export async function SeoLandingTemplate({
  path,
  kicker,
  title,
  intro,
  cars: carFilter,
  carsHeading,
  sections,
  faqs,
  related,
  cta,
}: Props) {
  const { cars, all } = await loadCars(carFilter);
  const facts = factsFrom(all);
  const t = (text: string) => fill(text, facts);

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "FAQPage",
        "@id": `${SITE}${path}#faq`,
        mainEntity: faqs.map((faq) => ({
          "@type": "Question",
          name: t(faq.question),
          acceptedAnswer: { "@type": "Answer", text: t(faq.answer) },
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Hayame", item: SITE },
          { "@type": "ListItem", position: 2, name: title, item: `${SITE}${path}` },
        ],
      },
    ],
  };

  return (
    <div className="bg-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />

      <section className="mx-auto max-w-6xl px-6 pb-12 pt-12 sm:pt-16">
        <p className="text-[13px] font-bold uppercase tracking-[0.16em] text-brand">{kicker}</p>
        <h1 className="display mt-3 max-w-3xl text-[clamp(2.25rem,5.2vw,3.5rem)] text-[#0A2B54]">{title}</h1>
        <div className="mt-5 max-w-3xl space-y-4 text-[17px] leading-relaxed text-[#0A2B54]/80">
          {intro.map((paragraph) => {
            const text = t(paragraph);
            return text ? <p key={paragraph}>{text}</p> : null;
          })}
        </div>
        <Link
          href={cta.href}
          className="mt-7 inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#0A2B54] px-7 text-[15px] font-semibold !text-white"
        >
          {cta.label}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      {cars.length > 0 && carFilter ? (
        <section className="bg-[#F2F6FA]">
          <div className="mx-auto max-w-6xl px-6 py-12">
            <div className="flex items-end justify-between gap-6">
              <h2 className="text-2xl font-semibold text-[#0A2B54]">{carsHeading ?? "Cars on Hayame now"}</h2>
              <Link
                href={carFilter.exploreHref}
                className="hidden shrink-0 items-center gap-1.5 text-[15px] font-semibold text-[#0B67B0] hover:text-[#0A2B54] md:inline-flex"
              >
                {facts.count > cars.length ? `See all ${facts.count} cars` : "See all cars"}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {cars.map((car) => (
                <CarCard key={car.id} car={car} />
              ))}
            </div>
            <Link
              href={carFilter.exploreHref}
              className="mt-8 inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#0B67B0] hover:text-[#0A2B54] md:hidden"
            >
              See all cars
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      ) : null}

      <section className="mx-auto max-w-3xl space-y-12 px-6 py-14">
        {sections.map((section) => (
          <div key={section.heading}>
            <h2 className="text-2xl font-semibold text-[#0A2B54]">{section.heading}</h2>
            <div className="mt-3 space-y-3 text-[16px] leading-relaxed text-[#0A2B54]/80">
              {section.paragraphs.map((paragraph) => {
                const text = t(paragraph);
                return text ? <p key={paragraph}>{text}</p> : null;
              })}
            </div>
          </div>
        ))}

        <div>
          <h2 className="text-2xl font-semibold text-[#0A2B54]">Questions people ask</h2>
          <div className="mt-4 divide-y divide-[#0A2B54]/10 border-y border-[#0A2B54]/10">
            {faqs.map((faq) => (
              <div key={faq.question} className="py-5">
                <h3 className="text-[16px] font-semibold text-[#0A2B54]">{t(faq.question)}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-[#0A2B54]/75">{t(faq.answer)}</p>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h2 className="text-lg font-semibold text-[#0A2B54]">Keep reading</h2>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
            {related.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="font-medium text-[#0B67B0] hover:text-[#0A2B54]">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
