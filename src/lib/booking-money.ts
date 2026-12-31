import "server-only";
import { hostShare, paystackFeeEstimate, round2, type BookingMoney } from "@/lib/payouts";
import { verifyPaystackTransaction } from "@/lib/paystack";

// Where a booking's money goes, for the office's payout and deposit alerts:
// what the renter paid and from where, what Paystack took, what the host is
// owed, the deposit held, and what Hayame keeps.

export type MoneyBreakdown = {
  collected: number;
  paystackFee: number;
  /** False when Paystack could not be asked and the fee is our 1.95% estimate. */
  feeIsExact: boolean;
  hostAmount: number;
  deposit: number;
  hayameKeeps: number;
  /** "MTN MoMo 0556356832", "Visa card ending 4303", or null when unknown. */
  payer: string | null;
  /** True when the renter paid from a mobile money wallet (refund straight to it). */
  payerIsMobileMoney: boolean;
};

function payerLabel(data: any): { label: string | null; momo: boolean } {
  const auth = data?.authorization ?? {};
  const channel = String(data?.channel ?? auth.channel ?? "").toLowerCase();
  if (channel === "mobile_money") {
    const network = String(auth.bank ?? auth.brand ?? "Mobile money").trim();
    const number = String(auth.mobile_money_number ?? "").trim();
    return { label: number ? `${network} MoMo ${number}` : `${network} MoMo`, momo: Boolean(number) };
  }
  if (channel === "card" || channel === "apple_pay") {
    const brand = String(auth.brand ?? auth.card_type ?? "Card").trim();
    const last4 = String(auth.last4 ?? "").trim();
    const via = channel === "apple_pay" ? " (Apple Pay)" : "";
    return { label: `${brand.charAt(0).toUpperCase()}${brand.slice(1)} card${last4 ? ` ending ${last4}` : ""}${via}`, momo: false };
  }
  if (channel === "bank" || channel === "bank_transfer") {
    const bank = String(auth.bank ?? "").trim();
    return { label: bank ? `Bank transfer from ${bank}` : "Bank transfer", momo: false };
  }
  return { label: channel ? channel.replace(/_/g, " ") : null, momo: false };
}

export async function bookingMoneyBreakdown(booking: BookingMoney, options: { hayameOwned?: boolean } = {}): Promise<MoneyBreakdown> {
  const collected = round2(Number(booking.total_price ?? 0));
  const deposit = round2(Math.max(Number(booking.deposit_amount ?? 0), 0));
  const hostAmount = options.hayameOwned ? 0 : hostShare(booking).net;
  const provider = String(booking.payment_provider ?? "paystack").trim().toLowerCase();

  let paystackFee = paystackFeeEstimate(booking, collected);
  let feeIsExact = provider !== "paystack" && provider !== "";
  let payer: string | null = feeIsExact ? `Paid outside the app (${provider.replace(/_/g, " ")})` : null;
  let payerIsMobileMoney = false;

  if (!feeIsExact && booking.payment_reference) {
    try {
      const data = await verifyPaystackTransaction(booking.payment_reference);
      if (Number.isFinite(Number(data?.fees))) {
        paystackFee = round2(Number(data.fees) / 100);
        feeIsExact = true;
      }
      const who = payerLabel(data);
      payer = who.label;
      payerIsMobileMoney = who.momo;
    } catch (error) {
      console.error("[booking-money] Paystack lookup failed", error);
    }
  }

  return {
    collected,
    paystackFee,
    feeIsExact,
    hostAmount,
    deposit,
    hayameKeeps: round2(collected - paystackFee - hostAmount - deposit),
    payer,
    payerIsMobileMoney,
  };
}
