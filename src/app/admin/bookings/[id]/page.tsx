import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, MessageCircle, Phone } from "lucide-react";
import { AdminNotice } from "@/components/admin/admin-notice";
import { BookingStagePill } from "@/components/admin/booking-stage-pill";
import { PageHeader, Panel, secondaryButtonClass } from "@/components/admin/admin-ui";
import { logAdminAction } from "@/lib/admin-audit";
import { requireAdmin } from "@/lib/admin-auth";
import {
  bookingCode,
  bookingStage,
  cedis,
  daysLabel,
  endReason,
  everPaid,
  findExtensions,
  formatDay,
  formatMoment,
  formatTripRange,
  ghanaToday,
  paymentLabel,
  stageWithExtension,
  tripArea,
  tripDays,
} from "@/lib/admin-bookings";
import { can } from "@/lib/admin-permissions";
import { resolveCarImage } from "@/lib/car-images";
import { isOfflinePayment, offlineMethodLabel, offlinePaymentProgress } from "@/lib/offline-payments";
import { describePaymentMethod, getPaystackTransaction, isPaystackConfigured, type PaystackTransaction } from "@/lib/paystack-reports";
import { getHandovers } from "@/lib/handover";
import {
  OPEN_DISPUTE_STATUSES,
  PAYOUT_ITEMS_TABLE,
  PAYOUTS_TABLE,
  earningState,
  hostShare,
  isHayameFleetUser,
  paystackFeeEstimate,
  round2,
  type EarningState,
} from "@/lib/payouts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAYOUT_STATE_LABELS: Record<EarningState, string> = {
  paid_out: "Paid to the host",
  in_progress: "Payout in progress",
  ready: "Waiting for approval on the Accounts & payouts page",
  on_hold: "On hold: there is an open dispute",
  upcoming: "Held until the renter confirms they have the car",
};

