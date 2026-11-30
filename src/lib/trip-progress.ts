// How far along a trip is, in words and as a fraction. Used by the home page
// widget and the bookings pages, for renters and hosts alike.
//
// A booking's dates are whole days: the trip starts on `start_date` and the car
// is due back on `end_date` (the return morning). Times are worked out in the
// visitor's own time zone, which for nearly every visitor is Ghana's.

export type TripDates = {
  status?: string | null;
  payment_status?: string | null;
  start_date: string;
  end_date: string;
};

/**
 * out:      the renter has the car and it is not yet the return day
 * due:      it is the return day and the trip has not been closed yet
 * upcoming: paid and accepted, not started
 * other:    anything else (unpaid, awaiting the host, finished, cancelled)
 */
export type TripState = "out" | "due" | "upcoming" | "other";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

function startOfDay(isoDate: string) {
  const [year, month, day] = String(isoDate).slice(0, 10).split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function tripState(trip: TripDates, now = new Date()): TripState {
  if (String(trip.status ?? "") !== "confirmed" || String(trip.payment_status ?? "") !== "paid") return "other";
  const start = startOfDay(trip.start_date).getTime();
  const end = startOfDay(trip.end_date).getTime();
  const time = now.getTime();
  if (time < start) return "upcoming";
  if (time < end) return "out";
  // The return day itself: still the renter's car until it is handed back.
  if (time < end + DAY_MS) return "due";
  return "other";
}

/** True while the car is with the renter (including the return day). */
export function isOutNow(trip: TripDates, now = new Date()) {
  const state = tripState(trip, now);
  return state === "out" || state === "due";
}

/** 0 at pick-up, 1 when the car is due back. */
export function tripProgress(trip: TripDates, now = new Date()) {
  const start = startOfDay(trip.start_date).getTime();
  const end = startOfDay(trip.end_date).getTime();
  if (!(end > start)) return 1;
  return Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)));
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** "3 days left", "2 days 5 hours left", "5 hours left", "Due back today". */
export function timeLeftLabel(trip: TripDates, now = new Date()) {
  const left = startOfDay(trip.end_date).getTime() - now.getTime();
  if (left <= 0) return "Due back today";
  if (left < HOUR_MS) return "Less than an hour left";
  const days = Math.floor(left / DAY_MS);
  const hours = Math.floor((left - days * DAY_MS) / HOUR_MS);
  if (days === 0) return `${plural(hours, "hour")} left`;
  if (days < 3 && hours > 0) return `${plural(days, "day")} ${plural(hours, "hour")} left`;
  return `${plural(days, "day")} left`;
}

/** "today", "tomorrow", "in 3 days": how long until pick-up. */
export function timeUntilLabel(trip: TripDates, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = Math.round((startOfDay(trip.start_date).getTime() - today) / DAY_MS);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

// Spelled out here, not left to the browser: browsers disagree on whether the
// short form has a comma.
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Thu, 26 Nov", with the year only when it is not this year. */
export function dayLabel(isoDate?: string | null, now = new Date()) {
  if (!isoDate) return "N/A";
  const date = startOfDay(isoDate);
  if (Number.isNaN(date.getTime())) return String(isoDate);
  const label = `${WEEKDAYS[date.getDay()].slice(0, 3)}, ${date.getDate()} ${MONTHS[date.getMonth()].slice(0, 3)}`;
  return date.getFullYear() === now.getFullYear() ? label : `${label} ${date.getFullYear()}`;
}

/** "Thursday 26 November 2026": for places where there is room to spell it out. */
export function longDayLabel(isoDate?: string | null) {
  if (!isoDate) return "N/A";
  const date = startOfDay(isoDate);
  if (Number.isNaN(date.getTime())) return String(isoDate);
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** "Thu, 26 Nov to Tue, 1 Dec". */
export function rangeLabel(start?: string | null, end?: string | null, now = new Date()) {
  return `${dayLabel(start, now)} to ${dayLabel(end, now)}`;
}

/** Whether the visitor has left trip progress switched on (it is on unless they turned it off). */
export const TRIP_PROGRESS_PREF_KEY = "hayame.showTripProgress";
export const TRIP_PROGRESS_SEEN_KEY = "hayame.tripProgressSeen";

export function tripProgressEnabled() {
  try {
    return window.localStorage.getItem(TRIP_PROGRESS_PREF_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setTripProgressEnabled(enabled: boolean) {
  try {
    if (enabled) window.localStorage.removeItem(TRIP_PROGRESS_PREF_KEY);
    else window.localStorage.setItem(TRIP_PROGRESS_PREF_KEY, "off");
    window.dispatchEvent(new Event("hayame:trip-progress-pref"));
  } catch {
    // Private browsing without storage: the widget simply stays on.
  }
}
