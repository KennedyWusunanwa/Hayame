import "server-only";
import { offlineMethodLabel, isOfflinePayment } from "@/lib/offline-payments";

// How the admin Bookings pages read a booking: the stage a trip is at in plain
// words, the dates as people say them, and where the car is going.
//
// Dates: `start_date` is the pick-up day and `end_date` the return day (the
// booking covers the nights in between, so a one-day hire is 21 to 22 Nov).
// Ghana is on GMT all year, so UTC days are Ghana days.

export const PAID_PAYMENT_STATUSES = ["paid", "refunded", "refund_failed"];

/** Written to `rejection_reason` by checkout resume (src/lib/bookings/checkout-resume.ts). */
const CHECKOUT_REASONS: Record<string, string> = {
  checkout_abandoned_by_renter: "The renter left the checkout",
  checkout_superseded: "Replaced by a newer checkout",
};

export type BookingStage =
  | "paying"
  | "unfinished"
  | "paid_unconfirmed"
  | "awaiting_host"
  | "upcoming"
  | "starts_today"
  | "on_trip"
  | "returns_today"
  | "finished"
  | "cancelled"
  | "rejected"
  | "refunded";

export const STAGE_META: Record<BookingStage, { label: string; className: string }> = {
  paying: { label: "Paying now", className: "bg-sky-100 text-sky-900" },
  unfinished: { label: "Not paid", className: "bg-gray-100 text-gray-600" },
  paid_unconfirmed: { label: "Paid, not confirmed", className: "bg-red-100 text-red-800" },
  awaiting_host: { label: "Waiting for host", className: "bg-amber-100 text-amber-900" },
  upcoming: { label: "Upcoming", className: "bg-blue-100 text-blue-800" },
  starts_today: { label: "Pick-up today", className: "bg-[#0A2B54] text-white" },
  on_trip: { label: "On a trip", className: "bg-emerald-100 text-emerald-800" },
  returns_today: { label: "Returns today", className: "bg-violet-100 text-violet-800" },
  finished: { label: "Finished", className: "bg-gray-100 text-gray-700" },
  cancelled: { label: "Cancelled", className: "bg-red-50 text-red-700" },
  rejected: { label: "Declined by host", className: "bg-red-50 text-red-700" },
  refunded: { label: "Refunded", className: "bg-red-50 text-red-700" },
};

export type BookingView = "current" | "past" | "cancelled" | "unfinished" | "all";

export const VIEWS: { key: BookingView; label: string; stages: BookingStage[] | null }[] = [
  { key: "current", label: "Upcoming & on a trip", stages: ["paid_unconfirmed", "awaiting_host", "starts_today", "on_trip", "returns_today", "upcoming"] },
  { key: "past", label: "Finished", stages: ["finished"] },
  { key: "cancelled", label: "Cancelled & refunded", stages: ["cancelled", "rejected", "refunded"] },
  { key: "unfinished", label: "Not paid", stages: ["paying", "unfinished"] },
  { key: "all", label: "All", stages: null },
];

export function resolveView(raw?: string | null): BookingView {
  return VIEWS.some((view) => view.key === raw) ? (raw as BookingView) : "current";
}

type StageInput = {
  status?: string | null;
  payment_status?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  hold_expires_at?: string | null;
};