/** 0553788452 or +233 55 378 8452 to 233553788452, for WhatsApp links. */
function whatsappNumber(phone?: string | null) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length === 10 && digits.startsWith("0")) return `233${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith("233")) return digits;
  return null;
}

async function safely<T>(work: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await work();
  } catch (error) {
    console.error("[admin/bookings] lookup failed", error);
    return fallback;
  }
}

export default async function AdminBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ chat?: string }>;
}) {
  const me = await requireAdmin("bookings.view");
  const { id } = await params;
  const { chat } = await searchParams;
  if (!UUID.test(id)) notFound();

  const db = createSupabaseAdminClient() as any;
  const { data: booking } = await db
    .from("bookings")
    .select("*, cars(*, car_photos(url,created_at))")
    .eq("id", id)
    .order("created_at", { referencedTable: "cars.car_photos", ascending: true })
    .maybeSingle();
  if (!booking) notFound();

  const car = booking.cars ?? null;
  const hostId: string | null = car?.owner_id ?? null;
  const renterId: string = booking.renter_id;
  const canReadChat = can(me.role, "messages.reply");
  const showChat = canReadChat && chat === "1";
  const paidAtPaystack =
    everPaid(booking) && !isOfflinePayment(booking.payment_provider) && Boolean(booking.payment_reference) && isPaystackConfigured();

  const [
    renter,
    host,
    renterAuth,
    hostAuth,
    verification,
    tokens,
    disputes,
    reviews,
    payoutItem,
    handover,
    renterTrips,
    neighbours,
    conversations,
    paystack,
  ] = await Promise.all([
    safely(async () => (await db.from("profiles").select("id,full_name,phone,city,region,created_at").eq("id", renterId).maybeSingle()).data, null),
    hostId ? safely(async () => (await db.from("profiles").select("id,full_name,phone,city,region,created_at,host_level").eq("id", hostId).maybeSingle()).data, null) : null,
    safely(async () => (await db.auth.admin.getUserById(renterId)).data?.user ?? null, null),
    hostId ? safely(async () => (await db.auth.admin.getUserById(hostId)).data?.user ?? null, null) : null,
    safely(async () => (await db.from("renter_verifications").select("status,submitted_at,reviewed_at,reviewed_by,rejection_reason").eq("user_id", renterId).maybeSingle()).data, null),
    safely(async () => ((await db.from("mobile_push_tokens").select("user_id,platform").in("user_id", [renterId, hostId].filter(Boolean))).data ?? []) as { user_id: string; platform: string | null }[], []),
    safely(async () => ((await db.from("disputes").select("id,reason,status,resolution_note,opened_by,created_at,updated_at").eq("booking_id", id).order("created_at")).data ?? []) as any[], []),
    safely(async () => ((await db.from("reviews").select("id,rating,comment,is_hidden,user_id,created_at").eq("booking_id", id).order("created_at")).data ?? []) as any[], []),
    safely(async () => {
      const { data: item, error } = await db.from(PAYOUT_ITEMS_TABLE).select("payout_id,amount").eq("booking_id", id).maybeSingle();
      if (error || !item) return null;
      const { data: payout } = await db
        .from(PAYOUTS_TABLE)
        .select("id,amount,status,channel,reference,provider_name,created_at,paid_at,created_by_name")
        .eq("id", item.payout_id)
        .maybeSingle();
      return payout ? { ...payout, item_amount: Number(item.amount ?? 0) } : null;
    }, null),
    safely(async () => (await getHandovers(db, [id])).byBooking.get(id) ?? null, null),
    safely(
      async () =>
        ((
          await db
            .from("bookings")
            .select("id,car_id,start_date,end_date,status,payment_status,hold_expires_at,total_price,cars(title)")
            .eq("renter_id", renterId)
            .neq("id", id)
            .order("start_date", { ascending: false })
            .limit(12)
        ).data ?? []) as any[],
      [],
    ),
    // The same renter on the same car the day before or after: an extension.
    safely(
      async () =>
        ((
          await db
            .from("bookings")
            .select("id,renter_id,car_id,start_date,end_date,status,payment_status")
            .eq("renter_id", renterId)
            .eq("car_id", booking.car_id)
            .neq("id", id)
            .or(`start_date.eq.${booking.end_date},end_date.eq.${booking.start_date}`)
        ).data ?? []) as any[],
      [],
    ),
    showChat && hostId
      ? safely(async () => {
          // This booking's chat, plus any enquiry between the two not tied to a
          // booking: renters often ask about one of the host's cars and book another.
          const { data } = await db
            .from("conversations")
            .select("id,booking_id,car_id,created_at,cars(title)")
            .eq("user_id", renterId)
            .eq("host_id", hostId)
            .order("created_at");
          const threads = ((data ?? []) as any[]).filter((row) => row.booking_id === id || !row.booking_id);
          return Promise.all(
            threads.map(async (thread) => {
              const { data: messages } = await db
                .from("messages")
                .select("id,sender_id,body,created_at")
                .eq("conversation_id", thread.id)
                .order("created_at")
                .limit(500);
              return { ...thread, messages: (messages ?? []) as any[] };
            }),
          );
        }, [] as any[])
      : ([] as any[]),
    paidAtPaystack
      ? safely<PaystackTransaction | null>(() => getPaystackTransaction(String(booking.payment_reference)), null)
      : null,
  ]);

  if (showChat) {
    await logAdminAction({
      action: "booking_chat_viewed",
      summary: `Read the chat on booking ${bookingCode(id)}`,
      targetType: "booking",
      targetId: id,
      silent: true,
    });
  }

  const today = ghanaToday();
  const extension = findExtensions([booking, ...neighbours]).get(id);
  const tripLinks = findExtensions([booking, ...renterTrips.map((trip) => ({ ...trip, renter_id: renterId }))]);
  const stage = stageWithExtension(bookingStage(booking, today), extension);
  const area = tripArea(booking);
  const days = tripDays(booking.start_date, booking.end_date);
  const renterName = renter?.full_name?.trim() || "Unknown renter";
  const hostName = host?.full_name?.trim() || "Unknown host";
  const hayameCar = isHayameFleetUser(hostAuth);
  const canSeeUsers = can(me.role, "users.view");
  const canSeeMoney = can(me.role, "accounting.view") || can(me.role, "payments.view");
  const hasApp = (userId?: string | null) =>
    tokens.filter((token) => token.user_id === userId).map((token) => (token.platform === "android" ? "Android" : token.platform === "ios" ? "iPhone" : "Phone"));

  // --- Money ---------------------------------------------------------------
  const total = round2(Number(booking.total_price ?? 0));
  const dailyRate = Number(booking.daily_rate ?? car?.daily_price ?? 0);
  const offline = isOfflinePayment(booking.payment_provider);
  const progress = offline ? offlinePaymentProgress(booking.payment_reference, total) : { received: total, owed: 0 };
  const share = hostShare(booking);
  const paystackFee =
    paystack && paystack.status === "success" && paystack.fees !== null
      ? { value: round2(paystack.fees / 100), exact: true }
      : { value: paystackFeeEstimate(booking, total), exact: offline };
  const refunded = booking.payment_status === "refunded" || booking.status === "refunded";
  const earns = everPaid(booking) && !refunded && ["confirmed", "completed"].includes(String(booking.status));
  const openDispute = disputes.some((row) => OPEN_DISPUTE_STATUSES.has(String(row.status ?? "").toLowerCase()));
  const payoutState = earns ? earningState(booking, payoutItem ? { payoutStatus: String(payoutItem.status) } : undefined, openDispute, handover) : null;
  const hayameKeeps = round2(
    Number(booking.platform_fee ?? 0) + share.commission + (hayameCar ? share.gross : 0) - (everPaid(booking) ? paystackFee.value : 0),
  );
  const keepsNote = [
    hayameCar ? "The whole rental and the service fee" : share.commission > 0 ? "Service fee and commission" : "The service fee",
    offline ? null : "less Paystack's charge",
    progress.owed > 0 ? `${cedis(progress.owed)} of it is not in yet` : null,
  ]
    .filter(Boolean)
    .join(", ");

  // --- Timeline, oldest first ---------------------------------------------------
  const timeline = [
    { when: booking.created_at, label: offline ? "Recorded on the dashboard" : "Checkout started" },
    booking.hold_expires_at && !everPaid(booking) ? { when: booking.hold_expires_at, label: "Dates held until" } : null,
    booking.paid_at ? { when: booking.paid_at, label: offline ? `Paid by ${offlineMethodLabel(booking.payment_provider).toLowerCase()}` : "Paid through Paystack" } : null,
    booking.approved_at ? { when: booking.approved_at, label: "Confirmed" } : null,
    booking.rejected_at ? { when: booking.rejected_at, label: stage === "rejected" ? "Declined by the host" : "Cancelled" } : null,
    { when: `${booking.start_date}T00:00:00Z`, label: extension?.extends ? "First day (extension)" : "Pick-up day", dateOnly: true },
    { when: `${booking.end_date}T00:00:00Z`, label: extension?.extendedBy ? "Last day (then extended)" : "Return day", dateOnly: true },
  ]
    .filter((entry): entry is { when: string; label: string; dateOnly?: boolean } => Boolean(entry?.when))
    .sort((a, b) => Date.parse(a.when) - Date.parse(b.when));

  // --- Warnings --------------------------------------------------------------
  const warnings: { title: string; description: string }[] = [];
  if (stage === "paid_unconfirmed")
    warnings.push({ title: "Paid, but the booking was never confirmed", description: "The renter was charged and the booking is still pending. Check the payment on the Payments page and confirm or refund it." });
  if (booking.payment_status === "refund_failed")
    warnings.push({ title: "The refund failed", description: "Send the refund by hand from Paystack, then record it." });
  if (progress.owed > 0)
    warnings.push({ title: `${cedis(progress.owed)} is still owed`, description: `Paid ${cedis(progress.received)} of ${cedis(total)} outside the app. When the rest arrives, change the booking's reference to "paid GHS ${total} of ${total}".` });
  if (openDispute)
    warnings.push({ title: "There is an open dispute", description: "The host payout waits until it is resolved on the Moderation & finance page." });
  if (paystack && paystack.status !== "success")
    warnings.push({ title: `Paystack shows this payment as "${paystack.status}"`, description: "The booking says it was paid. Check it on the Payments page." });

  const hasDelivery = Boolean(booking.delivery_address);
  const reason = endReason(booking.rejection_reason);
  const nameFor = (userId?: string | null) => (userId === renterId ? renterName : userId === hostId ? hostName : "Hayame");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Booking ${bookingCode(id)}`}
        title={car?.title ?? "Booking"}
        description={`${renterName} renting from ${hostName}${hayameCar ? " (Hayame's own car)" : ""}.`}
        actions={
          <Link href="/admin/bookings" className={secondaryButtonClass}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            All bookings
          </Link>
        }
      />

      {warnings.map((warning) => (
        <AdminNotice key={warning.title} tone="error" title={warning.title} description={warning.description} />
      ))}

      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border/80 bg-border/80 shadow-sm xl:grid-cols-4">
        <Headline label="Status">
          <BookingStagePill stage={stage} className="px-3 py-1 text-sm" />
        </Headline>
        <Headline
          label={extension?.extends ? "Starts" : "Pick-up"}
          value={formatDay(booking.start_date)}
          helper={extension?.extends ? "Already with the renter: an extension" : hasDelivery ? "Delivered to the renter" : "Collected from the host"}
        />
        <Headline
          label={extension?.extendedBy ? "Ends" : "Return"}
          value={formatDay(booking.end_date)}
          helper={extension?.extendedBy ? `${daysLabel(days)}, then extended` : daysLabel(days)}
        />
        <Headline label="Total" value={cedis(total)} helper={paymentLabel(booking)} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <Panel title="The trip">
            <Facts>
              <Fact label="Dates">{formatTripRange(booking.start_date, booking.end_date)} ({daysLabel(days)})</Fact>
              {extension?.extends ? (
                <Fact label="Extension of">
                  <Link href={`/admin/bookings/${extension.extends}`} className="font-semibold text-brand hover:underline">
                    Booking {bookingCode(extension.extends)}
                  </Link>{" "}
                  (same renter and car, so the car stays out)
                </Fact>
              ) : null}
              {extension?.extendedBy ? (
                <Fact label="Extended by">
                  <Link href={`/admin/bookings/${extension.extendedBy}`} className="font-semibold text-brand hover:underline">
                    Booking {bookingCode(extension.extendedBy)}
                  </Link>{" "}
                  (the car is not returned on {formatDay(booking.end_date, false)})
                </Fact>
              ) : null}
              <Fact label="Where it is going">
                {area.label}
                {area.known ? area.outside ? <Tag tone="amber">Outside Accra</Tag> : <Tag>Within Accra</Tag> : null}
              </Fact>
              {booking.trip_use_address ? <Fact label="What the renter wrote">{booking.trip_use_address}</Fact> : null}
              {area.known ? <Fact label="Outside the car's region">{area.outsideRegion ? "Yes" : "No"}</Fact> : null}
              <Fact label="Hand-over">
                {hasDelivery ? "Delivered to the renter" : `Renter collects it from the host${car?.city ? ` (car listed in ${[car.city, car.region].filter(Boolean).join(", ")})` : ""}`}
              </Fact>
              {hasDelivery ? <Fact label="Delivery address">{booking.delivery_address}</Fact> : null}
              {booking.delivery_time ? <Fact label="Delivery time">{booking.delivery_time}</Fact> : null}
              {booking.contact_phone ? <Fact label="Phone for the hand-over">{booking.contact_phone}</Fact> : null}
              {booking.delivery_notes ? <Fact label="Notes for the host">{booking.delivery_notes}</Fact> : null}
              {reason ? <Fact label={stage === "rejected" ? "Why the host declined" : "Why it ended"}>{reason}</Fact> : null}
            </Facts>
          </Panel>

          <Panel title="Money" description={refunded ? "This booking was refunded." : undefined}>
            <Facts>
              <MoneyFact label={`Rental (${daysLabel(Number(booking.nights ?? days))} × ${cedis(dailyRate)})`} value={booking.subtotal} />
              {Number(booking.insurance_fee ?? 0) > 0 ? <MoneyFact label="Insurance" value={booking.insurance_fee} /> : null}
              {Number(booking.delivery_fee ?? 0) > 0 ? <MoneyFact label="Delivery" value={booking.delivery_fee} /> : null}
              <MoneyFact label="Outside-Accra charge" value={booking.outside_accra_surcharge} note={area.outside && Number(booking.outside_accra_surcharge ?? 0) === 0 ? "None: the listing has no outside-Accra charge set" : undefined} />
              <MoneyFact label="Service fee (Hayame)" value={booking.platform_fee} />
              {Number(booking.deposit_amount ?? 0) > 0 ? <MoneyFact label="Refundable deposit" value={booking.deposit_amount} /> : null}
              <MoneyFact label="Total" value={total} strong />
            </Facts>

            <SubHeading>Payment</SubHeading>
            <Facts>
              <Fact label="Paid with">
                {!everPaid(booking)
                  ? "Not paid"
                  : offline
                    ? `${offlineMethodLabel(booking.payment_provider)}, recorded by an admin`
                    : paystack
                      ? `${describePaymentMethod(paystack)} via Paystack`
                      : "Paystack"}
              </Fact>
              {paystack?.authorization?.mobile_money_number ? <Fact label="Mobile money number">{paystack.authorization.mobile_money_number}</Fact> : null}
              {offline ? (
                <>
                  <MoneyFact label="Received" value={progress.received} />
                  {progress.owed > 0 ? <MoneyFact label="Still owed" value={progress.owed} strong /> : null}
                </>
              ) : null}
              <Fact label="Paid at">{formatMoment(booking.paid_at ?? paystack?.paid_at)}</Fact>
              {booking.payment_reference ? <Fact label="Payment reference"><span className="break-all font-mono text-xs">{booking.payment_reference}</span></Fact> : null}
              {booking.refund_reference ? <Fact label="Refund reference"><span className="break-all font-mono text-xs">{booking.refund_reference}</span></Fact> : null}
              {everPaid(booking) && !offline ? (
                <MoneyFact label={paystackFee.exact ? "Paystack's charge" : "Paystack's charge (estimate)"} value={paystackFee.value} />
              ) : null}
            </Facts>

            {canSeeMoney && everPaid(booking) && !refunded ? (
              <>
                <SubHeading>Who gets what</SubHeading>
                <Facts>
                  {hayameCar ? (
                    <Fact label="Host">Hayame&apos;s own car: the rental is Hayame revenue, no payout</Fact>
                  ) : (
                    <>
                      <MoneyFact label={`Host earns${share.commission > 0 ? " (after commission)" : ""}`} value={share.net} strong />
                      {share.commission > 0 ? <MoneyFact label="Hayame commission" value={share.commission} /> : null}
                    </>
                  )}
                  <MoneyFact label={paystackFee.exact ? "Hayame keeps" : "Hayame keeps (about)"} value={hayameKeeps} strong note={keepsNote} />
                  {handover?.confirmed_at ? (
                    <Fact label="Car received">
                      {handover.confirmed_by === "admin" ? `Confirmed by ${handover.confirmed_by_name ?? "the office"} for the renter` : "Confirmed by the renter"} on {formatMoment(handover.confirmed_at)}
                      {handover.note ? `. Note: ${handover.note}` : ""}
                    </Fact>
                  ) : earns && !payoutItem ? (
                    <Fact label="Car received">Not confirmed by the renter yet</Fact>
                  ) : null}
                  {!hayameCar && payoutState ? <Fact label="Host payout">{PAYOUT_STATE_LABELS[payoutState]}</Fact> : null}
                  {payoutItem ? (
                    <Fact label="Payout record">
                      {cedis(payoutItem.item_amount)} in payout {String(payoutItem.reference ?? payoutItem.id)} ({payoutItem.status}, {payoutItem.channel}
                      {payoutItem.provider_name ? `, ${payoutItem.provider_name}` : ""}) on {formatMoment(payoutItem.paid_at ?? payoutItem.created_at)}
                    </Fact>
                  ) : null}
                </Facts>
              </>
            ) : null}
          </Panel>

          <Panel title="Timeline">
            <ol className="space-y-3">
              {timeline.map((entry) => (
                <TimelineItem key={`${entry.label}-${entry.when}`} when={entry.when} label={entry.label} dateOnly={entry.dateOnly} />
              ))}
              {booking.updated_at ? <TimelineItem when={booking.updated_at} label="Last change to the booking" muted /> : null}
            </ol>
          </Panel>

          {canReadChat ? (
            <Panel
              title="Chat between renter and host"
              description="Private messages. Opening them is written to the audit log."
              actions={
                showChat ? (
                  <Link href={`/admin/bookings/${id}`} className={secondaryButtonClass}>
                    Hide chat
                  </Link>
                ) : (
                  <Link href={`/admin/bookings/${id}?chat=1`} prefetch={false} className={secondaryButtonClass}>
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    Show chat
                  </Link>
                )
              }
            >
              {showChat ? (
                conversations.every((thread: any) => thread.messages.length === 0) ? (
                  <p className="text-sm text-gray-600">They have not written to each other in the app.</p>
                ) : (
                  <div className="space-y-5">
                    {conversations
                      .filter((thread: any) => thread.messages.length > 0)
                      .map((thread: any) => (
                        <div key={thread.id}>
                          <SubHeading>
                            {thread.booking_id
                              ? "On this booking"
                              : `Before booking, about ${thread.car_id === booking.car_id ? "this car" : `the ${thread.cars?.title ?? "host's other car"}`}`}
                          </SubHeading>
                          <ul className="space-y-2">
                            {thread.messages.map((message: any) => {
                              const fromRenter = message.sender_id === renterId;
                              return (
                                <li key={message.id} className={cn("flex", fromRenter ? "justify-start" : "justify-end")}>
                                  <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 text-sm", fromRenter ? "bg-gray-100 text-gray-900" : "bg-brand/10 text-[#0A2B54]")}>
                                    <p className="text-[11px] font-semibold text-gray-500">
                                      {nameFor(message.sender_id)} · {formatMoment(message.created_at)}
                                    </p>
                                    <p className="mt-0.5 whitespace-pre-wrap break-words">{message.body}</p>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ))}
                  </div>
                )
              ) : (
                <p className="text-sm text-gray-600">Open it to see what they agreed (prices, times, meeting place) before and after booking.</p>
              )}
            </Panel>
          ) : null}

          <Panel title="Reviews and disputes">
            {reviews.length === 0 && disputes.length === 0 ? (
              <p className="text-sm text-gray-600">No reviews or disputes on this booking.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {reviews.map((review) => (
                  <li key={review.id} className="rounded-xl border border-border/80 p-3">
                    <p className="font-semibold text-foreground">
                      Review: {review.rating} of 5 by {nameFor(review.user_id)}
                      {review.is_hidden ? <Tag tone="red">Hidden</Tag> : null}
                    </p>
                    {review.comment ? <p className="mt-1 text-gray-700">{review.comment}</p> : null}
                    <p className="mt-1 text-xs text-gray-500">{formatMoment(review.created_at)}</p>
                  </li>
                ))}
                {disputes.map((dispute) => (
                  <li key={dispute.id} className="rounded-xl border border-red-200 bg-red-50/50 p-3">
                    <p className="font-semibold text-foreground">
                      Dispute opened by {nameFor(dispute.opened_by)} <Tag tone="red">{String(dispute.status ?? "open").replace(/_/g, " ")}</Tag>
                    </p>
                    <p className="mt-1 text-gray-700">{dispute.reason}</p>
                    {dispute.resolution_note ? <p className="mt-1 text-gray-600">Resolution: {dispute.resolution_note}</p> : null}
                    <p className="mt-1 text-xs text-gray-500">{formatMoment(dispute.created_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title={`Other trips by ${renterName}`}
            actions={
              renterTrips.length > 0 ? (
                <Link href={`/admin/bookings?view=all&renter=${renterId}`} className="text-sm font-semibold text-brand hover:underline">
                  See all
                </Link>
              ) : null
            }
          >
            {renterTrips.length === 0 ? (
              <p className="text-sm text-gray-600">This is their first booking.</p>
            ) : (
              <ul className="divide-y divide-border/70">
                {renterTrips.map((trip) => (
                  <li key={trip.id}>
                    <Link href={`/admin/bookings/${trip.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:bg-gray-50">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#0A2B54]">{trip.cars?.title ?? "Car"}</p>
                        <p className="text-xs text-gray-600">
                          {formatTripRange(trip.start_date, trip.end_date)} · {cedis(trip.total_price)}
                        </p>
                      </div>
                      <BookingStagePill stage={stageWithExtension(bookingStage(trip, today), tripLinks.get(trip.id))} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <aside className="min-w-0 space-y-6">
          <PersonCard
            role="Renter"
            name={renterName}
            href={canSeeUsers ? `/admin/users/${renterId}` : null}
            phone={renter?.phone || booking.contact_phone || paystack?.authorization?.mobile_money_number || null}
            phoneNote={!renter?.phone && !booking.contact_phone && paystack?.authorization?.mobile_money_number ? "From the mobile money payment" : undefined}
            email={renterAuth?.email ?? null}
            apps={hasApp(renterId)}
            lines={[
              ["Verification", verification ? `${String(verification.status)}${verification.reviewed_at ? ` on ${formatDay(verification.reviewed_at.slice(0, 10))}` : ""}` : "Not submitted"],
              ["On Hayame since", renter?.created_at ? formatDay(renter.created_at.slice(0, 10)) : "Unknown"],
              ["Last signed in", formatMoment(renterAuth?.last_sign_in_at)],
            ]}
            extra={
              verification ? (
                <Link href={`/admin/verifications?status=${verification.status}&q=${encodeURIComponent(renterName)}`} className="text-sm font-semibold text-brand hover:underline">
                  Open their face and licence check
                </Link>
              ) : null
            }
          />

          <PersonCard
            role={hayameCar ? "Host (Hayame's own car)" : "Host"}
            name={hostName}
            href={canSeeUsers && hostId ? `/admin/users/${hostId}` : null}
            phone={host?.phone ?? null}
            email={hostAuth?.email ?? null}
            apps={hasApp(hostId)}
            lines={[["Based in", [host?.city, host?.region].filter(Boolean).join(", ") || "Not set"]]}
            extra={
              hostId ? (
                <Link href={`/admin/bookings?view=all&host=${hostId}`} className="text-sm font-semibold text-brand hover:underline">
                  All bookings on their cars
                </Link>
              ) : null
            }
          />

          {car ? (
            <section className="overflow-hidden rounded-2xl border border-border/80 bg-white shadow-sm">
              <div className="relative aspect-[16/10] bg-gray-100">
                <Image
                  src={resolveCarImage(car.car_photos?.[0]?.url, { id: car.id, title: car.title, city: car.city, region: car.region, carType: car.car_type })}
                  alt={car.title ?? "Car"}
                  fill
                  sizes="340px"
                  className="object-cover"
                />
              </div>
              <div className="space-y-3 p-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gray-500">Car</p>
                  <p className="mt-1 font-bold text-[#0A2B54]">{car.title}</p>
                </div>
                <dl className="space-y-1.5 text-sm">
                  <SideLine label="Listed in" value={[car.city, car.region].filter(Boolean).join(", ") || "Not set"} />
                  <SideLine label="Price a day" value={cedis(car.daily_price)} />
                  <SideLine label="Outside-Accra charge" value={Number(car.outside_accra_fee ?? 0) > 0 ? cedis(car.outside_accra_fee) : "None set"} />
                  <SideLine label="Delivery" value={car.delivery_available ? `Yes, ${cedis(car.delivery_fee)}` : "No"} />
                  {Number(car.deposit_amount ?? 0) > 0 ? <SideLine label="Deposit" value={cedis(car.deposit_amount)} /> : null}
                </dl>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <Link href={`/admin/cars/${car.id}/preview`} className="text-sm font-semibold text-brand hover:underline">
                    View listing
                  </Link>
                  <Link href={`/admin/bookings?view=all&car=${car.id}`} className="text-sm font-semibold text-brand hover:underline">
                    All bookings on this car
                  </Link>
                </div>
              </div>
            </section>
          ) : null}

          <Panel title="References">
            <dl className="space-y-1.5 text-sm">
              <SideLine label="Booking no." value={bookingCode(id)} />
              <SideLine label="Invoice" value={`INV-${bookingCode(id)}`} />
              <div className="pt-1">
                <dt className="text-gray-500">Full booking ID</dt>
                <dd className="break-all font-mono text-xs text-gray-800">{id}</dd>
              </div>
            </dl>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

function Headline({ label, value, helper, children }: { label: string; value?: string; helper?: string; children?: ReactNode }) {
  return (
    <div className="bg-white p-4 sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gray-500">{label}</p>
      {children ? <div className="mt-2">{children}</div> : <p className="mt-1.5 text-base font-bold text-[#0A2B54] sm:text-lg">{value}</p>}
      {helper ? <p className="mt-0.5 text-xs text-gray-500">{helper}</p> : null}
    </div>
  );
}

function Facts({ children }: { children: ReactNode }) {
  return <dl className="divide-y divide-border/60 text-sm">{children}</dl>;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-2.5 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-4">
      <dt className="text-gray-500">{label}</dt>
      <dd className="min-w-0 text-gray-900">{children}</dd>
    </div>
  );
}

