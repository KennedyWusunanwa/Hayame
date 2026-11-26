"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { carTypes, cn } from "@/lib/utils";
import { useLocations } from "@/lib/use-locations";
import { useCarCatalog } from "@/lib/use-car-catalog";

/** Trips start from tomorrow at the earliest (no same-day pick-ups). */
function tomorrowISO() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * The trip search on the home page.
 *
 * Every control has a visible label tied to it with htmlFor: placeholders
 * alone are not announced reliably by screen readers and vanish as soon as
 * something is chosen.
 */
export function HeroSearchBar() {
  const router = useRouter();
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const { regions, citiesByRegion } = useLocations({ defer: true });
  const { makes } = useCarCatalog({ defer: true });

  const [region, setRegion] = useState("");
  const [city, setCity] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [carType, setCarType] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [query, setQuery] = useState("");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  // Which desktop date field is being edited. An empty date field shows today's
  // date in grey in Safari, which reads as already filled in, so the field is a
  // plain "Add date" until it is focused or has a value.
  const [dateFocus, setDateFocus] = useState<"start" | "end" | null>(null);
  // Set after mount so the server and the browser never disagree about "today".
  const [minDate, setMinDate] = useState<string | undefined>(undefined);
  useEffect(() => setMinDate(tomorrowISO()), []);

  const locationOptions = useMemo(() => {
    if (!region) return [];
    return (citiesByRegion[region] ?? []).map((c) => ({ value: c, label: c }));
  }, [citiesByRegion, region]);

  const modelOptions = useMemo(() => {
    if (!brand) return [];
    return makes.find((make) => make.name === brand)?.models ?? [];
  }, [brand, makes]);

  const onSearch = () => {
    const params = new URLSearchParams();
    const trimmedQuery = query.trim();

    if (trimmedQuery) params.set("q", trimmedQuery);
    if (city) {
      params.set("city", city);
      if (!trimmedQuery) params.set("q", city);
    }
    if (region) params.set("region", region);
    if (brand) params.set("brand", brand);
    if (model) params.set("model", model);
    if (startDate) params.set("start", startDate);
    if (endDate) params.set("end", endDate);
    if (carType) params.set("carType", carType);

    router.push(`/explore?${params.toString()}`);

    setRegion("");
    setCity("");
    setStartDate("");
    setEndDate("");
    setCarType("");
    setBrand("");
    setModel("");
    setQuery("");
  };

  const cell =
    "group relative flex min-w-0 flex-col justify-center gap-0.5 px-5 py-3.5 transition-colors focus-within:bg-[#F2F6FA] focus-within:shadow-[inset_0_0_0_2px_#1484D9]";
  const cellLabel =
    "text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0A2B54]/70";
  const control =
    "h-8 w-full min-w-0 cursor-pointer appearance-none truncate border-0 bg-transparent p-0 pr-6 text-[15px] font-semibold text-[#0A2B54] shadow-none outline-none focus-visible:ring-0 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:text-[#0A2B54]/50";
  const chevron =
    "pointer-events-none absolute bottom-[1.15rem] right-4 h-4 w-4 text-[#0A2B54]/45";

  return (
    <div className="w-full">
      {/* Phones and tablets: one search field, with the filters in a sheet. */}
      <div className="lg:hidden">
        <form
          role="search"
          aria-label="Find a car"
          className="flex w-full items-center gap-2 rounded-[20px] bg-white p-2 shadow-[0_18px_48px_rgba(10,43,84,0.14)] ring-1 ring-[#0A2B54]/5"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch();
          }}
        >
          <div className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl px-3">
            <Search className="h-4 w-4 shrink-0 text-[#0A2B54]/50" aria-hidden="true" />
            <label htmlFor={id("q")} className="sr-only">
              Search cars or cities
            </label>
            <Input
              id={id("q")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Car or city"
              className="h-9 min-w-0 border-0 bg-transparent px-0 text-[15px] font-medium text-[#0A2B54] shadow-none placeholder:text-[#0A2B54]/70 focus-visible:ring-0 focus-visible:ring-offset-0"
            />
          </div>

          <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="outline"
                aria-label="Search filters"
                className="h-12 w-12 shrink-0 rounded-2xl border-[#0A2B54]/10 bg-[#F2F6FA] px-0 text-[#0A2B54] hover:bg-[#E6EEF7] hover:text-[#0A2B54]"
              >
                <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent
              side="right"
              className="w-[92vw] max-w-sm overflow-hidden p-4 pb-0"
              onOpenAutoFocus={(event) => event.preventDefault()}
            >
              <SheetHeader>
                <SheetTitle>Search filters</SheetTitle>
              </SheetHeader>

              <div className="mt-4 flex flex-1 flex-col gap-3 overflow-y-auto pb-4 pr-1">
                <div className="space-y-1.5">
                  <label htmlFor={id("m-region")} className="text-sm font-semibold text-gray-800">
                    Region
                  </label>
                  <Select
                    id={id("m-region")}
                    value={region}
                    onChange={(event) => {
                      setRegion(event.target.value);
                      setCity("");
                    }}
                  >
                    <option value="">Any region</option>
                    {regions.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={id("m-city")} className="text-sm font-semibold text-gray-800">
                    City
                  </label>
                  <Select
                    id={id("m-city")}
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                    disabled={!region}
                  >
                    <option value="">{region ? "Any city" : "Choose a region first"}</option>
                    {locationOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={id("m-type")} className="text-sm font-semibold text-gray-800">
                    Car type
                  </label>
                  <Select
                    id={id("m-type")}
                    value={carType}
                    onChange={(event) => setCarType(event.target.value)}
                  >
                    <option value="">Any type</option>
                    {carTypes.map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={id("m-brand")} className="text-sm font-semibold text-gray-800">
                    Brand
                  </label>
                  <Select
                    id={id("m-brand")}
                    value={brand}
                    onChange={(event) => {
                      setBrand(event.target.value);
                      setModel("");
                    }}
                  >
                    <option value="">Any brand</option>
                    {makes.map((make) => (
                      <option key={make.id} value={make.name}>
                        {make.name}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={id("m-model")} className="text-sm font-semibold text-gray-800">
                    Model
                  </label>
                  <Select
                    id={id("m-model")}
                    value={model}
                    onChange={(event) => setModel(event.target.value)}
                    disabled={!brand}
                  >
                    <option value="">{brand ? "Any model" : "Choose a brand first"}</option>
                    {modelOptions.map((option) => (
                      <option key={option.id} value={option.name}>
                        {option.name}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2">
                  <div className="min-w-0 space-y-1.5">
                    <label htmlFor={id("m-start")} className="text-sm font-semibold text-gray-800">
                      Pick-up date
                    </label>
                    <Input
                      id={id("m-start")}
                      type="date"
                      value={startDate}
                      min={minDate}
                      className="min-w-0"
                      onChange={(event) => setStartDate(event.target.value)}
                    />
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <label htmlFor={id("m-end")} className="text-sm font-semibold text-gray-800">
                      Return date
                    </label>
                    <Input
                      id={id("m-end")}
                      type="date"
                      value={endDate}
                      min={startDate || minDate}
                      className="min-w-0"
                      onChange={(event) => setEndDate(event.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="sticky bottom-0 left-0 right-0 mt-2 grid grid-cols-2 gap-2 border-t border-border bg-white py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <SheetClose asChild>
                  <Button type="button" variant="outline">
                    Close
                  </Button>
                </SheetClose>
                <Button
                  type="button"
                  onClick={() => {
                    setMobileFiltersOpen(false);
                    onSearch();
                  }}
                >
                  Apply
                </Button>
              </div>
            </SheetContent>
          </Sheet>

          <Button
            type="submit"
            className="h-12 shrink-0 rounded-2xl bg-[#0A2B54] px-5 text-sm font-semibold text-white hover:bg-[#0B67B0]"
          >
            Search
          </Button>
        </form>
      </div>

      {/* Desktop: one labelled row. Brand and model sit behind "More filters". */}
      <form
        role="search"
        aria-label="Find a car"
        className="hidden overflow-hidden rounded-[20px] bg-white shadow-[0_24px_64px_rgba(10,43,84,0.14)] ring-1 ring-[#0A2B54]/5 lg:block"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch();
        }}
      >
        <div className="grid grid-cols-[1.45fr_1.05fr_1fr_1fr_1fr_auto] items-stretch divide-x divide-[#0A2B54]/10">
          <div className={cell}>
            <label htmlFor={id("region")} className={cellLabel}>
              Where
            </label>
            <select
              id={id("region")}
              value={region}
              onChange={(event) => {
                setRegion(event.target.value);
                setCity("");
              }}
              className={control}
            >
              <option value="">Any region</option>
              {regions.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <ChevronDown className={chevron} aria-hidden="true" />
          </div>

          <div className={cell}>
            <label htmlFor={id("city")} className={cellLabel}>
              City
            </label>
            <select
              id={id("city")}
              value={city}
              onChange={(event) => setCity(event.target.value)}
              className={control}
              disabled={!region}
            >
              <option value="">Any city</option>
              {locationOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown className={chevron} aria-hidden="true" />
          </div>

          <div className={cell}>
            <label htmlFor={id("type")} className={cellLabel}>
              Car type
            </label>
            <select
              id={id("type")}
              value={carType}
              onChange={(event) => setCarType(event.target.value)}
              className={control}
            >
              <option value="">Any type</option>
              {carTypes.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
            <ChevronDown className={chevron} aria-hidden="true" />
          </div>

          <div className={cell}>
            <label htmlFor={id("start")} className={cellLabel}>
              Pick-up
            </label>
            <input
              id={id("start")}
              type={startDate || dateFocus === "start" ? "date" : "text"}
              value={startDate}
              min={minDate}
              placeholder="Add date"
              onFocus={() => setDateFocus("start")}
              onBlur={() => setDateFocus(null)}
              onChange={(event) => setStartDate(event.target.value)}
              className={cn(control, "pr-0 placeholder:text-[#0A2B54]/70")}
            />
          </div>

          <div className={cell}>
            <label htmlFor={id("end")} className={cellLabel}>
              Return
            </label>
            <input
              id={id("end")}
              type={endDate || dateFocus === "end" ? "date" : "text"}
              value={endDate}
              min={startDate || minDate}
              placeholder="Add date"
              onFocus={() => setDateFocus("end")}
              onBlur={() => setDateFocus(null)}
              onChange={(event) => setEndDate(event.target.value)}
              className={cn(control, "pr-0 placeholder:text-[#0A2B54]/70")}
            />
          </div>

          <div className="flex items-center p-2.5">
            <Button
              type="submit"
              className="h-14 rounded-2xl bg-[#0A2B54] px-8 text-[15px] font-semibold text-white shadow-none hover:bg-[#0B67B0]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              Search
            </Button>
          </div>
        </div>

        {moreOpen ? (
          <div
            id={id("more")}
            className="grid grid-cols-[1.45fr_1.05fr_3fr] items-stretch divide-x divide-[#0A2B54]/10 border-t border-[#0A2B54]/10"
          >
            <div className={cell}>
              <label htmlFor={id("brand")} className={cellLabel}>
                Brand
              </label>
              <select
                id={id("brand")}
                value={brand}
                onChange={(event) => {
                  setBrand(event.target.value);
                  setModel("");
                }}
                className={control}
              >
                <option value="">Any brand</option>
                {makes.map((make) => (
                  <option key={make.id} value={make.name}>
                    {make.name}
                  </option>
                ))}
              </select>
              <ChevronDown className={chevron} aria-hidden="true" />
            </div>
            <div className={cell}>
              <label htmlFor={id("model")} className={cellLabel}>
                Model
              </label>
              <select
                id={id("model")}
                value={model}
                onChange={(event) => setModel(event.target.value)}
                className={control}
                disabled={!brand}
              >
                <option value="">Any model</option>
                {modelOptions.map((option) => (
                  <option key={option.id} value={option.name}>
                    {option.name}
                  </option>
                ))}
              </select>
              <ChevronDown className={chevron} aria-hidden="true" />
            </div>
            <div aria-hidden="true" />
          </div>
        ) : null}

        <div className="flex items-center justify-between border-t border-[#0A2B54]/10 px-5 py-2.5">
          <p className="text-[13px] font-medium text-[#0A2B54]/70">
            Trips start from tomorrow. Leave the dates empty to see every car.
          </p>
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls={id("more")}
            onClick={() => setMoreOpen((open) => !open)}
            className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[13px] font-semibold text-[#0B67B0] hover:text-[#0A2B54] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {moreOpen ? "Fewer filters" : "More filters"}
            <ChevronDown
              className={cn("h-4 w-4 transition-transform", moreOpen && "rotate-180")}
              aria-hidden="true"
            />
          </button>
        </div>
      </form>
    </div>
  );
}
