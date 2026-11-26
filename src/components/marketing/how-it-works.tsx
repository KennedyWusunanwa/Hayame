"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

const steps = [
  {
    n: "01",
    title: "Create your account",
    text: "Sign up free, then verify yourself with a selfie and your driver's licence.",
  },
  {
    n: "02",
    title: "Book and pay",
    text: "Choose your dates and see the full price before you pay with Mobile Money, card or bank transfer. The host confirms your trip.",
  },
  {
    n: "03",
    title: "Pick up and drive",
    text: "Meet your host at the pick-up point, take the keys, and bring the car back when your trip ends.",
  },
];

// The road, drawn in a 1104 x 240 box and stretched to the container's width.
const ROAD =
  "M -700 52 L -60 52 C 150 52, 236 104, 388 112 S 620 128, 752 172 S 960 204, 1180 204 L 1900 204";
const BOX_W = 1104;
const BOX_H = 240;
const CAR_W = 156;

/**
 * "How it works" as a road. On wide screens the blue Hayame car drives along
 * it as the section scrolls through the window, and each stop lights up as the
 * car reaches it. With reduced motion (or without JavaScript) the car is parked
 * at the end and every stop is lit.
 */
export function HowItWorks() {
  const boxRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const doneRef = useRef<SVGPathElement>(null);
  const carRef = useRef<HTMLDivElement>(null);
  const colRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [reached, setReached] = useState(steps.length);
  const [stops, setStops] = useState<{ x: number; y: number }[]>([]);

  useEffect(() => {
    const box = boxRef.current;
    const path = pathRef.current;
    const done = doneRef.current;
    const car = carRef.current;
    if (!box || !path || !done || !car) return;

    const total = path.getTotalLength();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let stopAt: number[] = [];
    let startAt = 0;
    let frame = 0;
    let last = -1;

    /** Path length at which the road crosses a given x (the road only runs rightwards). */
    const lengthAtX = (x: number) => {
      let lo = 0;
      let hi = total;
      for (let i = 0; i < 22; i += 1) {
        const mid = (lo + hi) / 2;
        if (path.getPointAtLength(mid).x < x) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    };

    const measure = () => {
      const width = box.clientWidth;
      if (width === 0) return; // hidden on small screens
      const scale = width / BOX_W;
      const boxLeft = box.getBoundingClientRect().left;
      const next: { x: number; y: number }[] = [];
      stopAt = colRefs.current.map((col) => {
        const left = (col?.getBoundingClientRect().left ?? boxLeft) - boxLeft + 6;
        const at = lengthAtX(left / scale);
        const pt = path.getPointAtLength(at);
        next.push({ x: pt.x * scale, y: pt.y });
        return at / total;
      });
      // The car sets off from the left edge of the window.
      startAt = lengthAtX((-boxLeft - CAR_W * 0.4) / scale) / total;
      setStops(next);
      last = -1;
      draw();
    };

    const draw = () => {
      frame = 0;
      const width = box.clientWidth;
      if (width === 0) return;
      const rect = box.getBoundingClientRect();
      const vh = window.innerHeight;
      const raw = (vh * 0.92 - rect.top) / (rect.height + vh * 0.5);
      // The car comes to rest just past the last stop.
      const end = Math.min(1, (stopAt[stopAt.length - 1] ?? 0.9) + 0.06);
      const p = reduce ? end : startAt + Math.max(0, Math.min(1, raw)) * (end - startAt);
      if (Math.abs(p - last) < 0.0005) return;
      last = p;
      const pt = path.getPointAtLength(p * total);
      const scale = width / BOX_W;
      car.style.transform = `translate3d(${pt.x * scale - CAR_W * 0.5}px, ${pt.y - CAR_W * 0.47}px, 0)`;
      car.style.opacity = "1";
      done.style.strokeDashoffset = String(total * (1 - p));
      setReached(stopAt.filter((s) => p >= s - 0.01).length);
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };

    done.style.strokeDasharray = String(total);
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", measure);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <section className="relative isolate overflow-hidden bg-[#0E6DBA]">
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_70%_80%_at_70%_40%,#1279C8_0%,#0E6DBA_55%,#0B5FA3_100%)]"
      />
      <div aria-hidden="true" className="road-marks -z-10 text-white/[0.055]" />

      <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20 lg:py-24">
        <h2 className="display text-[clamp(2.25rem,5.2vw,3.5rem)] text-white">
          <span className="block">Three stops.</span>
          <span className="block text-[#BFE4FF]">Then you drive.</span>
        </h2>

        {/* The road and the car: wide screens only. */}
        <div
          ref={boxRef}
          aria-hidden="true"
          className="relative mt-4 hidden lg:block"
          style={{ height: BOX_H }}
        >
          <svg
            viewBox={`0 0 ${BOX_W} ${BOX_H}`}
            preserveAspectRatio="none"
            fill="none"
            className="absolute inset-0 h-full w-full overflow-visible"
          >
            <path d={ROAD} stroke="#0A5796" strokeWidth="34" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <path
              ref={pathRef}
              d={ROAD}
              stroke="rgba(255,255,255,0.5)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray="14 16"
              vectorEffect="non-scaling-stroke"
            />
            <path
              ref={doneRef}
              d={ROAD}
              stroke="#ffffff"
              strokeWidth="4"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {stops.map((stop, i) => (
            <span
              key={steps[i].n}
              className={cn(
                "absolute h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] transition-colors duration-300",
                i < reached ? "border-white bg-[#0A2B54]" : "border-white/70 bg-[#0A5796]",
              )}
              style={{ left: stop.x, top: stop.y }}
            />
          ))}
          <div
            ref={carRef}
            className="absolute left-0 top-0 opacity-0 will-change-transform"
            style={{ width: CAR_W }}
          >
            <Image
              src="/home/hayame-car.png"
              alt=""
              width={1188}
              height={798}
              sizes="156px"
              className="h-auto w-full drop-shadow-[0_14px_12px_rgba(6,24,46,0.35)]"
            />
          </div>
        </div>

        <ol className="mt-10 grid gap-10 lg:mt-0 lg:grid-cols-3">
          {steps.map((step, i) => {
            const lit = i < reached;
            return (
              <li
                key={step.n}
                ref={(node) => {
                  colRefs.current[i] = node;
                }}
                className={cn(
                  "transition-opacity duration-500",
                  // Each column starts just under its stop on the road.
                  i === 0 && "lg:-mt-[150px]",
                  i === 1 && "lg:-mt-[92px]",
                  i === 2 && "lg:-mt-[28px]",
                  lit ? "opacity-100" : "lg:opacity-60",
                )}
              >
                <p className="display text-[3.25rem] text-white/90" aria-hidden="true">
                  {step.n}
                </p>
                <h3 className="mt-3 text-[1.35rem] font-bold tracking-tight text-white">
                  <span className="sr-only">Step {i + 1}: </span>
                  {step.title}
                </h3>
                <p className="mt-2 max-w-[19rem] text-[15px] leading-relaxed text-white">
                  {step.text}
                </p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
