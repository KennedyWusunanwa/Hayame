import type { MetadataRoute } from "next";
import { getLiveBlogPosts } from "@/lib/blog";
import { createSupabasePublicClient } from "@/lib/supabase/public";

const SITE = "https://www.hayamegh.com";

// Rebuilt at most once an hour, so new posts and cars reach search engines quickly.
export const revalidate = 3600;

const PAGES: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/explore", priority: 0.9, changeFrequency: "daily" },
  { path: "/download", priority: 0.9, changeFrequency: "monthly" },
  { path: "/become-host", priority: 0.8, changeFrequency: "monthly" },
  { path: "/blog", priority: 0.8, changeFrequency: "daily" },
  { path: "/rent-a-car-accra", priority: 0.8, changeFrequency: "weekly" },
  { path: "/airport-car-rental-accra", priority: 0.7, changeFrequency: "weekly" },
  { path: "/suv-rental-ghana", priority: 0.7, changeFrequency: "weekly" },
  { path: "/cheap-car-rental-ghana", priority: 0.7, changeFrequency: "weekly" },
  { path: "/list-your-car-ghana", priority: 0.7, changeFrequency: "monthly" },
  { path: "/peer-to-peer-car-rental-ghana", priority: 0.7, changeFrequency: "monthly" },
  { path: "/security", priority: 0.5, changeFrequency: "monthly" },
  { path: "/contact", priority: 0.5, changeFrequency: "yearly" },
  { path: "/protection", priority: 0.4, changeFrequency: "yearly" },
  { path: "/cancellation", priority: 0.4, changeFrequency: "yearly" },
  { path: "/terms", priority: 0.3, changeFrequency: "yearly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
];

async function carEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    const supabase = createSupabasePublicClient();
    const { data } = await supabase
      .from("cars")
      .select("id,updated_at,created_at")
      .eq("approval_status", "approved")
      .limit(1000);
    return (data ?? []).map((car: any) => ({
      url: `${SITE}/cars/${car.id}`,
      lastModified: car.updated_at ?? car.created_at ?? undefined,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    }));
  } catch {
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, cars] = await Promise.all([getLiveBlogPosts(), carEntries()]);
  return [
    ...PAGES.map((page) => ({
      url: `${SITE}${page.path === "/" ? "" : page.path}`,
      changeFrequency: page.changeFrequency,
      priority: page.priority,
    })),
    ...posts.map((post) => ({
      url: `${SITE}/blog/${post.slug}`,
      lastModified: post.updatedAt,
      changeFrequency: "monthly" as const,
      priority: post.featured ? 0.8 : 0.6,
    })),
    ...cars,
  ];
}
