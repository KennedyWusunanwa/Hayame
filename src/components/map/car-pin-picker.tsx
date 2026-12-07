"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CarPin } from "@/lib/car-location-shared";
import {
  ACCRA,
  loadGoogleMaps,
  mapsConfigured,
  onMapsAuthFailure,
} from "@/lib/google-maps";

type Props = {
  value: CarPin | null;
  onChange: (pin: CarPin) => void;
  /** The town and region chosen in the form; the map starts there. */
  city?: string | null;
  region?: string | null;
  /** Told once whether the map could be shown, so the form knows if it may insist on a pin. */
  onAvailability?: (available: boolean) => void;
  error?: string | null;
};

type PlaceOptions = { label?: string | null; zoom?: number };
type Status = "loading" | "ready" | "unavailable";

const TAP_HINT = "Move the map and tap where the car is kept.";

/**
 * The map a host (or an admin) uses to mark exactly where a car is kept:
 * search for a place, use the phone's location, tap the map, or drag the pin.
 */
export function CarPinPicker({
  value,
  onChange,
  city,
  region,
  onAvailability,
  error,
}: Props) {
  const holder = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const geocoderRef = useRef<any>(null);
  const placeRef = useRef<(lat: number, lng: number, options?: PlaceOptions) => void>(
    () => {},
  );
  const onChangeRef = useRef(onChange);
  const onAvailabilityRef = useRef(onAvailability);
  const startAt = useRef(value);
  const hasPin = useRef(Boolean(value));

  const [status, setStatus] = useState<Status>(() =>
    mapsConfigured() ? "loading" : "unavailable",
  );
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<"search" | "locate" | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
    onAvailabilityRef.current = onAvailability;
  });

  useEffect(() => {
    if (status !== "loading") onAvailabilityRef.current?.(status === "ready");
  }, [status]);

  // Build the map once.
  useEffect(() => {
    if (!mapsConfigured()) return;
    const element = holder.current;
    if (!element) return;
    let cancelled = false;
    const stopListening = onMapsAuthFailure(() => setStatus("unavailable"));

    void loadGoogleMaps().then((maps) => {
      if (cancelled) return;
      if (!maps) {
        setStatus("unavailable");
        return;
      }
      const start = startAt.current;
      const map = new maps.Map(element, {
        center: start ? { lat: start.lat, lng: start.lng } : ACCRA,
        zoom: start ? 17 : 11,
        streetViewControl: false,
        clickableIcons: false,
        gestureHandling: "cooperative",
      });
      const geocoder = new maps.Geocoder();
      let marker: any = null;
      let describing = 0;

      // Ask Google for the address of the pin, so admins read a place name
      // and not only numbers. Purely a label: failing changes nothing.
      const describe = (lat: number, lng: number) => {
        const turn = ++describing;
        geocoder
          .geocode({ location: { lat, lng } })
          .then((response: any) => {
            if (cancelled || turn !== describing) return;
            const label = response?.results?.[0]?.formatted_address;
            if (label) onChangeRef.current({ lat, lng, label });
          })
          .catch(() => {});
      };

      const place = (lat: number, lng: number, options: PlaceOptions = {}) => {
        const position = { lat, lng };
        if (marker) {
          marker.setPosition(position);
        } else {
          marker = new maps.Marker({
            map,
            position,
            draggable: true,
            title: "Drag to the exact spot",
          });
          marker.addListener("dragend", (event: any) => {
            const point = event?.latLng;
            if (point) place(point.lat(), point.lng());
          });
        }
        hasPin.current = true;
        if (options.zoom) {
          map.setCenter(position);
          if ((map.getZoom() ?? 0) < options.zoom) map.setZoom(options.zoom);
        } else {
          map.panTo(position);
        }
        const label = options.label ?? null;
        onChangeRef.current({ lat, lng, label });
        if (!label) describe(lat, lng);
      };

      map.addListener("click", (event: any) => {
        const point = event?.latLng;
        if (point) place(point.lat(), point.lng());
      });

      if (start) {
        marker = new maps.Marker({
          map,
          position: { lat: start.lat, lng: start.lng },
          draggable: true,
          title: "Drag to the exact spot",
        });
        marker.addListener("dragend", (event: any) => {
          const point = event?.latLng;
          if (point) place(point.lat(), point.lng());
        });
      }

      mapRef.current = map;
      geocoderRef.current = geocoder;
      placeRef.current = place;
      setStatus("ready");
    });

    return () => {
      cancelled = true;
      stopListening();
    };
  }, []);

  // Until a pin exists, keep the map on the town chosen in the form.
  useEffect(() => {
    if (status !== "ready" || hasPin.current) return;
    const town = [city, region].filter(Boolean).join(", ");
    if (!town) return;
    let cancelled = false;
    geocoderRef.current
      ?.geocode({
        address: `${town}, Ghana`,
        componentRestrictions: { country: "GH" },
      })
      .then((response: any) => {
        const found = response?.results?.[0]?.geometry?.location;
        if (cancelled || hasPin.current || !found || !mapRef.current) return;
        mapRef.current.setCenter(found);
        mapRef.current.setZoom(13);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [city, region, status]);

  const search = async () => {
    const text = query.trim();
    if (!text || !geocoderRef.current) return;
    setBusy("search");
    setNote(null);
    try {
      const response = await geocoderRef.current.geocode({
        address: [text, city, region].filter(Boolean).join(", "),
        componentRestrictions: { country: "GH" },
      });
      const first = response?.results?.[0];
      const found = first?.geometry?.location;
      if (!found) {
        setNote(`We could not find that place. ${TAP_HINT}`);
        return;
      }
      placeRef.current(found.lat(), found.lng(), {
        label: first.formatted_address ?? null,
        zoom: 17,
      });
      setNote("Now drag the pin to the exact spot where the car is kept.");
    } catch (searchError: any) {
      setNote(
        searchError?.code === "ZERO_RESULTS"
          ? `We could not find that place. ${TAP_HINT}`
          : `Search is not available right now. ${TAP_HINT}`,
      );
    } finally {
      setBusy(null);
    }
  };

  const useMyLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setNote(`This device cannot share its location. ${TAP_HINT}`);
      return;
    }
    setBusy("locate");
    setNote(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setBusy(null);
        placeRef.current(position.coords.latitude, position.coords.longitude, {
          zoom: 17,
        });
        setNote(
          "The pin is where you are now. Drag it if the car is kept somewhere else.",
        );
      },
      () => {
        setBusy(null);
        setNote(
          `We could not read your location. Allow location for this site, or: ${TAP_HINT.toLowerCase()}`,
        );
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  return (
    <div className="space-y-2">
      <label className="text-sm font-semibold text-gray-700">
        Where the car is kept
      </label>
      <p className="text-xs text-gray-600">
        Mark the exact spot. Only Hayame&apos;s team sees it. Renters see a
        general area on the map, never the pin.
      </p>
      {status === "unavailable" ? (
        <p className="rounded-lg border border-border bg-gray-50 px-3 py-2 text-sm text-gray-600">
          The map is not available right now. You can save the listing and add
          the car&apos;s location later.
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  // Enter must not submit the whole listing form.
                  event.preventDefault();
                  void search();
                }
              }}
              placeholder="Search for a place, for example Adenta Housing Down"
              aria-label="Search for a place"
              disabled={status !== "ready"}
            />
            <Button
              variant="outline"
              onClick={() => void search()}
              disabled={status !== "ready" || busy !== null || !query.trim()}
              className="shrink-0"
            >
              {busy === "search" ? "Searching…" : "Search"}
            </Button>
            <Button
              variant="secondary"
              onClick={useMyLocation}
              disabled={status !== "ready" || busy !== null}
              className="shrink-0"
            >
              {busy === "locate" ? "Finding you…" : "Use my current location"}
            </Button>
          </div>
          <div
            ref={holder}
            className="h-80 w-full overflow-hidden rounded-xl border border-border bg-gray-100"
          />
          <p className="text-xs text-gray-700">
            {value
              ? `Pin set${value.label ? `: ${value.label}` : ""}. Drag it or tap the map to move it.`
              : `No pin yet. ${TAP_HINT}`}
          </p>
          {note ? <p className="text-xs text-gray-600">{note}</p> : null}
        </>
      )}
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
