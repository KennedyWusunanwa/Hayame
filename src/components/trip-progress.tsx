"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  TRIP_PROGRESS_SEEN_KEY,
  dayLabel,
  isOutNow,
  timeLeftLabel,
  timeUntilLabel,
  tripProgress,
  tripProgressEnabled,
  tripState,
} from "@/lib/trip-progress";
import { cn } from "@/lib/utils";

/** The parts of a booking (from /api/bookings) that trip progress needs. */
export type ProgressBooking = {
  id: string;
  role?: string;
  status: string;
  payment_status?: string | null;
  start_date: string;
  end_date: string;
  cars?: { title?: string; owner?: { full_name?: string | null } | null } | null;
  renter?: { full_name?: string | null } | null;
};

const firstName = (name?: string | null) => String(name ?? "").trim().split(/\s+/)[0] || "";

/** The clock, refreshed every minute, so bars and "time left" stay current while the page is open. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** A thin bar that fills to `fraction` when it first appears. */
export function TripProgressBar({ fraction, label }: { fraction: number; label: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    // A timer, not an animation frame: frames do not run in a background tab,
    // and the bar should be right when the visitor comes back to it.
    const timer = window.setTimeout(() => setShown(fraction), 40);
    return () => window.clearTimeout(timer);
  }, [fraction]);
  const percent = Math.round(Math.min(1, Math.max(0, shown)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fraction * 100)}
      className="h-1.5 w-full overflow-hidden rounded-full bg-[#0A2B54]/10"
    >
      <div
        className="h-full rounded-full bg-brand transition-[width] duration-700 ease-out"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

/** One trip: the car, who has it (or who owns it), the bar and when it is due back. */
export function TripProgressRow({
  booking,
  asHost,
  now,
  roomy = false,
}: {
  booking: ProgressBooking;
  asHost: boolean;
  now: Date;
  roomy?: boolean;
}) {
  const title = booking.cars?.title ?? "Car";
  const person = asHost
    ? firstName(booking.renter?.full_name)
      ? `with ${firstName(booking.renter?.full_name)}`
      : "with your renter"
    : booking.cars?.owner?.full_name
      ? `Hosted by ${booking.cars.owner.full_name}`
      : "";
  const due = `${asHost ? "Back" : "Return by"} ${dayLabel(booking.end_date, now)}`;
  return (
    <div className={cn("min-w-0", roomy && "py-1")}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-bold text-[#0A2B54]">
          {title}
          {person ? <span className="font-medium text-[#0A2B54]/60"> · {person}</span> : null}
        </p>
        <p className="shrink-0 text-xs font-semibold text-brand">{timeLeftLabel(booking, now)}</p>
      </div>
      <div className="mt-2">
        <TripProgressBar fraction={tripProgress(booking, now)} label={`${title}: how far through the trip`} />
      </div>
      <p className="mt-1.5 text-xs font-medium text-[#0A2B54]/60">
        Picked up {dayLabel(booking.start_date, now)} · {due}
      </p>
    </div>
  );
}

/**
 * The trips that are out right now, as a list with progress bars. On the host's
 * bookings page it is the first thing shown when a car is out.
 */
export function OutNowPanel({ rows, asHost }: { rows: ProgressBooking[]; asHost: boolean }) {
  const now = useNow();
  const out = rows
    .filter((row) => isOutNow(row, now))
    .sort((a, b) => (a.end_date < b.end_date ? -1 : 1));
  if (out.length === 0) return null;
  return (
    <section
      id="out-now"
      aria-label={asHost ? "Your cars out now" : "Your trip now"}
      className="scroll-mt-24 rounded-2xl border border-[#1484D9]/25 bg-[#F2F6FA] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold text-[#0A2B54]">
          {asHost ? (out.length === 1 ? "Your car is out" : `${out.length} cars out now`) : "On your trip now"}
        </h2>
        <p className="text-xs font-medium text-[#0A2B54]/60">
          {asHost ? "Each bar shows how far through the trip the car is." : "The bar shows how far through your trip you are."}
        </p>
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {out.map((booking) => (
          <div key={booking.id} className="rounded-xl bg-white p-4 shadow-[0_1px_2px_rgba(10,43,84,0.06)]">
            <TripProgressRow booking={booking} asHost={asHost} now={now} roomy />
          </div>
        ))}
      </div>
    </section>
  );
}

type WidgetState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "ready"; rows: ProgressBooking[] };

