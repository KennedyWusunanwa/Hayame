// The Hayame service fee a renter pays, with the payment processor's charge
// added on top automatically.
//
// The admin sets ONE number: the percentage of the rental Hayame keeps. Paystack
// then takes its cut (1.95% in Ghana) of the WHOLE payment: the rental, the
// insurance, delivery, any surcharge, the refundable deposit, and the service
// fee itself. Without this, Hayame paid that cut out of its own fee and could
// lose money on a booking (it did: GHS 20 fee, GHS 39.39 Paystack charge).
//
// So the fee charged is worked out backwards: the amount that, after Paystack
// has taken its percentage of everything, leaves Hayame exactly its share.
//
//   fee = (hayameShare + rate x everythingElse) / (1 - rate)
//
// This file has no server-only imports on purpose: the website's booking
// widget, the checkout routes and the webhook must all get the SAME pesewa.

/** Paystack's charge on a payment in Ghana, in percent. Override with PAYMENT_FEE_PERCENT. */
export const DEFAULT_PAYMENT_FEE_PERCENT = 1.95;

/** The processor's percentage in force. 0 switches the top-up off (SERVICE_FEE_COVERS_PAYMENT_COST=false). */
export function paymentFeePercent() {
  if (String(process.env.SERVICE_FEE_COVERS_PAYMENT_COST ?? "").toLowerCase() === "false") return 0;
  const raw = Number(process.env.PAYMENT_FEE_PERCENT ?? DEFAULT_PAYMENT_FEE_PERCENT);
  return Number.isFinite(raw) && raw >= 0 && raw < 20 ? raw : DEFAULT_PAYMENT_FEE_PERCENT;
}

/**
 * The service fee to charge, in cedis.
 *
 * @param hayameShare   What Hayame is meant to keep: rental x the platform fee percentage.
 * @param otherCharges  Everything else in the payment: rental + insurance + delivery +
 *                      outside-region surcharge + deposit (NOT the service fee).
 * @param ratePercent   The processor's percentage. Pass it in on the client; the server uses paymentFeePercent().
 */
export function serviceFeeWithPaymentCost(hayameShare: number, otherCharges: number, ratePercent: number) {
  const share = Math.max(Number(hayameShare) || 0, 0);
  const others = Math.max(Number(otherCharges) || 0, 0);
  const rate = Math.max(Number(ratePercent) || 0, 0) / 100;
  if (rate <= 0 || rate >= 0.5) return share;
  const fee = (share + rate * others) / (1 - rate);
  // Up to the next pesewa, so rounding never leaves Hayame short. The tiny
  // subtraction stops 12.3400000001 becoming 12.35.
  return Math.ceil(fee * 100 - 1e-6) / 100;
}

/**
 * One number old app versions can multiply the rental by to get close to the
 * real fee. They only know "fee = rental x percent", so this folds the
 * processor's cut of the rental and the fee into the percentage. It cannot
 * include the cut of the deposit and extras; newer apps use the exact formula.
 */
export function effectiveFeePercentForOlderApps(platformFeePercent: number, ratePercent: number) {
  const rate = Math.max(Number(ratePercent) || 0, 0) / 100;
  const base = Math.max(Number(platformFeePercent) || 0, 0);
  if (rate <= 0 || rate >= 0.5) return base;
  return Math.round(((base + rate * 100) / (1 - rate)) * 100) / 100;
}

/**
 * Checkouts started before this change were quoted the old fee. Until this
 * moment a payment of exactly that older amount is still honoured, so nobody
 * who was mid-payment during the switch is refused. After it, only the new
 * amount is accepted.
 */
const OLD_FEE_HONOURED_UNTIL = Date.parse("2026-11-19T00:00:00Z");
export function oldFeeStillHonoured(now = Date.now()) {
  return now < OLD_FEE_HONOURED_UNTIL;
}
