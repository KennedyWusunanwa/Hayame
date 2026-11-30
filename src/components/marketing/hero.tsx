import type { CSSProperties } from "react";
import Image from "next/image";
import { HeroSearchBar } from "@/components/marketing/search-bar";
import { TripProgressWidget } from "@/components/trip-progress";
import { Palm } from "@/components/marketing/home-art";

const LINE_ONE = ["Rent", "a", "car,", "anytime,"];
const LINE_TWO = ["anywhere", "in", "Ghana."];

/** The blue Hayame car arriving along its path, with palms behind it. */
function HeroArt({ gid }: { gid: string }) {
  return (
    <div className="relative aspect-[700/520] w-full">
      <svg
        viewBox="0 0 700 520"
        fill="none"
        className="absolute inset-0 h-full w-full overflow-visible"
      >
        <g className="text-[#DCE9F6]">
          <Palm x={520} y={150} scale={1.12} />
          <Palm x={640} y={236} scale={0.82} flip />
          <Palm x={392} y={262} scale={0.62} flip />
        </g>
        <defs>
          <linearGradient id={gid} gradientUnits="userSpaceOnUse" x1="-60" y1="0" x2="170" y2="0">
            <stop offset="0" stopColor="#1484D9" stopOpacity="0" />
            <stop offset="1" stopColor="#1484D9" />
          </linearGradient>
        </defs>
        <path
          className="hero-path"
          style={{ "--path-length": 620 } as CSSProperties}
          d="M-60 250 C 90 250, 196 296, 276 360 S 392 428, 446 436"
          stroke={`url(#${gid})`}
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M612 486 C 650 494, 690 497, 760 497"
          stroke="#1484D9"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray="0.1 17"
        />
      </svg>
      <div className="hero-car absolute left-[49%] top-[51%] w-[47%]">
        <Image
          src="/home/hayame-car.png"
          alt=""
          width={1188}
          height={798}
          priority
          sizes="(max-width: 1023px) 47vw, 360px"
          className="h-auto w-full drop-shadow-[0_24px_20px_rgba(10,43,84,0.2)]"
        />
      </div>
    </div>
  );
}

export function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-[#F2F6FA]">
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_56%_72%_at_76%_56%,#ffffff_0%,rgba(255,255,255,0)_72%)]"
      />
      <div aria-hidden="true" className="road-marks -z-10 text-[#E9F0F8]" />

      <div className="relative mx-auto max-w-6xl px-6 pb-10 pt-10 sm:pt-14 lg:pb-14 lg:pt-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-8 top-6 hidden w-[47%] max-w-[640px] lg:block xl:-right-28 xl:-top-2 xl:w-[56%]"
        >
          <HeroArt gid="hero-path-fade-wide" />
        </div>

        <div className="relative z-10">
          <h1 className="display text-[clamp(1.75rem,9.6vw,3.75rem)] xl:text-[4.5rem] text-[#0A2B54]">
            <span className="block whitespace-nowrap">
              {LINE_ONE.map((word, i) => (
                <span key={word}>
                  <span className="word-rise" style={{ animationDelay: `${i * 70}ms` }}>
                    {word}
                  </span>{" "}
                </span>
              ))}
            </span>
            <span className="block whitespace-nowrap text-brand">
              {LINE_TWO.map((word, i) => (
                <span key={word}>
                  <span
                    className="word-rise"
                    style={{ animationDelay: `${(LINE_ONE.length + i) * 70}ms` }}
                  >
                    {word}
                  </span>{" "}
                </span>
              ))}
            </span>
          </h1>
          <p className="mt-5 max-w-md text-base font-medium leading-relaxed text-[#0A2B54]/80 sm:text-lg">
            Real cars from verified local hosts. Pay with Mobile Money, card or
            bank transfer.
          </p>
        </div>

        <div aria-hidden="true" className="pointer-events-none relative -mx-2 -mt-4 lg:hidden">
          <HeroArt gid="hero-path-fade-narrow" />
        </div>

        <div className="relative z-10 -mt-6 lg:mt-28">
          {/* A signed-in visitor's current trips; nothing for everyone else. */}
          <TripProgressWidget className="mb-3 lg:max-w-xl" />
          <HeroSearchBar />
        </div>
      </div>
    </section>
  );
}