/**
 * Home page: a signed-in visitor's current trips, above the search bar. A host
 * sees the cars they have lent out; a renter sees the trip they are on, or the
 * next one coming. It shows nothing when there is nothing to show, when signed
 * out, or when switched off in settings.
 */
export function TripProgressWidget({ className }: { className?: string }) {
  const [state, setState] = useState<WidgetState>({ phase: "idle" });
  const [enabled, setEnabled] = useState(true);
  const [appeared, setAppeared] = useState(false);
  const now = useNow();

  useEffect(() => {
    const sync = () => setEnabled(tripProgressEnabled());
    sync();
    window.addEventListener("hayame:trip-progress-pref", sync);
    return () => window.removeEventListener("hayame:trip-progress-pref", sync);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await createSupabaseBrowserClient().auth.getSession();
        if (!data.session || cancelled) return;
        // A placeholder is only shown to someone who had a trip here last time,
        // so the search bar never jumps for everyone else.
        if (window.localStorage.getItem(TRIP_PROGRESS_SEEN_KEY) === "1") setState({ phase: "loading" });
        const res = await fetch("/api/bookings", { cache: "no-store" });
        if (!res.ok) throw new Error("bookings unavailable");
        const payload = (await res.json()) as { data?: ProgressBooking[] };
        if (!cancelled) setState({ phase: "ready", rows: payload.data ?? [] });
      } catch {
        if (!cancelled) setState({ phase: "idle" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const rows = state.phase === "ready" ? state.rows : [];
  const { hosted, onTrip, next } = pickTrips(rows, now);
  const hasContent = hosted.length > 0 || onTrip.length > 0 || Boolean(next);

  useEffect(() => {
    if (state.phase !== "ready") return;
    try {
      window.localStorage.setItem(TRIP_PROGRESS_SEEN_KEY, hasContent ? "1" : "0");
    } catch {
      // No storage: nothing to remember.
    }
  }, [state.phase, hasContent]);

  useEffect(() => {
    if (state.phase === "idle") return;
    const timer = window.setTimeout(() => setAppeared(true), 40);
    return () => window.clearTimeout(timer);
  }, [state.phase]);

  if (!enabled || state.phase === "idle") return null;
  if (state.phase === "ready" && !hasContent) return null;

  const shell = cn(
    "rounded-2xl border border-[#0A2B54]/10 bg-white/95 p-4 shadow-[0_12px_32px_rgba(10,43,84,0.10)] transition-[opacity,transform] duration-500 ease-out sm:p-5",
    appeared ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
    className,
  );

  if (state.phase === "loading") {
    return (
      <div className={shell} aria-hidden="true">
        <div className="h-3 w-28 animate-pulse rounded-full bg-[#0A2B54]/10" />
        <div className="mt-3 h-4 w-2/3 animate-pulse rounded-full bg-[#0A2B54]/10" />
        <div className="mt-3 h-1.5 w-full animate-pulse rounded-full bg-[#0A2B54]/10" />
        <div className="mt-2 h-3 w-1/2 animate-pulse rounded-full bg-[#0A2B54]/10" />
      </div>
    );
  }

  return <TripProgressCard rows={rows} now={now} className={shell} />;
}

/** Which trips the home card shows: cars lent out, the visitor's own trip, or their next one. */
function pickTrips(rows: ProgressBooking[], now: Date) {
  const hosted = rows
    .filter((row) => String(row.role ?? "").includes("owner") && isOutNow(row, now))
    .sort((a, b) => (a.end_date < b.end_date ? -1 : 1));
  const mine = rows.filter((row) => String(row.role ?? "").includes("renter"));
  const onTrip = mine.filter((row) => isOutNow(row, now)).sort((a, b) => (a.end_date < b.end_date ? -1 : 1));
  const next = mine
    .filter((row) => tripState(row, now) === "upcoming")
    .sort((a, b) => (a.start_date < b.start_date ? -1 : 1))[0] as ProgressBooking | undefined;
  return { hosted, onTrip, next };
}

type TripPage = { kind: "host" | "trip" | "next"; booking: ProgressBooking };

const PAGE_HEADING: Record<TripPage["kind"], { title: string; link: string; href: string }> = {
  host: { title: "Your car is out", link: "See bookings", href: "/host/bookings#out-now" },
  trip: { title: "Your trip", link: "See your trips", href: "/dashboard/bookings" },
  next: { title: "Your next trip", link: "See your trips", href: "/dashboard/bookings" },
};

/** One trip on the home card: its heading, the trip itself, and where a tap goes. */
function TripPageView({ page, now }: { page: TripPage; now: Date }) {
  const heading = PAGE_HEADING[page.kind];
  const booking = page.booking;
  return (
    <Link
      href={heading.href}
      className="group block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-brand">{heading.title}</p>
        <span className="text-xs font-semibold text-[#0A2B54]/60 group-hover:text-brand">{heading.link}</span>
      </div>
      {page.kind === "next" ? (
        <>
          <div className="mt-3 flex items-baseline justify-between gap-3">
            <p className="min-w-0 truncate text-sm font-bold text-[#0A2B54]">
              {booking.cars?.title ?? "Car"}
              {booking.cars?.owner?.full_name ? (
                <span className="font-medium text-[#0A2B54]/60"> · Hosted by {booking.cars.owner.full_name}</span>
              ) : null}
            </p>
            <p className="shrink-0 text-xs font-semibold text-brand">{timeUntilLabel(booking, now)}</p>
          </div>
          <p className="mt-1.5 text-xs font-medium text-[#0A2B54]/60">
            Pick-up {dayLabel(booking.start_date, now)} · Return by {dayLabel(booking.end_date, now)}
          </p>
        </>
      ) : (
        <div className="mt-3">
          <TripProgressRow booking={booking} asHost={page.kind === "host"} now={now} />
        </div>
      )}
    </Link>
  );
}

/**
 * The home card itself, drawn from a list of bookings. One trip fills the
 * card; with several, each trip is a page and the visitor swipes (or uses the
 * dots) to move between them.
 */
export function TripProgressCard({ rows, now, className }: { rows: ProgressBooking[]; now: Date; className?: string }) {
  const { hosted, onTrip, next } = pickTrips(rows, now);
  const pages: TripPage[] = [
    ...hosted.map((booking) => ({ kind: "host" as const, booking })),
    ...onTrip.map((booking) => ({ kind: "trip" as const, booking })),
    // The next trip is only worth a page when the visitor is not already on one.
    ...(onTrip.length === 0 && next ? [{ kind: "next" as const, booking: next }] : []),
  ];
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  // Which page is showing, from how far the row has been swiped.
  const onScroll = () => {
    const node = scroller.current;
    if (!node || node.clientWidth === 0) return;
    setActive(Math.min(pages.length - 1, Math.max(0, Math.round(node.scrollLeft / node.clientWidth))));
  };
  const goTo = (index: number) => {
    const node = scroller.current;
    if (!node) return;
    node.scrollTo({ left: index * node.clientWidth, behavior: "smooth" });
  };

  if (pages.length === 0) return null;
  if (pages.length === 1) {
    return (
      <div className={className}>
        <TripPageView page={pages[0]} now={now} />
      </div>
    );
  }

  const shown = Math.min(active, pages.length - 1);
  return (
    <div className={className}>
      <div
        ref={scroller}
        onScroll={onScroll}
        role="group"
        aria-roledescription="carousel"
        aria-label="Your trips"
        className="-mx-1 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {pages.map((page, index) => (
          <div
            key={`${page.kind}-${page.booking.id}`}
            role="group"
            aria-roledescription="slide"
            aria-label={`Trip ${index + 1} of ${pages.length}`}
            className="w-full shrink-0 snap-center px-1"
          >
            <TripPageView page={page} now={now} />
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-center gap-1.5">
        {pages.map((page, index) => (
          <button
            key={`dot-${page.kind}-${page.booking.id}`}
            type="button"
            onClick={() => goTo(index)}
            aria-label={`Show trip ${index + 1} of ${pages.length}`}
            aria-current={index === shown ? "true" : undefined}
            className="flex h-5 items-center px-0.5"
          >
            <span
              className={cn(
                "block h-1.5 rounded-full transition-all duration-300",
                index === shown ? "w-5 bg-brand" : "w-1.5 bg-[#0A2B54]/20",
              )}
            />
          </button>
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        Trip {shown + 1} of {pages.length}
      </p>
    </div>
  );
}
