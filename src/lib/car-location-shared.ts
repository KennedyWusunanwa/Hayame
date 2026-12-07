// Types and numbers shared by the server and the map components.
// Nothing secret lives here; the blurring itself is in car-location.ts.

/** The exact spot a host marked. Admins and the car's host only. */
export type CarPin = {
  lat: number;
  lng: number;
  label: string | null;
};

/** The circle a renter sees. The car is somewhere inside it. */
export type CarArea = {
  lat: number;
  lng: number;
  radiusMeters: number;
};

export const AREA_RADIUS_METERS = 700;

/** Opens the exact spot in Google Maps (works without an API key). */
export function googleMapsLink(pin: { lat: number; lng: number }) {
  return `https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`;
}
