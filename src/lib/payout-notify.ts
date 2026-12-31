import "server-only";
import {
  buildAdminHandoverConfirmedEmail,
  buildAdminPayoutFailedEmail,
  buildHostHandoverConfirmedEmail,
  buildPayoutSentEmail,
  sendAdminNotificationSafe,
  sendEmailSafe,
} from "@/lib/email";
import type { HandoverRow } from "@/lib/handover";
import {
  AWAITING_PAYSTACK_CODE,
  PAYOUTS_TABLE,
  PAYOUT_ITEMS_TABLE,
  closePayout,
  finalizePaystackTransfer,
  getPayoutMethod,
  hayameFleetHostIds,
  hostShare,
  lookUpPaystackTransfer,
  type BookingMoney,
} from "@/lib/payouts";
import { bookingMoneyBreakdown } from "@/lib/booking-money";
import { sendPushNotificationsToUsers } from "@/lib/push";

// Who is told what, when money is released or moves. Every function here is
// best effort: a failed email or push never undoes the step that caused it.

function cedis(value: number) {
  return `GH₵${Number(value || 0).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

async function emailOf(db: any, userId: string): Promise<string | null> {
  try {
    const { data } = await db.auth.admin.getUserById(userId);
    return data?.user?.email ?? null;
  } catch {
    return null;
  }
}

/**
 * The renter has the car: the office is told there is a payout to approve, and
 * the host is told their money is on its way to approval.
 */
export async function announceHandover(
  db: any,
  params: {
    booking: BookingMoney & { renter_id?: string | null };
    handover: HandoverRow;
  },
) {
  const { booking, handover } = params;
  try {
    const { data: car } = await db.from("cars").select("id,title,owner_id").eq("id", booking.car_id).maybeSingle();
    const hostId: string | null = car?.owner_id ?? null;
    const carTitle: string = car?.title ?? "car";
    const ids = [booking.renter_id, hostId].filter(Boolean) as string[];
    const { data: people } = ids.length ? await db.from("profiles").select("id,full_name").in("id", ids) : { data: [] };
    const nameOf = (id?: string | null) => (people ?? []).find((person: any) => person.id === id)?.full_name?.trim() || "A renter";
    const renterName = nameOf(booking.renter_id);
    const hostName = hostId ? nameOf(hostId).replace("A renter", "The host") : "The host";

    const hayameOwned = hostId ? (await hayameFleetHostIds(db, [hostId])).has(hostId) : false;
    const amount = hostShare(booking).net;
    const method = hostId && !hayameOwned ? (await getPayoutMethod(db, hostId).catch(() => ({ row: null, available: false }))).row : null;
    const money = await bookingMoneyBreakdown(booking, { hayameOwned }).catch(() => null);

    await sendAdminNotificationSafe({
      template: buildAdminHandoverConfirmedEmail({
        bookingId: booking.id,
        renterName,
        hostName,
        carTitle,
        startDate: booking.start_date,
        endDate: booking.end_date,
        amount,
        confirmedBy: handover.confirmed_by === "admin" ? "admin" : "renter",
        // The office sends the money by hand, so it sees the full account number.
        payoutAccount: method
          ? `${method.provider_name} ${method.account_number}, ${method.account_name}${method.name_verified ? "" : " (name not verified)"}`
          : null,
        hayameOwned,
        money,
      }),
      idempotencyKey: `handover:${booking.id}:office`,
    });

    if (!hostId || hayameOwned || amount <= 0) return;
    const hostEmail = await emailOf(db, hostId);
    if (hostEmail) {
      const mail = buildHostHandoverConfirmedEmail({ hostName: nameOf(hostId), renterName, carTitle, amount, hasPayoutAccount: Boolean(method) });
      await sendEmailSafe({ to: hostEmail, subject: mail.subject, html: mail.html, text: mail.text, idempotencyKey: `handover:${booking.id}:host` });
    }
    await sendPushNotificationsToUsers({
      adminClient: db,
      userIds: [hostId],
      title: "The renter has your car",
      body: `${renterName} confirmed pick-up of your ${carTitle}. Your ${cedis(amount)} is being approved.`,
      collapseId: `booking:${booking.id}:handover`,
      preferenceKey: "booking_updates",
      notificationCategory: "booking_updates",
      data: { type: "booking_status", bookingId: booking.id, carId: booking.car_id, status: "car_received" },
    }).catch((error) => console.error("[handover] host push failed", error));
  } catch (error) {
    console.error("[handover] could not announce the confirmation", error);
  }
}

/** Tells the host their money has arrived, or the office that a payout failed. */
export async function announcePayoutOutcome(db: any, payout: any, outcome: "paid" | "failed" | "reversed", reason?: string | null) {
  try {
    const hostId = String(payout.host_id ?? "");
    const { data: profile } = await db.from("profiles").select("full_name").eq("id", hostId).maybeSingle();
    const amount = Number(payout.amount ?? 0);
    if (outcome === "paid") {
      const { count } = await db.from(PAYOUT_ITEMS_TABLE).select("booking_id", { count: "exact", head: true }).eq("payout_id", payout.id);
      const email = await emailOf(db, hostId);
      if (email) {
        const mail = buildPayoutSentEmail({
          hostName: profile?.full_name,
          amount,
          providerName: payout.provider_name ?? "your account",
          accountLast4: String(payout.account_number ?? "").slice(-4),
          reference: payout.external_reference || payout.reference,
          tripCount: Math.max(Number(count ?? 1), 1),
        });
        await sendEmailSafe({ to: email, subject: mail.subject, html: mail.html, text: mail.text, idempotencyKey: `payout:${payout.id}:paid` });
      }
      await sendPushNotificationsToUsers({
        adminClient: db,
        userIds: [hostId],
        title: "You have been paid",
        body: `${cedis(amount)} has been sent to ${payout.provider_name ?? "your account"} ending ${String(payout.account_number ?? "").slice(-4)}.`,
        collapseId: `payout:${payout.id}`,
        preferenceKey: "booking_updates",
        notificationCategory: "booking_updates",
        data: { type: "payout", payoutId: String(payout.id), status: "paid" },
      }).catch((error) => console.error("[payouts] paid push failed", error));
      return;
    }
    await sendAdminNotificationSafe({
      template: buildAdminPayoutFailedEmail({
        hostName: profile?.full_name ?? `Host ${hostId.slice(0, 8).toUpperCase()}`,
        amount,
        reference: String(payout.reference ?? ""),
        reason: reason?.trim() || "Paystack gave no reason.",
        outcome,
      }),
      idempotencyKey: `payout:${payout.id}:${outcome}`,
    });
  } catch (error) {
    console.error("[payouts] could not announce the payout outcome", error);
  }
}

/**
 * Applies what Paystack says about a transfer to our record and tells the
 * people concerned. Used by the webhook and by the admin's "check" button, so
 * a webhook that never arrives cannot leave a payout stuck. Returns the
 * outcome applied, or null when nothing changed.
 */
export async function settlePaystackPayout(
  db: any,
  payoutId: string,
  paystackStatus: string,
  reason?: string | null,
): Promise<"paid" | "failed" | "reversed" | null> {
  const status = paystackStatus.toLowerCase();
  const outcome = status === "success" ? "paid" : status === "failed" || status === "abandoned" || status === "blocked" || status === "rejected" ? "failed" : status === "reversed" ? "reversed" : null;
  if (!outcome) return null;
  const explained = outcome === "paid" ? undefined : (reason?.trim() || (status === "abandoned" ? "The Paystack code was not entered in time, so Paystack dropped the transfer." : "Paystack reported that the transfer did not complete.")).slice(0, 300);
  // closePayout only acts on a payout still in the expected state, so a repeated call does nothing.
  const updated = await closePayout(db, payoutId, outcome, explained);
  if (!updated) return null;
  await announcePayoutOutcome(db, updated, outcome, explained);
  return outcome;
}

export type PayoutCheckResult = { ok: true; outcome: "paid" | "failed" | "reversed" | "waiting" } | { ok: false; reason: string };

/** Enters the code Paystack sent to the business owner, which lets a held transfer go. */
export async function submitPaystackCode(db: any, payoutId: string, code: string): Promise<PayoutCheckResult> {
  const otp = code.replace(/\s+/g, "");
  if (!/^\d{4,8}$/.test(otp)) return { ok: false, reason: "Enter the code exactly as Paystack sent it." };
  const { data: payout } = await db.from(PAYOUTS_TABLE).select("*").eq("id", payoutId).maybeSingle();
  if (!payout || payout.channel !== "paystack" || payout.status !== "processing" || !payout.paystack_transfer_code) {
    return { ok: false, reason: "That payout is not waiting for a code." };
  }
  let result: { status: string };
  try {
    result = await finalizePaystackTransfer(String(payout.paystack_transfer_code), otp);
  } catch (error: any) {
    return { ok: false, reason: `Paystack did not accept the code: ${String(error?.message ?? "unknown error")}` };
  }
  await db.from(PAYOUTS_TABLE).update({ failure_reason: null, updated_at: new Date().toISOString() }).eq("id", payoutId).eq("failure_reason", AWAITING_PAYSTACK_CODE);
  const outcome = await settlePaystackPayout(db, payoutId, result.status);
  return { ok: true, outcome: outcome ?? "waiting" };
}

/** Asks Paystack where a payout stands and updates our record to match. */
export async function checkPaystackPayout(db: any, payoutId: string): Promise<PayoutCheckResult> {
  const { data: payout } = await db.from(PAYOUTS_TABLE).select("id,channel,status,reference").eq("id", payoutId).maybeSingle();
  if (!payout || payout.channel !== "paystack") return { ok: false, reason: "That payout was not sent through Paystack." };
  if (payout.status !== "processing") return { ok: true, outcome: payout.status === "paid" ? "paid" : payout.status === "reversed" ? "reversed" : "failed" };
  let transfer: { status: string; reason: string };
  try {
    transfer = await lookUpPaystackTransfer(String(payout.reference));
  } catch (error: any) {
    return { ok: false, reason: `Paystack could not be asked: ${String(error?.message ?? "unknown error")}` };
  }
  const outcome = await settlePaystackPayout(db, payoutId, transfer.status, transfer.reason);
  return { ok: true, outcome: outcome ?? "waiting" };
}
