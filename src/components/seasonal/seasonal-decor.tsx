"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useSeasonalTheme } from "@/lib/use-seasonal-theme";

// Christmas palette, shared with the apps.
const RED = "#C8102E";
const GREEN = "#0B6E4F";
const GOLD = "#F2B632";
const WARM = "#FFF1C9";
// The greeting strip is brand navy, a winter night, so every bulb colour and the snow show on it.
const NIGHT = "#0A2B54";

const TILE_WIDTH = 176;
const TILE_HEIGHT = 26;
const WIRE = `M0 4 Q44 18 88 4 Q132 18 176 4`;
// Bulbs hang where the wire passes: quarter points of each droop.
const BULBS = [
  { x: 22, y: 9.25, color: RED, group: 0 },
  { x: 66, y: 9.25, color: GOLD, group: 1 },
  { x: 110, y: 9.25, color: GREEN, group: 0 },
  { x: 154, y: 9.25, color: WARM, group: 1 },
];

function garlandTile(group: number | "wire") {
  const parts =
    group === "wire"
      ? `<path d="${WIRE}" fill="none" stroke="#33475B" stroke-width="1.4" stroke-linecap="round"/>` +
        BULBS.map(
          (bulb) =>
            `<rect x="${bulb.x - 1.6}" y="${bulb.y - 0.4}" width="3.2" height="3.2" rx="0.8" fill="#33475B"/>`,
        ).join("")
      : BULBS.filter((bulb) => bulb.group === group)
          .map(
            (bulb) =>
              `<ellipse cx="${bulb.x}" cy="${bulb.y + 7.4}" rx="6.5" ry="7.5" fill="${bulb.color}" opacity="0.22"/>` +
              `<ellipse cx="${bulb.x}" cy="${bulb.y + 7}" rx="3.3" ry="4.5" fill="${bulb.color}" stroke="#0A2B54" stroke-opacity="0.18" stroke-width="0.6"/>` +
              `<ellipse cx="${bulb.x - 1}" cy="${bulb.y + 5.6}" rx="0.9" ry="1.4" fill="#fff" opacity="0.65"/>`,
          )
          .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE_WIDTH}" height="${TILE_HEIGHT}" viewBox="0 0 ${TILE_WIDTH} ${TILE_HEIGHT}">${parts}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** A string of lights that hangs under the site header while a theme is live. */
export function SeasonalGarland() {
  const theme = useSeasonalTheme();
  if (theme?.key !== "christmas") return null;
  const layer = (group: number | "wire") => ({
    backgroundImage: garlandTile(group),
    backgroundRepeat: "repeat-x",
    backgroundPosition: "center top",
    backgroundSize: `${TILE_WIDTH}px ${TILE_HEIGHT}px`,
  });
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-full h-[26px] overflow-hidden"
    >
      <div className="absolute inset-0" style={layer("wire")} />
      <div className="seasonal-twinkle absolute inset-0" style={layer(0)} />
      <div
        className="seasonal-twinkle seasonal-twinkle-late absolute inset-0"
        style={layer(1)}
      />
    </div>
  );
}

type Flake = {
  x: number;
  y: number;
  r: number;
  speed: number;
  sway: number;
  phase: number;
  alpha: number;
};

/** Sparse snow over the page. Never blocks clicks; a still frame when motion is reduced. */
function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    // Reduced motion: one still frame of snow, nothing moving.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    let frame = 0;
    let last = performance.now();

    const seed = (anywhere: boolean): Flake => ({
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -8,
      r: 1.2 + Math.random() * 2.4,
      speed: 18 + Math.random() * 42,
      sway: 6 + Math.random() * 16,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.4 + Math.random() * 0.5,
    });

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = width < 640 ? 22 : 40;
      flakes = Array.from({ length: count }, () => seed(true));
    };

    const draw = (now: number) => {
      const elapsed = Math.min((now - last) / 1000, 0.05);
      last = now;
      context.clearRect(0, 0, width, height);
      // White with a soft blue edge, so a flake shows on white pages and on dark photos.
      context.shadowColor = "rgba(70, 130, 180, 0.8)";
      context.shadowBlur = 5;
      for (const flake of flakes) {
        flake.y += flake.speed * elapsed;
        flake.phase += elapsed;
        if (flake.y > height + 8) Object.assign(flake, seed(false));
        const x = flake.x + Math.sin(flake.phase) * flake.sway;
        context.globalAlpha = flake.alpha;
        context.fillStyle = "#FFFFFF";
        context.beginPath();
        context.arc(x, flake.y, flake.r, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
      if (!still) frame = requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden && !still) {
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
    };

    const start = () => {
      cancelAnimationFrame(frame);
      resize();
      last = performance.now();
      draw(last);
    };
    start();
    window.addEventListener("resize", start);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", start);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-40 h-full w-full"
    />
  );
}

function Holly() {
  return (
    <svg
      width="34"
      height="26"
      viewBox="0 0 34 26"
      aria-hidden
      className="shrink-0"
    >
      <path
        d="M16 15C11 16 8 13 3 15c1-3-1-5 0-8 3 1 5-1 8 0 0-2 2-4 5-4-1 4 1 8 0 12Z"
        fill="#2FA36B"
      />
      <path
        d="M18 15c5 1 8-2 13 0-1-3 1-5 0-8-3 1-5-1-8 0 0-2-2-4-5-4 1 4-1 8 0 12Z"
        fill="#23895A"
      />
      <circle cx="14.5" cy="18.5" r="3.2" fill={RED} />
      <circle cx="20" cy="18" r="3.2" fill="#E0213F" />
      <circle cx="17.2" cy="22" r="3.2" fill={RED} />
      <circle cx="13.6" cy="17.6" r="0.9" fill="#fff" opacity="0.7" />
    </svg>
  );
}

/** Snow and a greeting strip for the public pages. Renders nothing off-season. */
export function SeasonalDecor() {
  const theme = useSeasonalTheme();
  const [dismissed, setDismissed] = useState(true);
  const storageKey = theme
    ? `hayame.season.greeting.${theme.key}.${new Date().getFullYear()}`
    : "";

  useEffect(() => {
    if (!storageKey) return;
    try {
      setDismissed(localStorage.getItem(storageKey) === "1");
    } catch {
      setDismissed(false);
    }
  }, [storageKey]);

  if (theme?.key !== "christmas") return null;

  return (
    <>
      <Snowfall />
      {dismissed ? null : (
        <div
          className="flex items-center justify-center gap-3 px-4 pb-2.5 pt-8"
          style={{ backgroundColor: NIGHT }}
        >
          <Holly />
          <p className="text-sm text-white">
            <span className="font-bold">{theme.greeting}.</span>{" "}
            <span className="text-white/85">{theme.message}</span>
          </p>
          <button
            type="button"
            aria-label="Hide the greeting"
            className="ml-1 rounded-full p-1 text-white/80 hover:bg-white/15 hover:text-white"
            onClick={() => {
              setDismissed(true);
              try {
                localStorage.setItem(storageKey, "1");
              } catch {
                // Private mode: the greeting simply returns next visit.
              }
            }}
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}
