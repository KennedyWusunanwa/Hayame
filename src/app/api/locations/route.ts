import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ghanaDistrictsByRegion } from "@/lib/ghana-locations";

type LocationsPayload = { data: Record<string, string[]>; message?: string };

const CACHE_HEADERS = {
  "Cache-Control": "public, max-age=600, stale-while-revalidate=3600",
};
const SERVER_CACHE_TTL_MS = 10 * 60 * 1000;

let cachedPayload: { expiresAt: number; payload: LocationsPayload } | null =
  null;

/**
 * Towns and neighbourhoods people look for that are not a district capital.
 * Keyed by the region names in gh_regions.
 */
const WELL_KNOWN_PLACES: Record<string, string[]> = {
  "Greater Accra Region": [
    "Achimota", "Airport Residential", "Cantonments", "Dawhenya", "Dome", "East Legon", "Haatso", "Kaneshie",
    "Kwabenya", "Labadi", "Labone", "Lapaz", "Lashibi", "Legon", "Oyarifa", "Oyibi", "Pokuase", "Sakumono",
    "Spintex", "Taifa",
  ],
  "Ashanti Region": ["Abuakwa", "Asafo", "Bantama", "Santasi", "Tanoso"],
  "Central Region": ["Anomabo", "Budumburam", "Mankessim", "Moree"],
  "Eastern Region": ["Akim Tafo", "Akosombo", "Kpong", "Mamfe"],
  "Western Region": ["Elubo", "Prestea", "Sekondi", "Takoradi"],
  "Volta Region": ["Aflao", "Peki"],
  "Bono Region": ["Fiapre"],
  "Northern Region": ["Kpalsi"],
};

function fallbackLocations(): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(ghanaDistrictsByRegion).map(([region, cities]) => [
      region,
      [...cities],
    ]),
  );
}

export async function GET(req: Request) {
  const strict = new URL(req.url).searchParams.get("strict") === "true";
  if (!strict && cachedPayload && cachedPayload.expiresAt > Date.now()) {
    return NextResponse.json(cachedPayload.payload, { headers: CACHE_HEADERS });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const [regionsResult, districtsResult, carsResult] = await Promise.all([
      supabase.from("gh_regions").select("id,name").order("name"),
      supabase.from("gh_districts").select("name,capital,region_id").order("name"),
      // Places live listings already use stay in the list, so a search by city still finds them.
      supabase.from("cars").select("city,region").eq("approval_status", "approved").limit(2000),
    ]);

    const { data: regionsData, error: regionError } = regionsResult;
    if (regionError) throw regionError;
    if (!regionsData || regionsData.length === 0) {
      throw new Error("No regions found");
    }

    const { data: districtsData, error: districtError } = districtsResult;
    if (districtError) throw districtError;

    const regionMap = new Map<number, string>();
    regionsData.forEach((r: any) => regionMap.set(r.id, r.name));

    // People think in towns, not administrative districts ("Nsawam", not "Nsawam
    // Adoagyire Municipal"). Each district's capital is a town, so the list is
    // every district capital, plus well-known towns and neighbourhoods, plus any
    // place a live listing already uses.
    const places = new Map<string, Map<string, string>>();
    const add = (region: string, raw: unknown) => {
      // "Suhum, Ghana" in the source data is just "Suhum".
      const name = String(raw ?? "").replace(/,\s*Ghana$/i, "").replace(/\s+/g, " ").trim();
      if (!region || !name) return;
      if (!places.has(region)) places.set(region, new Map());
      const bucket = places.get(region)!;
      if (!bucket.has(name.toLowerCase())) bucket.set(name.toLowerCase(), name);
    };
    regionsData.forEach((r: any) => places.set(r.name, new Map()));
    (districtsData ?? []).forEach((d: any) => add(regionMap.get(d.region_id) ?? "", d.capital || d.name));
    Object.entries(WELL_KNOWN_PLACES).forEach(([region, names]) => {
      if (places.has(region)) names.forEach((name) => add(region, name));
    });
    (carsResult.data ?? []).forEach((car: any) => {
      if (places.has(String(car.region ?? ""))) add(car.region, car.city);
    });

    const grouped: Record<string, string[]> = {};
    places.forEach((bucket, region) => {
      grouped[region] = [...bucket.values()].sort((a, b) => a.localeCompare(b));
    });

    const payload = { data: grouped };
    if (!strict) {
      cachedPayload = {
        expiresAt: Date.now() + SERVER_CACHE_TTL_MS,
        payload,
      };
    }

    return NextResponse.json(payload, { headers: CACHE_HEADERS });
  } catch {
    if (strict) {
      return NextResponse.json(
        { message: "Failed to load locations" },
        { status: 500 },
      );
    }
    // Fallback to static list so UI still works
    const payload = {
      data: fallbackLocations(),
      message: "Using fallback locations",
    };
    return NextResponse.json(payload, { headers: CACHE_HEADERS });
  }
}
