/**
 * One rule for the order of a listing's photos, used everywhere.
 *
 * The cover is the photo with the earliest `created_at`; the others follow in the
 * order they were added. `car_search_view` already builds its `image_url` that way
 * (db/platform_audit_activation.sql, `photo_choice`), so the lists that read the
 * view and the pages that read `car_photos` show the same picture as long as every
 * read sorts by `created_at`.
 *
 * Before this file, most reads asked for `car_photos(url)` with no order and took
 * the first row, which is whatever order the database happened to return. A listing
 * could show one picture on the home page and another in the apps.
 *
 * Choosing a cover moves that photo's `created_at` to just before the current
 * first photo. Nothing else is stored, so the view, the website and both apps
 * follow without a database change or an app update.
 */

/**
 * Passes to `.order("created_at", COVER_FIRST)` on a query that embeds `car_photos`.
 * Where the photos sit two levels down, name the path instead:
 * `{ referencedTable: "cars.car_photos", ascending: true }`.
 */
export const COVER_FIRST = {
  referencedTable: "car_photos",
  ascending: true,
} as const;

type Datable = { created_at?: string | null; id?: string | null };

/** Cover first, then in the order added. Rows with no date go last, as in the view. */
export function sortCoverFirst<T extends Datable>(
  photos: T[] | null | undefined,
): T[] {
  return [...(photos ?? [])].sort((a, b) => {
    const left = a.created_at ? Date.parse(a.created_at) : Number.POSITIVE_INFINITY;
    const right = b.created_at ? Date.parse(b.created_at) : Number.POSITIVE_INFINITY;
    if (left !== right) return left < right ? -1 : 1;
    return String(a.id ?? "").localeCompare(String(b.id ?? ""));
  });
}

export type CarPhoto = { id: string; url: string };

/** A listing's photos, cover first. */
export async function loadCarPhotos(db: any, carId: string): Promise<CarPhoto[]> {
  const { data, error } = await db
    .from("car_photos")
    .select("id,url,created_at")
    .eq("car_id", carId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return sortCoverFirst(
    (data ?? []) as Array<CarPhoto & { created_at: string | null }>,
  )
    .filter((photo) => Boolean(photo.id && photo.url))
    .map((photo) => ({ id: photo.id, url: photo.url }));
}

export type MakeCoverResult =
  | { ok: true; changed: boolean; photos: CarPhoto[] }
  | { ok: false; status: number; message: string };

/**
 * Makes one of a listing's photos its cover, by dating it one second before the
 * current first photo. The other photos keep their order. `db` must be able to
 * update `car_photos` (the service-role client).
 */
export async function makeCoverPhoto(
  db: any,
  carId: string,
  photoId: string,
): Promise<MakeCoverResult> {
  const { data, error } = await db
    .from("car_photos")
    .select("id,url,created_at")
    .eq("car_id", carId)
    .order("created_at", { ascending: true });
  if (error) throw error;

  const photos = sortCoverFirst(
    (data ?? []) as Array<CarPhoto & { created_at: string | null }>,
  );
  const target = photos.find((photo) => photo.id === photoId);
  if (!target) {
    return { ok: false, status: 404, message: "Photo not found" };
  }

  const strip = (rows: typeof photos) =>
    rows.map((photo) => ({ id: photo.id, url: photo.url }));

  const first = photos[0];
  const second = photos[1];
  // Already the cover, and strictly ahead of the next photo: nothing to do.
  const alreadyCover =
    first.id === photoId &&
    Boolean(first.created_at) &&
    (!second || !second.created_at || second.created_at !== first.created_at);
  if (alreadyCover) {
    return { ok: true, changed: false, photos: strip(photos) };
  }

  const earliest = photos
    .map((photo) => (photo.created_at ? Date.parse(photo.created_at) : NaN))
    .filter((time) => Number.isFinite(time))
    .reduce((min, time) => Math.min(min, time), Date.now());
  const coverDate = new Date(earliest - 1000).toISOString();

  const { error: updateError } = await db
    .from("car_photos")
    .update({ created_at: coverDate })
    .eq("id", photoId)
    .eq("car_id", carId);
  if (updateError) throw updateError;

  const reordered = [
    { ...target, created_at: coverDate },
    ...photos.filter((photo) => photo.id !== photoId),
  ];
  return { ok: true, changed: true, photos: strip(reordered) };
}