function MoneyFact({ label, value, strong, note }: { label: string; value: number | string | null | undefined; strong?: boolean; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-gray-600">
        {label}
        {note ? <span className="block text-xs text-gray-500">{note}</span> : null}
      </dt>
      <dd className={cn("whitespace-nowrap", strong ? "font-bold text-foreground" : "text-gray-900")}>{cedis(value)}</dd>
    </div>
  );
}

function SubHeading({ children }: { children: ReactNode }) {
  return <p className="mb-1 mt-5 text-xs font-semibold uppercase tracking-[0.14em] text-gray-500">{children}</p>;
}

function Tag({ children, tone }: { children: ReactNode; tone?: "amber" | "red" }) {
  return (
    <span
      className={cn(
        "ml-2 inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold capitalize",
        tone === "amber" ? "bg-amber-100 text-amber-900" : tone === "red" ? "bg-red-100 text-red-800" : "bg-gray-100 text-gray-700",
      )}
    >
      {children}
    </span>
  );
}

function TimelineItem({ when, label, dateOnly, muted }: { when: string; label: string; dateOnly?: boolean; muted?: boolean }) {
  return (
    <li className="flex items-start gap-3 text-sm">
      <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", muted ? "bg-gray-300" : "bg-brand")} aria-hidden="true" />
      <div>
        <p className={cn("font-semibold", muted ? "text-gray-500" : "text-foreground")}>{label}</p>
        <p className="text-xs text-gray-500">{dateOnly ? formatDay(when.slice(0, 10)) : formatMoment(when)}</p>
      </div>
    </li>
  );
}

function SideLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-gray-500">{label}</dt>
      <dd className="text-right text-gray-900">{value}</dd>
    </div>
  );
}

function PersonCard({
  role,
  name,
  href,
  phone,
  phoneNote,
  email,
  apps,
  lines,
  extra,
}: {
  role: string;
  name: string;
  href: string | null;
  phone: string | null;
  phoneNote?: string;
  email: string | null;
  apps: string[];
  lines: [string, string][];
  extra?: ReactNode;
}) {
  const whatsapp = whatsappNumber(phone);
  return (
    <section className="rounded-2xl border border-border/80 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gray-500">{role}</p>
      {href ? (
        <Link href={href} className="mt-1 block font-bold text-[#0A2B54] hover:underline">
          {name}
        </Link>
      ) : (
        <p className="mt-1 font-bold text-[#0A2B54]">{name}</p>
      )}
      <dl className="mt-3 space-y-1.5 text-sm">
        <SideLine label="Phone" value={phone || "Not on file"} />
        {phone && phoneNote ? <p className="-mt-1 text-right text-xs text-gray-500">{phoneNote}</p> : null}
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-gray-500">Email</dt>
          <dd className="min-w-0 break-all text-right text-gray-900">{email ? <a href={`mailto:${email}`} className="hover:underline">{email}</a> : "Not on file"}</dd>
        </div>
        <SideLine label="App" value={apps.length > 0 ? `Signed in on ${[...new Set(apps)].join(" and ")}` : "Not signed in (email only)"} />
        {lines.map(([label, value]) => (
          <SideLine key={label} label={label} value={value} />
        ))}
      </dl>
      {phone ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={`tel:${phone.replace(/\s/g, "")}`} className={secondaryButtonClass}>
            <Phone className="h-4 w-4" aria-hidden="true" />
            Call
          </a>
          {whatsapp ? (
            <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className={secondaryButtonClass}>
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              WhatsApp
            </a>
          ) : null}
        </div>
      ) : null}
      {extra ? <div className="mt-3">{extra}</div> : null}
    </section>
  );
}
