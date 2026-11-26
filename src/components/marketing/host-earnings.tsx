"use client";

import { useId, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { formatCurrency } from "@/lib/utils";

const PRICE = { min: 300, max: 3500, step: 50, start: 1300 };
const DAYS = { min: 1, max: 25, step: 1, start: 8 };

function fill(value: number, min: number, max: number) {
  return { "--fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties;
}

/** For car owners: move two sliders, see what the car could bring in a month. */
export function HostEarnings() {
  const uid = useId();
  const [price, setPrice] = useState(PRICE.start);
  const [days, setDays] = useState(DAYS.start);
  const total = price * days;

  return (
    <section className="relative isolate overflow-hidden bg-[#F2F6FA]">
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_55%_75%_at_72%_50%,#ffffff_0%,rgba(255,255,255,0)_70%)]"
      />
      <div aria-hidden="true" className="road-marks -z-10 text-[#E9F0F8]" />

      <Reveal className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 sm:py-20 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20 lg:py-24">
        <div>
          <h2 className="display text-[clamp(2.25rem,5.2vw,3.5rem)] text-[#0A2B54]">
            <span className="block">Your car</span>
            <span className="block text-brand">can pay you.</span>
          </h2>
          <p className="mt-5 max-w-sm text-base leading-relaxed text-[#0A2B54]/80">
            List it on Hayame, set your own price and choose which renters you
            accept. You are paid to Mobile Money or your bank.
          </p>
          <Link
            href="/become-host"
            className="mt-7 inline-flex h-12 items-center gap-2 rounded-2xl bg-[#0A2B54] px-6 text-[15px] font-semibold !text-white transition-colors hover:bg-[#0B67B0]"
          >
            Apply to list your car
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div>
          <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[#0A2B54]/70">
            What it could bring in
          </p>
          <output
            htmlFor={`${uid}-price ${uid}-days`}
            aria-live="polite"
            className="display mt-2 block text-[clamp(2.75rem,8vw,5rem)] tabular-nums text-[#0A2B54]"
          >
            {formatCurrency(total)}{" "}
            <span className="ml-1 align-baseline text-[0.3em] font-semibold tracking-normal text-[#0A2B54]/70">
              a month
            </span>
          </output>

          <div className="mt-8 space-y-7 border-t border-[#0A2B54]/10 pt-7">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <label htmlFor={`${uid}-price`} className="text-[15px] font-semibold text-[#0A2B54]">
                  Your price per day
                </label>
                <span className="text-[15px] font-semibold tabular-nums text-[#0B67B0]">
                  {formatCurrency(price)}
                </span>
              </div>
              <input
                id={`${uid}-price`}
                type="range"
                min={PRICE.min}
                max={PRICE.max}
                step={PRICE.step}
                value={price}
                onChange={(event) => setPrice(Number(event.target.value))}
                aria-valuetext={`${formatCurrency(price)} per day`}
                className="hy-range mt-2"
                style={fill(price, PRICE.min, PRICE.max)}
              />
            </div>
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <label htmlFor={`${uid}-days`} className="text-[15px] font-semibold text-[#0A2B54]">
                  Days booked in a month
                </label>
                <span className="text-[15px] font-semibold tabular-nums text-[#0B67B0]">
                  {days} {days === 1 ? "day" : "days"}
                </span>
              </div>
              <input
                id={`${uid}-days`}
                type="range"
                min={DAYS.min}
                max={DAYS.max}
                step={DAYS.step}
                value={days}
                onChange={(event) => setDays(Number(event.target.value))}
                aria-valuetext={`${days} ${days === 1 ? "day" : "days"} a month`}
                className="hy-range mt-2"
                style={fill(days, DAYS.min, DAYS.max)}
              />
            </div>
          </div>
          <p className="mt-6 text-[13px] leading-relaxed text-[#0A2B54]/70">
            An estimate only: your daily price times the days booked. Bookings
            depend on your car, your price and the season.
          </p>
        </div>
      </Reveal>
    </section>
  );
}
