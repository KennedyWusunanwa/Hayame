import "server-only";

// Handover: the record that the renter has received the car.
//
// Hayame holds what the renter paid. The host's share is released for approval
// when one of these is true:
//   * the renter confirmed in the app or on the website that they have the car;
//   * the office confirmed it for them (after a call, with a note saying so);
//   * the trip is over (the renter plainly had the car), as a safety net.
// An admin then approves the payment and it is sent to the host.
//
// Nothing here moves money. It only records the confirmation.

export const HANDOVER_TABLE = "booking_handovers";

export type HandoverRow = {
  booking_id: string;
  renter_id: string | null;
  reminded_at: string | null;
  office_chased_at: string | null;
  confirmed_at: string | null;
  confirmed_by: "renter" | "admin" | null;
  confirmed_by_name: string | null;
  note: string | null;
};

const HANDOVER_COLUMNS = "booking_id,renter_id,reminded_at,office_chased_at,confirmed_at,confirmed_by,confirmed_by_name,note";

/** True when db/patch_booking_handovers.sql has not been run yet. */
export function isMissingHandoverTable(error: any) {
  const code = String(error?.code ?? "");
  const message = String(error?.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    (message.includes("booking_handovers") && (message.includes("does not exist") || message.includes("could not find")))
  );
}

/** Ghana keeps GMT all year, so the UTC date is the date in Accra. */
export function ghanaDate(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export type HandoverLookup = {
  /** False until the SQL patch has been run: every caller then behaves as before. */
  available: boolean;
  byBooking: Map<string, HandoverRow>;
};

/** Handover records for these bookings. Never throws for a missing table. */
export async function getHandovers(db: any, bookingIds: string[]): Promise<HandoverLookup> {
  const byBooking = new Map<string, HandoverRow>();
  const ids = [...new Set(bookingIds.filter(Boolean))];
  if (ids.length === 0) {
    // Still find out whether the table exists, so screens can hide the feature.
    const { error } = await db.from(HANDOVER_TABLE).select("booking_id").limit(1);
    return { available: !error, byBooking };
  }
  for (let index = 0; index < ids.length; index += 150) {
    const { data, error } = await db.from(HANDOVER_TABLE).select(HANDOVER_COLUMNS).in("booking_id", ids.slice(index, index + 150));
    if (error) {
      if (isMissingHandoverTable(error)) return { available: false, byBooking: new Map() };
      throw error;
    }
    for (const row of (data ?? []) as HandoverRow[]) byBooking.set(row.booking_id, row);
  }
  return { available: true, byBooking };
}

type HandoverBooking = {
  status?: string | null;
  payment_status?: string | null;
  start_date?: string | null;
  end_date?: string | null;
};

/**
 * Whether this booking can be confirmed as received today. A renter can only
 * do it from pick-up day; the office can do it for any paid, accepted trip
 * whose pick-up day has come.
 */
export function handoverEligibility(booking: HandoverBooking, today = ghanaDate()): { ok: true } | { ok: false; reason: string } {
  const status = String(booking.status ?? "");
  if (String(booking.payment_status ?? "") !== "paid") {
    return { ok: false, reason: "This booking has not been paid for." };
  }
  if (status === "awaiting_host") {
    return { ok: false, reason: "The host has not accepted this booking yet." };
  }
  if (status !== "confirmed" && status !== "completed") {
    return { ok: false, reason: "This booking is not active." };
  }
  const start = String(booking.start_date ?? "").slice(0, 10);
  if (!start || start > today) {
    return { ok: false, reason: "You can confirm this on the day your trip starts, once you have the car." };
  }
  return { ok: true };
}

export type ConfirmHandoverResult =
  | { ok: true; row: HandoverRow; already: boolean }
  | { ok: false; reason: string; unavailable?: boolean };

/**
 * Records that the car has been received. Safe to call twice: the first
 * confirmation stands and `already` is true on every later call.
 */
export async function confirmHandover(
  db: any,
  params: {
    booking: HandoverBooking & { id: string; renter_id?: string | null };
    by: "renter" | "admin";
    byName: string;
    note?: string | null;
    ip?: string | null;
    userAgent?: string | null;
  },
): Promise<ConfirmHandoverResult> {
  const eligible = handoverEligibility(params.booking);
  if (!eligible.ok) return { ok: false, reason: eligible.reason };

  const now = new Date().toISOString();
  const values = {
    renter_id: params.booking.renter_id ?? null,
    confirmed_at: now,
    confirmed_by: params.by,
    confirmed_by_name: params.byName.slice(0, 120),
    note: String(params.note ?? "").trim().slice(0, 500) || null,
    ip: params.ip ?? null,
    user_agent: params.userAgent ?? null,
    updated_at: now,
  };

  const inserted = await db.from(HANDOVER_TABLE).insert({ booking_id: params.booking.id, ...values }).select(HANDOVER_COLUMNS).maybeSingle();
  if (!inserted.error && inserted.data) return { ok: true, row: inserted.data as HandoverRow, already: false };
  if (inserted.error && isMissingHandoverTable(inserted.error)) {
    return { ok: false, unavailable: true, reason: "Pick-up confirmation is not switched on yet." };
  }
  if (inserted.error && String(inserted.error.code) !== "23505") throw inserted.error;

  // A row exists already (a reminder was sent, or it is confirmed). Only an
  // unconfirmed row is filled in, so a second press changes nothing.
  const updated = await db
    .from(HANDOVER_TABLE)
    .update(values)
    .eq("booking_id", params.booking.id)
    .is("confirmed_at", null)
    .select(HANDOVER_COLUMNS)
    .maybeSingle();
  if (updated.error) throw updated.error;
  if (updated.data) return { ok: true, row: updated.data as HandoverRow, already: false };

  const existing = await db.from(HANDOVER_TABLE).select(HANDOVER_COLUMNS).eq("booking_id", params.booking.id).maybeSingle();
  if (existing.error) throw existing.error;
  if (!existing.data?.confirmed_at) return { ok: false, reason: "Couldn't save your confirmation. Please try again." };
  return { ok: true, row: existing.data as HandoverRow, already: true };
}
