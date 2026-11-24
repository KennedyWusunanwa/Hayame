// Stores the seasonal theme switches (see seasonal-themes-core.ts) as one small
// JSON file in a private Supabase Storage bucket, read and written with the
// service role. A file instead of a table so the feature needs no SQL to be run
// before it works: the bucket is created on the first save.
import "server-only";
import {
  normalizeSeasonalSettings,
  type SeasonalThemeSettings,
} from "@/lib/seasonal-themes-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const BUCKET = "app-config";
const OBJECT = "seasonal-themes.json";
const CACHE_TTL_MS = 30_000;

let cache: { at: number; value: SeasonalThemeSettings } | null = null;

export function invalidateSeasonalThemeCache() {
  cache = null;
}

/**
 * Every theme with its current switch. Fails closed: if storage cannot be
 * reached and nothing is cached, every theme reads as off.
 */
export async function getSeasonalThemeSettings(options?: {
  fresh?: boolean;
}): Promise<SeasonalThemeSettings> {
  const now = Date.now();
  if (!options?.fresh && cache && now - cache.at < CACHE_TTL_MS)
    return cache.value;

  try {
    // Read through the storage REST endpoint with a unique query string, so
    // no cache between here and storage hands back a copy from before the
    // last save (the client's download() sometimes did, for a minute or so).
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("storage not configured");
    const res = await fetch(
      `${url}/storage/v1/object/authenticated/${BUCKET}/${OBJECT}?v=${now}`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          "Cache-Control": "no-cache",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(4_000),
      },
    );
    if (!res.ok) {
      // No bucket or file yet means nothing has ever been switched on.
      if ((res.status === 400 || res.status === 404) && !cache) {
        const value = normalizeSeasonalSettings(null);
        cache = { at: now, value };
        return value;
      }
      if (cache) return cache.value;
      return normalizeSeasonalSettings(null);
    }
    const value = normalizeSeasonalSettings(await res.json());
    cache = { at: now, value };
    return value;
  } catch {
    if (cache) return cache.value;
    return normalizeSeasonalSettings(null);
  }
}

export async function saveSeasonalThemeSettings(
  settings: SeasonalThemeSettings,
) {
  const admin = createSupabaseAdminClient() as any;
  const { error: bucketError } = await admin.storage.createBucket(BUCKET, {
    public: false,
  });
  if (
    bucketError &&
    !/already exists|duplicate/i.test(bucketError.message ?? "")
  ) {
    throw new Error(`Could not prepare theme storage: ${bucketError.message}`);
  }
  const body = JSON.stringify({ version: 1, themes: settings }, null, 2);
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(OBJECT, new Blob([body], { type: "application/json" }), {
      upsert: true,
      contentType: "application/json",
      cacheControl: "0",
    });
  if (error) throw new Error(`Could not save the theme: ${error.message}`);
  cache = { at: Date.now(), value: settings };
}
