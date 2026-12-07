"use client";

import { useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { CarArea } from "@/lib/car-location-shared";
import {
  BRAND_BLUE,
  loadGoogleMaps,
  mapsConfigured,
  onMapsAuthFailure,
} from "@/lib/google-maps";

type Props = {
  /** The blurred circle from the server. Never the exact pin. */
  area: CarArea;
  placeName?: string | null;
  className?: string;
};

/**
 * "General area" on a car's public page: a circle the car is somewhere
 * inside. Google Maps loads only when the card scrolls into view. If maps
 * cannot be shown the whole card stays away; the page already names the town.
 */
export function CarAreaCard({ area, placeName, className }: Props) {
  const holder = useRef<HTMLDivElement | null>(null);
  const [unavailable, setUnavailable] = useState(() => !mapsConfigured());

  useEffect(() => {
    if (unavailable) return;
    const element = holder.current;
    if (!element) return;
    let cancelled = false;
    let started = false;

    const start = async () => {
      if (started) return;
      started = true;
      const maps = await loadGoogleMaps();
      if (cancelled) return;
      if (!maps) {
        setUnavailable(true);
        return;
      }
      const center = { lat: area.lat, lng: area.lng };
      const map = new maps.Map(element, {
        center,
        zoom: 14,
        minZoom: 9,
        maxZoom: 16,
        disableDefaultUI: true,
        zoomControl: true,
        clickableIcons: false,
        keyboardShortcuts: false,
        gestureHandling: "cooperative",
      });
      const circle = new maps.Circle({
        map,
        center,
        radius: area.radiusMeters,
        strokeColor: BRAND_BLUE,
        strokeOpacity: 0.9,
        strokeWeight: 2,
        fillColor: BRAND_BLUE,
        fillOpacity: 0.18,
        clickable: false,
      });
      const bounds = circle.getBounds();
      if (bounds) map.fitBounds(bounds, 12);
    };

    const stopListening = onMapsAuthFailure(() => setUnavailable(true));
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          void start();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(element);

    return () => {
      cancelled = true;
      observer.disconnect();
      stopListening();
    };
  }, [area.lat, area.lng, area.radiusMeters, unavailable]);

  if (unavailable) return null;

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>General area</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div
          ref={holder}
          role="img"
          aria-label={`Map of the general area${placeName ? ` in ${placeName}` : ""} where this car is kept`}
          className="h-80 w-full overflow-hidden rounded-xl border border-border bg-gray-100"
        />
        <p className="text-sm text-gray-600">
          The car is kept somewhere inside the circle
          {placeName ? `, in ${placeName}` : ""}. For the host&apos;s security
          the exact spot is not shown. You and the host agree the pick-up point
          in the Hayame chat once you have booked.
        </p>
      </CardContent>
    </Card>
  );
}
