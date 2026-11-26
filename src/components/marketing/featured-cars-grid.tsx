"use client";

import { useMemo, useState } from "react";
import { CarCard } from "@/components/car-card";
import { carTypes, cn } from "@/lib/utils";
import type { Car } from "@/lib/types";

const SHOWN = 8;

/** The home page's cars, with a filter by type when there is more than one type. */
export function FeaturedCarsGrid({ cars }: { cars: Car[] }) {
  const [type, setType] = useState("All");

  const types = useMemo(() => {
    const present = new Set(cars.map((car) => car.car_type).filter(Boolean));
    const ordered = carTypes.filter((t) => present.has(t));
    return ordered.length > 1 ? ["All", ...ordered] : [];
  }, [cars]);

  const shown = useMemo(
    () => (type === "All" ? cars : cars.filter((car) => car.car_type === type)).slice(0, SHOWN),
    [cars, type],
  );

  return (
    <div>
      {types.length > 0 ? (
        <div
          role="group"
          aria-label="Filter cars by type"
          className="-mx-6 flex gap-7 overflow-x-auto border-b border-[#0A2B54]/10 px-6 [scrollbar-width:none] sm:mx-0 sm:px-0"
        >
          {types.map((t) => {
            const active = t === type;
            return (
              <button
                key={t}
                type="button"
                aria-pressed={active}
                onClick={() => setType(t)}
                className={cn(
                  "-mb-px shrink-0 border-b-2 pb-3 pt-1 text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2",
                  active
                    ? "border-brand text-[#0A2B54]"
                    : "border-transparent text-[#0A2B54]/70 hover:text-[#0A2B54]",
                )}
              >
                {t === "All" ? "All cars" : t}
              </button>
            );
          })}
        </div>
      ) : null}

      <div
        aria-live="polite"
        className="-mx-6 mt-9 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-6 px-6 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-x-6 sm:gap-y-10 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4"
      >
        {shown.map((car) => (
          <div key={car.id} className="w-[78vw] max-w-[340px] shrink-0 snap-start sm:w-auto sm:max-w-none">
            <CarCard car={car} />
          </div>
        ))}
      </div>
    </div>
  );
}