export function ghanaToday(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function everPaid(booking: StageInput) {
  return PAID_PAYMENT_STATUSES.includes(String(booking.payment_status ?? ""));
}

/** Where a booking stands today, in words a person would use. */
export function bookingStage(booking: StageInput, today = ghanaToday(), now = Date.now()): BookingStage {
  const status = String(booking.status ?? "");
  const payment = String(booking.payment_status ?? "");
  const start = String(booking.start_date ?? "");
  const end = String(booking.end_date ?? "");
  if (payment === "refunded" || status === "refunded") return "refunded";
  if (status === "rejected") return "rejected";
  if (status === "cancelled") return everPaid(booking) ? "cancelled" : "unfinished";
  if (status === "pending") {
    if (payment === "paid") return "paid_unconfirmed";
    const hold = booking.hold_expires_at ? Date.parse(booking.hold_expires_at) : NaN;
    return Number.isFinite(hold) && hold > now ? "paying" : "unfinished";
  }
  if (status === "awaiting_host") return "awaiting_host";
  if (status === "completed" || (end && end < today)) return "finished";
  if (start > today) return "upcoming";
  if (start === today) return "starts_today";
  if (end === today) return "returns_today";
  return "on_trip";
}

/** Whole days between pick-up and return (a 21 to 22 Nov hire is one day). */
export function tripDays(start?: string | null, end?: string | null) {
  if (!start || !end) return 0;
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(days) ? Math.max(days, 0) : 0;
}

export function daysLabel(days: number) {
  return `${days} day${days === 1 ? "" : "s"}`;
}

/** "Tue 24 Nov 2026" */
export function formatDay(isoDate?: string | null, withYear = true) {
  if (!isoDate) return "Not set";
  const date = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "Not set";
  const parts = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return [part("weekday"), part("day"), part("month"), withYear ? part("year") : ""].filter(Boolean).join(" ");
}

/** "Tue 24 Nov to Thu 26 Nov 2026" */
export function formatTripRange(start?: string | null, end?: string | null) {
  if (!start || !end) return "Dates not set";
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${formatDay(start, !sameYear)} to ${formatDay(end)}`;
}

/** "23 Nov 2026, 15:45 GMT" */
export function formatMoment(value?: string | null) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return `${date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  })} GMT`;
}

export function cedis(value: number | string | null | undefined) {
  return `GH₵${Number(value ?? 0).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function bookingCode(id: string) {
  return String(id).slice(0, 8).toUpperCase();
}

type AreaInput = {
  trip_use_city?: string | null;
  trip_use_region?: string | null;
  trip_use_address?: string | null;
  trip_outside_accra?: boolean | null;
  trip_outside_listing_region?: boolean | null;
};

/** Where the renter said the car will be used. Bookings recorded by an admin may not say. */
export function tripArea(booking: AreaInput) {
  const place = [booking.trip_use_city, booking.trip_use_region].map((part) => String(part ?? "").trim()).filter(Boolean);
  const outside = Boolean(booking.trip_outside_accra);
  const known = place.length > 0;
  const label = known ? place.join(", ") : outside ? "Outside Accra" : "Area not given";
  return { label, known, outside, outsideRegion: Boolean(booking.trip_outside_listing_region) };
}

type ChainInput = StageInput & { id: string; renter_id?: string | null; car_id?: string | null };

function isLiveTrip(booking: ChainInput) {
  return everPaid(booking) && booking.payment_status !== "refunded" && ["confirmed", "completed"].includes(String(booking.status ?? ""));
}

export type ExtensionLink = { extends?: string; extendedBy?: string };

/**
 * A renter who keeps the same car for another day gets a second booking that
 * starts the day the first one ends. The car does not come back in between, so
 * those two are one trip: no return on the first one's last day, no pick-up on
 * the second one's first day.
 */
export function findExtensions(bookings: ChainInput[]) {
  const links = new Map<string, ExtensionLink>();
  const byRenterAndCar = new Map<string, ChainInput[]>();
  bookings.filter(isLiveTrip).forEach((booking) => {
    const key = `${booking.renter_id}|${booking.car_id}`;
    byRenterAndCar.set(key, [...(byRenterAndCar.get(key) ?? []), booking]);
  });
  byRenterAndCar.forEach((group) => {
    group.forEach((booking) => {
      const next = group.find((other) => other.id !== booking.id && other.start_date === booking.end_date);
      if (!next) return;
      links.set(booking.id, { ...links.get(booking.id), extendedBy: next.id });
      links.set(next.id, { ...links.get(next.id), extends: booking.id });
    });
  });
  return links;
}

/** The stage once extensions are taken into account. */
export function stageWithExtension(stage: BookingStage, link?: ExtensionLink): BookingStage {
  if (stage === "returns_today" && link?.extendedBy) return "finished";
  if (stage === "starts_today" && link?.extends) return "on_trip";
  return stage;
}

/** "Paystack" for money taken in the app; the method for one recorded by an admin. */
export function paymentLabel(booking: { payment_provider?: string | null; payment_status?: string | null }) {
  if (!everPaid(booking)) return "Not paid";
  return isOfflinePayment(booking.payment_provider) ? `${offlineMethodLabel(booking.payment_provider)} (outside the app)` : "Paystack";
}

/** Why a booking ended without a trip, in words. */
export function endReason(reason?: string | null) {
  const value = String(reason ?? "").trim();
  if (!value) return null;
  return CHECKOUT_REASONS[value] ?? value;
}
