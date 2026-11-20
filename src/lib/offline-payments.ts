/**
 * Bookings paid outside the app (for example by bank transfer to Hayame's account) and
 * recorded by an admin. They are stored as normal paid bookings with
 * `payment_provider` other than "paystack", so they count in the dashboard,
 * accounting and host earnings like any other booking.
 *
 * The app has no "amount paid" column, so a part payment is written into the
 * booking's `payment_reference`, in this form:
 *
 *   "BANK-GCB 4370ecbf | paid GHS 3600 of 6000 | balance GHS 2400"
 *
 * When the balance arrives, update the reference to "paid GHS 6000 of 6000".
 * A reference without "paid GHS X of Y" means the booking was paid in full.
 */

export function isOfflinePayment(provider: string | null | undefined) {
  const value = String(provider ?? "").trim().toLowerCase();
  return value !== "" && value !== "paystack";
}

/** How much of an offline booking's total has been received, and how much is still owed. */
export function offlinePaymentProgress(reference: string | null | undefined, total: number) {
  const match = String(reference ?? "").match(/paid\s+GHS\s*([\d,.]+)\s+of\s+([\d,.]+)/i);
  const amount = (raw: string) => Number(raw.replace(/,/g, ""));
  const fullTotal = Number.isFinite(total) ? total : 0;
  if (!match) return { received: fullTotal, owed: 0 };
  const received = Math.min(amount(match[1]), fullTotal);
  return { received, owed: Math.max(0, Math.round((fullTotal - received) * 100) / 100) };
}

/** "Bank transfer" from "bank_transfer". */
export function offlineMethodLabel(provider: string | null | undefined) {
  const value = String(provider ?? "").trim().replace(/_/g, " ");
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : "Outside the app";
}
