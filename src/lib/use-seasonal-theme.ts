"use client";

import { useEffect, useState } from "react";
import {
  activePublicTheme,
  findSeasonalTheme,
  type PublicSeasonalTheme,
} from "@/lib/seasonal-themes-core";

const PREVIEW_KEY = "hayame.season.preview";
let pending: Promise<PublicSeasonalTheme[]> | null = null;

function loadThemes() {
  pending ??= fetch("/api/mobile/theme", { cache: "no-store" })
    .then((res) => (res.ok ? res.json() : null))
    .then((json) => (Array.isArray(json?.data?.themes) ? json.data.themes : []))
    .catch(() => []);
  return pending;
}

/** `?season=christmas` previews a theme in this browser tab; `?season=off` ends it. */
function previewTheme(): PublicSeasonalTheme | null {
  try {
    const requested = new URLSearchParams(window.location.search).get("season");
    if (requested === "off") sessionStorage.removeItem(PREVIEW_KEY);
    else if (requested) sessionStorage.setItem(PREVIEW_KEY, requested);
    const definition = findSeasonalTheme(
      sessionStorage.getItem(PREVIEW_KEY) ?? "",
    );
    if (!definition) return null;
    return {
      key: definition.key,
      name: definition.name,
      greeting: definition.defaultGreeting,
      message: definition.defaultMessage,
      starts_at: null,
      ends_at: null,
    };
  } catch {
    return null;
  }
}

/**
 * The seasonal theme the website should wear right now, or null. Loaded after
 * the page renders (one shared request), so pages stay cacheable and a failure
 * simply means the normal look.
 */
export function useSeasonalTheme(): PublicSeasonalTheme | null {
  const [theme, setTheme] = useState<PublicSeasonalTheme | null>(null);

  useEffect(() => {
    const preview = previewTheme();
    if (preview) {
      setTheme(preview);
      return;
    }
    let cancelled = false;
    let themes: PublicSeasonalTheme[] = [];
    const evaluate = () => {
      if (!cancelled) setTheme(activePublicTheme(themes));
    };
    void loadThemes().then((list) => {
      themes = list;
      evaluate();
    });
    // A scheduled theme starts and ends on time even on a page left open.
    const timer = window.setInterval(evaluate, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return theme;
}
