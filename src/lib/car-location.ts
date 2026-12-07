import "server-only";
import { createHmac } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  AREA_RADIUS_METERS,
  type CarArea,
  type CarPin,
} from "@/lib/car-location-shared";

/**
 * Where a car is kept.
 *
 * Two versions of the same place exist:
 *   - the PIN: the exact spot the host marked. Only Hayame admins and the
 *     car's own host ever receive it.
 *   - the AREA: a circle that contains the car, whose centre has been moved
 *     away from the pin. This is all a renter (or anyone else) receives.
 *
 * The pin is stored in `car_locations`, which only the service role can read
 * (db/patch_car_locations.sql). The area is worked out here, on the server,
 * every time it is needed, so the exact coordinates never reach a renter's
 * browser or phone.
 */

// Ghana, with a little room at the borders.
const GHANA_BOUNDS = { south: 4.5, north: 11.4, west: -3.5, east: 1.4 };

const METERS_PER_DEGREE_LAT = 111_320;

export function isInsideGhana(lat: number, lng: number) {
  return (
    lat >= GHANA_BOUNDS.south &&
    lat <= GHANA_BOUNDS.north &&
    lng >= GHANA_BOUNDS.west &&
    lng <= GHANA_BOUNDS.east
  );
}

/** Reads a pin sent by a client. Returns a message when it cannot be used. */
export function parsePinInput(
  body: unknown,
): { ok: true; pin: CarPin } | { ok: false; message: string } {
  const raw = (body ?? {}) as Record<string, unknown>;
  const lat = typeof raw.lat === "number" ? raw.lat : Number.NaN;
  const lng = typeof raw.lng === "number" ? raw.lng : Number.NaN;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, message: "Mark the car's location on the map." };
  }
  if (!isInsideGhana(lat, lng)) {
    return { ok: false, message: "The car's location must be in Ghana." };
  }
  const label =
    typeof raw.label === "string"
      ? raw.label.replace(/\s+/g, " ").trim().slice(0, 200)
      : "";
  return {
    ok: true,
    pin: {
      // About one metre; more digits add nothing.
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      label: label || null,
    },
  };
}

function areaSecret() {
  return (
    process.env.CAR_LOCATION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "hayame-car-area"
  );
}

/**
 * The blurred area for a pin.
 *
 * The circle's centre is moved between a quarter and seven tenths of the
 * radius away from the pin, in a direction that depends on the car and a
 * server secret. So the car is always inside the circle, never at its
 * centre, and the same car always gets the same circle: asking again and
 * again gives nothing to average.
 */
export function areaForPin(carId: string, pin: CarPin): CarArea {
  const digest = createHmac("sha256", areaSecret()).update(carId).digest();
  const direction = (digest.readUInt32BE(0) / 0xffffffff) * 2 * Math.PI;
  const share = 0.25 + (digest.readUInt32BE(4) / 0xffffffff) * 0.45;
  const distance = AREA_RADIUS_METERS * share;

  const latShift = (distance * Math.cos(direction)) / METERS_PER_DEGREE_LAT;
  const lngShift =
    (distance * Math.sin(direction)) /
    (METERS_PER_DEGREE_LAT * Math.cos((pin.lat * Math.PI) / 180));

  return {
    // About eleven metres: precise enough to draw, no finer than needed.
    lat: Number((pin.lat + latShift).toFixed(4)),
    lng: Number((pin.lng + lngShift).toFixed(4)),
    radiusMeters: AREA_RADIUS_METERS,
  };
}

/** True when the error means the table has not been created yet. */
function isMissingTable(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /could not find the table|relation .* does not exist/i.test(
      error.message ?? "",
    )
  );
}

/** The exact pin. Call only for an admin or the car's host. */
export async function getCarPin(carId: string): Promise<CarPin | null> {
  try {
    const admin = createSupabaseAdminClient() as any;
    const { data, error } = await admin
      .from("car_locations")
      .select("lat,lng,label")
      .eq("car_id", carId)
      .maybeSingle();
    if (error) {
      if (!isMissingTable(error)) {
        console.error("[car-location] read failed", error.message);
      }
      return null;
    }
    if (!data) return null;
    const lat = Number(data.lat);
    const lng = Number(data.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng, label: data.label ?? null };
  } catch (error) {
    console.error("[car-location] read failed", error);
    return null;
  }
}

/** The blurred area, safe to send to anyone. Null when the car has no pin. */
export async function getCarArea(carId: string): Promise<CarArea | null> {
  const pin = await getCarPin(carId);
  return pin ? areaForPin(carId, pin) : null;
}

/** Which of these cars have a pin. For lists in the admin area. */
export async function carIdsWithPin(carIds: string[]): Promise<Set<string>> {
  if (carIds.length === 0) return new Set();
  try {
    const admin = createSupabaseAdminClient() as any;
    const { data, error } = await admin
      .from("car_locations")
      .select("car_id")
      .in("car_id", carIds);
    if (error) return new Set();
    return new Set(
      ((data ?? []) as { car_id: string }[]).map((row) => row.car_id),
    );
  } catch {
    return new Set();
  }
}

export async function saveCarPin(params: {
  carId: string;
  pin: CarPin;
  setBy: string;
}): Promise<{ ok: true } | { ok: false; notReady: boolean }> {
  const admin = createSupabaseAdminClient() as any;
  const { error } = await admin.from("car_locations").upsert(
    {
      car_id: params.carId,
      lat: params.pin.lat,
      lng: params.pin.lng,
      label: params.pin.label,
      set_by: params.setBy,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "car_id" },
  );
  if (error) {
    const notReady = isMissingTable(error);
    if (!notReady) console.error("[car-location] save failed", error.message);
    return { ok: false, notReady };
  }
  return { ok: true };
}
