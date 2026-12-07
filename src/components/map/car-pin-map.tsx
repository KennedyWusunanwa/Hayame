"use client";

import { useEffect, useRef, useState } from "react";
import {
  googleMapsLink,
  type CarArea,
  type CarPin,
} from "@/lib/car-location-shared";
import {
  BRAND_BLUE,
  loadGoogleMaps,
  mapsConfigured,
  onMapsAuthFailure,
} from "@/lib/google-maps";

type Props = {
  pin: CarPin;
  /** What renters see, drawn around the pin for comparison. */
  area: CarArea;
  title?: string | null;
};

/**
 * Admin only: the exact spot a car is kept, with the circle renters see drawn
 * on the same map. The address, the coordinates and the link to Google Maps
 * work even when the map itself cannot load.
 */
export function CarPinMap({ pin, area, title }: Props) {
  const holder = useRef<HTMLDivElement | null>(null);
  const [unavailable, setUnavailable] = useState(() => !mapsConfigured());

  useEffect(() => {
    if (unavailable) return;
    const element = holder.current;
    if (!element) return;
    let cancelled = false;
    const stopListening = onMapsAuthFailure(() => setUnavailable(true));

    void loadGoogleMaps().then((maps) => {
      if (cancelled) return;
      if (!maps) {
        setUnavailable(true);
        return;
      }
      const position = { lat: pin.lat, lng: pin.lng };
      const map = new maps.Map(element, {
        center: position,
        // Close enough to read the streets, wide enough to see most of the
        // circle renters get.
        zoom: 15,
        streetViewControl: false,
        clickableIcons: false,
        gestureHandling: "cooperative",
      });
      new maps.Marker({ map, position, title: title ?? "Car location" });
      new maps.Circle({
        map,
        center: { lat: area.lat, lng: area.lng },
        radius: area.radiusMeters,
        strokeColor: BRAND_BLUE,
        strokeOpacity: 0.7,
        strokeWeight: 1.5,
        fillColor: BRAND_BLUE,
        fillOpacity: 0.08,
        clickable: false,
      });
    });

    return () => {
      cancelled = true;
      stopListening();
    };
  }, [area.lat, area.lng, area.radiusMeters, pin.lat, pin.lng, title, unavailable]);

  return (
    <div className="space-y-3">
      {unavailable ? (
        <p className="rounded-lg border border-border bg-gray-50 px-3 py-2 text-sm text-gray-600">
          The map cannot be shown here. Use the link below to open the spot in
          Google Maps.
        </p>
      ) : (
        <div
          ref={holder}
          className="h-80 w-full overflow-hidden rounded-xl border border-border bg-gray-100"
        />
      )}
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs uppercase text-gray-500">Address</dt>
          <dd className="text-foreground">{pin.label ?? "Not given"}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase text-gray-500">Coordinates</dt>
          <dd className="text-foreground">
            {pin.lat.toFixed(6)}, {pin.lng.toFixed(6)}
          </dd>
        </div>
      </dl>
      <p className="text-sm text-gray-600">
        The pin is the exact spot the host marked. The blue circle is all that
        renters see: it contains the car, but its centre is moved.
      </p>
      <a
        href={googleMapsLink(pin)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block text-sm font-semibold text-brand"
      >
        Open in Google Maps
      </a>
    </div>
  );
}
