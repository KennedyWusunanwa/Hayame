import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FeaturedCarsGrid } from "@/components/marketing/featured-cars-grid";
import type { Database } from "@/lib/database.types";
import { deriveHostBadgeType } from "@/lib/host-badges";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { Reveal } from "@/components/ui/reveal";

type FeaturedRow = Database["public"]["Views"]["car_search_view"]["Row"];

type FeaturedCar = {
  id: string;
  title: string;
  city: string;
  region: string;
  daily_price: number;
  rating?: number;
  reviews: number;
  car_type: string;
  description: string;
  image_url: string;
  host_name: string;
  host_avatar: string;
  host_type?: string;
  isFavorite: boolean;
};

const FEATURED_SELECT = [
  "id",
  "title",
  "city",
  "region",
  "daily_price",
  "avg_rating",
  "reviews_count",
  "car_type",
  "description",
  "image_url",
  "host_name",
  "host_avatar",
  "host_type",
  "host_level",
  "id_verified",
  "phone_verified",
  "email_verified",
].join(",");
/** The home page shows the newest cars up to this many; the rest are on Explore. */
const HOME_CAR_LIMIT = 12;

// No cache of our own here: the page itself is cached for five minutes and is
// refreshed the moment a listing is approved (see refreshPublicListings). A
// second cache in memory used to keep a newly approved car off the home page
// for several more minutes.
async function loadFeaturedCars() {

  // Starts empty and only ever holds real listings. It previously started as
  // eight mock cars and was replaced only when the query returned rows — so an
  // empty database (data = [], error = null) left the mocks in place and the
  // homepage advertised cars that do not exist. Renters clicked them.
  let featured: FeaturedCar[] = [];
  try {
    const supabase = createSupabasePublicClient();
    const { data, error } = await (supabase as any)
      .from("car_search_view")
      .select(FEATURED_SELECT)
      .eq("approval_status", "approved")
      .order("created_at", { ascending: false })
      .limit(HOME_CAR_LIMIT);
    if (error) throw error;
    if (data && data.length > 0) {
      featured = (data as FeaturedRow[])
        .filter((car) => car.id)
        .map((car) => ({
          id: car.id ?? "",
          title: car.title ?? "Car listing",
          city: car.city ?? "",
          region: car.region ?? "",
          daily_price: Number(car.daily_price ?? 0),
          rating:
            typeof car.avg_rating === "number"
              ? Number(car.avg_rating)
              : undefined,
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
          isFavorite: false,
        }));
    }
  } catch {
    // Showing nothing is the honest failure mode. Inventing listings to fill
    // the grid is not — a renter cannot tell a placeholder from a real car.
    featured = [];
  }

  return featured;
}

export async function FeaturedCars() {
  const featured = await loadFeaturedCars();

  // No listings yet: render nothing at all rather than a "Featured cars across
  // Ghana" heading above an empty grid. The homepage still has its hero, search,
  // live counts, and trust sections, so it reads as a new marketplace rather
  // than a broken page.
  if (featured.length === 0) return null;

  return (
    <section className="bg-white">
      <Reveal className="mx-auto max-w-6xl px-6 py-16 sm:py-20 lg:py-24">
        <div className="flex items-end justify-between gap-6">
          <h2 className="display text-[clamp(2.25rem,5.2vw,3.5rem)] text-[#0A2B54]">
            <span className="block">Pick a car.</span>
            <span className="block text-brand">Hit the road.</span>
          </h2>
          <Link
            href="/explore"
            className="mb-1 hidden shrink-0 items-center gap-1.5 text-[15px] font-semibold text-[#0B67B0] hover:text-[#0A2B54] md:inline-flex"
          >
            See all cars
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="mt-8">
          <FeaturedCarsGrid
            cars={featured.map((car) => ({
              id: car.id,
              title: car.title,
              city: car.city,
              region: car.region,
              daily_price: car.daily_price,
              rating: car.rating,
              reviews: car.reviews,
              car_type: car.car_type,
              description: car.description,
              image_url: car.image_url,
              host_name: car.host_name,
              host_avatar: car.host_avatar,
              host_type: car.host_type,
            }))}
          />
        </div>
        <div className="mt-12 md:hidden">
          <Link
            href="/explore"
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#0A2B54] px-7 text-[15px] font-semibold !text-white"
          >
            See all cars
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </Reveal>
    </section>
  );
}
