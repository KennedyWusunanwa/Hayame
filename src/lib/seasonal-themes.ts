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
    const admin = createSupabaseAdminClient() as any;
    const { data, error } = await admin.storage.from(BUCKET).download(OBJECT);
    if (error || !data) {
      // No bucket or file yet means nothing has ever been switched on.
      const missing = /not found|does not exist|404|400/i.test(
        `${error?.message ?? ""} ${error?.statusCode ?? error?.status ?? ""}`,
      );
      if (!missing && cache) return cache.value;
      const value = normalizeSeasonalSettings(null);
      cache = { at: now, value };
      return value;
    }
    const value = normalizeSeasonalSettings(JSON.parse(await data.text()));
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
