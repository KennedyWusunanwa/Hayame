// Loads Google Maps in the browser, once, and only when a map is about to be
// shown. The key is a browser key (it is visible in the page by design), so it
// must be restricted to Hayame's addresses in the Google Cloud console.
//
// Typed loosely on purpose: Google's own type package is not installed.

export type GoogleMaps = any;

const READY_CALLBACK = "__hayameMapsReady";
const AUTH_FAILED_EVENT = "hayame-maps-auth-failed";

let loading: Promise<GoogleMaps | null> | null = null;
let authFailed = false;

function browserKey() {
  return (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "").trim();
}

/**
 * Whether a map can be shown at all. Without a key the live site shows no
 * map; a developer's machine still loads Google's watermarked test map so the
 * screens can be worked on.
 */
export function mapsConfigured() {
  return Boolean(browserKey()) || process.env.NODE_ENV !== "production";
}

/** Runs `listener` if Google refuses the key (wrong key, API not enabled). */
export function onMapsAuthFailure(listener: () => void) {
  if (typeof window === "undefined") return () => {};
  if (authFailed) {
    listener();
    return () => {};
  }
  window.addEventListener(AUTH_FAILED_EVENT, listener);
  return () => window.removeEventListener(AUTH_FAILED_EVENT, listener);
}

/** Resolves with `google.maps`, or null when maps cannot be used. */
export function loadGoogleMaps(): Promise<GoogleMaps | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!mapsConfigured() || authFailed) return Promise.resolve(null);
  if (loading) return loading;

  loading = new Promise<GoogleMaps | null>((resolve) => {
    const w = window as any;
    w.gm_authFailure = () => {
      authFailed = true;
      window.dispatchEvent(new Event(AUTH_FAILED_EVENT));
    };
    w[READY_CALLBACK] = async () => {
      try {
        const maps = w.google.maps;
        await Promise.all([
          maps.importLibrary("maps"),
          maps.importLibrary("marker"),
          maps.importLibrary("geocoding"),
        ]);
        resolve(maps);
      } catch (error) {
        console.error("[maps] could not start", error);
        loading = null;
        resolve(null);
      }
    };

    const params = new URLSearchParams({
      v: "weekly",
      loading: "async",
      callback: READY_CALLBACK,
      region: "GH",
      language: "en",
    });
    const key = browserKey();
    if (key) params.set("key", key);

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.async = true;
    script.onerror = () => {
      loading = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });
  return loading;
}

// Accra, used when there is nothing better to centre on.
export const ACCRA = { lat: 5.6037, lng: -0.187 };

export const BRAND_BLUE = "#0e86d4";
