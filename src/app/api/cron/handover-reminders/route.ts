import { NextResponse } from "next/server";
import { bookingMoneyBreakdown } from "@/lib/booking-money";
import {
  buildAdminDepositRefundDueEmail,
  buildAdminHandoverOverdueEmail,
  buildHandoverReminderEmail,
  buildTripEndingSoonEmail,
  sendAdminNotificationSafe,
  sendEmailSafe,
} from "@/lib/email";
import { HANDOVER_TABLE, getHandovers, ghanaDate } from "@/lib/handover";
import { BOOKING_MONEY_COLUMNS, PAYOUT_ITEMS_TABLE, hayameFleetHostIds } from "@/lib/payouts";
import { sendPushNotificationsToUsers } from "@/lib/push";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Runs once a day (see vercel.json). Two jobs:
 *
 * 1. Pick-up: on pick-up day it asks each renter, once, to confirm in the app
 *    that they have the car. The day after, it tells the office, once, which
 *    renters still have not, so someone can call them. Every step is recorded
 *    on the handover row, so running it twice sends nothing twice.
 * 2. Return: the day before a car is due back, it tells the renter and the host
 *    that the trip ends tomorrow.
 * 3. Deposit: on the day a car is due back, it tells the office which deposit
 *    to refund and the wallet or card the renter paid from.
 */
export async function GET(req: Request) {
  // Vercel sends "Authorization: Bearer <CRON_SECRET>" when that variable is set.
  const secret = process.env.CRON_SECRET;
  const fromVercel = (req.headers.get("user-agent") ?? "").toLowerCase().includes("vercel-cron");
  if (secret ? req.headers.get("authorization") !== `Bearer ${secret}` : !fromVercel) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const db = createSupabaseAdminClient() as any;
  const [pickUp, returns, deposits] = await Promise.all([
    pickUpReminders(db).catch((error) => {
      console.error("[cron/handover-reminders] pick-up reminders failed", error);
      return { error: "pick-up reminders failed" };
    }),
    endingSoonNotices(db).catch((error) => {
      console.error("[cron/handover-reminders] ending-soon notices failed", error);
      return { error: "ending-soon notices failed" };
    }),
    depositRefundNotices(db).catch((error) => {
      console.error("[cron/handover-reminders] deposit notices failed", error);
      return { error: "deposit notices failed" };
    }),
  ]);
  return NextResponse.json({ pickUp, returns, deposits });
}

/**
 * On the day a car is due back, the office is told once per booking that its
 * deposit is due for refund, and where the renter paid from. The idempotency
 * key stops a second run from sending it again.
 */
async function depositRefundNotices(db: any) {
  const today = ghanaDate();
  const { data: bookings, error } = await db
    .from("bookings")
    .select(`${BOOKING_MONEY_COLUMNS},renter_id`)
    .in("status", ["confirmed", "completed"])
    .eq("payment_status", "paid")
    .eq("end_date", today)
    .gt("deposit_amount", 0);
  if (error) throw error;
  let sent = 0;
  for (const booking of bookings ?? []) {
    try {
      const { data: car } = await db.from("cars").select("title,owner_id").eq("id", booking.car_id).maybeSingle();
      const ids = [booking.renter_id, car?.owner_id].filter(Boolean);
      const { data: people } = ids.length ? await db.from("profiles").select("id,full_name,phone").in("id", ids) : { data: [] };
      const person = (id?: string | null) => (people ?? []).find((row: any) => row.id === id);
      const money = await bookingMoneyBreakdown(booking);
      await sendAdminNotificationSafe({
        template: buildAdminDepositRefundDueEmail({
          bookingId: booking.id,
          renterName: person(booking.renter_id)?.full_name?.trim() || "The renter",
          renterPhone: person(booking.renter_id)?.phone ?? null,
          hostName: person(car?.owner_id)?.full_name?.trim() || "The host",
          hostPhone: person(car?.owner_id)?.phone ?? null,
          carTitle: car?.title ?? "car",
          startDate: booking.start_date,
          endDate: booking.end_date,
          deposit: money.deposit,
          payer: money.payer,
          payerIsMobileMoney: money.payerIsMobileMoney,
        }),
        idempotencyKey: `deposit:${booking.id}:office`,
      });
      sent += 1;
    } catch (sendError) {
      console.error("[cron/handover-reminders] deposit notice failed", sendError);
    }
  }
  return { sent };
}

/**
 * The day before a car is due back, the renter and the host are each told once.
 * It runs once a day and only looks at trips ending tomorrow; the idempotency
 * keys stop a second run on the same day from sending again.
 */
async function endingSoonNotices(db: any) {
  const tomorrow = ghanaDate(new Date(Date.now() + 86_400_000));
  const { data: bookings, error } = await db
    .from("bookings")
    .select("id,car_id,renter_id,start_date,end_date")
    .eq("status", "confirmed")
    .eq("payment_status", "paid")
    .eq("end_date", tomorrow)
    // A one-day trip started this morning: its pick-up reminder is enough for today.
    .lt("start_date", ghanaDate())
    .limit(500);
  if (error) throw error;
  if (!bookings?.length) return { notified: 0 };

  const { data: cars } = await db.from("cars").select("id,title,owner_id").in("id", [...new Set(bookings.map((b: any) => b.car_id))]);
  const carById = new Map<string, any>((cars ?? []).map((car: any) => [car.id, car]));
  const personIds = [...new Set([...bookings.map((b: any) => b.renter_id), ...(cars ?? []).map((car: any) => car.owner_id)].filter(Boolean))] as string[];
  const { data: people } = await db.from("profiles").select("id,full_name").in("id", personIds);
  const nameOf = (id: string, fallback: string) => (people ?? []).find((person: any) => person.id === id)?.full_name?.trim() || fallback;
  const emailOf = async (id: string) => {
    try {
      return (await db.auth.admin.getUserById(id)).data?.user?.email ?? null;
    } catch {
      return null;
    }
  };

  let notified = 0;
  for (const booking of bookings as any[]) {
    const car = carById.get(booking.car_id);
    const hostId: string | null = car?.owner_id ?? null;
    const carTitle = car?.title ?? "car";
    const sides: Array<{ role: "renter" | "host"; id: string | null; other: string; push: string }> = [
      { role: "renter", id: booking.renter_id, other: hostId ? nameOf(hostId, "your host") : "your host", push: `Your trip in the ${carTitle} ends tomorrow. Agree a return time with your host today.` },
      { role: "host", id: hostId, other: nameOf(booking.renter_id, "Your renter"), push: `Your ${carTitle} comes back tomorrow. Agree a return time with your renter today.` },
    ];
    for (const side of sides) {
      if (!side.id) continue;
      try {
        const email = await emailOf(side.id);
        if (email) {
          const mail = buildTripEndingSoonEmail({ role: side.role, name: nameOf(side.id, ""), counterpartName: side.other, carTitle, startDate: booking.start_date, endDate: booking.end_date });
          await sendEmailSafe({ to: email, subject: mail.subject, html: mail.html, text: mail.text, idempotencyKey: `booking:${booking.id}:ending-soon:${side.role}` });
        }
        await sendPushNotificationsToUsers({
          adminClient: db,
          userIds: [side.id],
          title: side.role === "renter" ? "Your trip ends tomorrow" : "Your car comes back tomorrow",
          body: side.push,
          collapseId: `booking:${booking.id}:ending`,
          preferenceKey: "booking_updates",
          notificationCategory: "booking_updates",
          data: { type: "booking_status", bookingId: booking.id, carId: booking.car_id, status: "ending_soon", recipientRole: side.role },
        });
        notified += 1;
      } catch (sendError) {
        console.error("[cron/handover-reminders] ending-soon notice failed", sendError);
      }
    }
  }
  return { notified };
}

async function pickUpReminders(db: any) {
  const today = ghanaDate();
  const earliest = ghanaDate(new Date(Date.now() - 4 * 86_400_000));
  const { data: bookings, error } = await db
    .from("bookings")
    .select("id,car_id,renter_id,start_date,end_date,status,payment_status")
    .eq("status", "confirmed")
    .eq("payment_status", "paid")
    .lte("start_date", today)
    .gte("start_date", earliest)
    .limit(500);
  if (error) throw error;

  const ids = (bookings ?? []).map((booking: any) => booking.id);
  const handovers = await getHandovers(db, ids);
  if (!handovers.available) return { skipped: "handover table missing" };

  // A booking that has already been paid out (for example one paid straight to the host) needs no confirmation.
  const settled = new Set<string>();
  if (ids.length) {
    const { data: items } = await db.from(PAYOUT_ITEMS_TABLE).select("booking_id").in("booking_id", ids);
    for (const item of items ?? []) settled.add(item.booking_id);
  }
  const open = (bookings ?? []).filter((booking: any) => !settled.has(booking.id) && !handovers.byBooking.get(booking.id)?.confirmed_at);
  if (open.length === 0) return { reminded: 0, chased: 0 };

  const carIds = [...new Set(open.map((booking: any) => booking.car_id))];
  const { data: cars } = await db.from("cars").select("id,title,owner_id").in("id", carIds);
  const carById = new Map<string, any>((cars ?? []).map((car: any) => [car.id, car]));
  const renterIds = [...new Set(open.map((booking: any) => booking.renter_id).filter(Boolean))] as string[];
  const { data: people } = await db.from("profiles").select("id,full_name,phone").in("id", renterIds);
  const personById = new Map<string, any>((people ?? []).map((person: any) => [person.id, person]));
  const fleet = await hayameFleetHostIds(db, (cars ?? []).map((car: any) => car.owner_id));

  let reminded = 0;
  const overdue: Array<{ bookingId: string; renterName: string; renterPhone: string | null; carTitle: string; startDate: string }> = [];
  const now = new Date().toISOString();

  for (const booking of open as any[]) {
    const row = handovers.byBooking.get(booking.id);
    const car = carById.get(booking.car_id);
    const carTitle = car?.title ?? "car";
    const renter = personById.get(booking.renter_id);

    if (!row?.reminded_at) {
      // Claimed first, so two runs at once cannot both send the reminder.
      const claim = row
        ? await db.from(HANDOVER_TABLE).update({ reminded_at: now, updated_at: now }).eq("booking_id", booking.id).is("reminded_at", null).select("booking_id").maybeSingle()
        : await db.from(HANDOVER_TABLE).insert({ booking_id: booking.id, renter_id: booking.renter_id, reminded_at: now }).select("booking_id").maybeSingle();
      if (claim.error || !claim.data) continue;
      reminded += 1;
      try {
        const { data: auth } = await db.auth.admin.getUserById(booking.renter_id);
        const email = auth?.user?.email;
        if (email) {
          const mail = buildHandoverReminderEmail({ renterName: renter?.full_name, carTitle, startDate: booking.start_date, endDate: booking.end_date });
          await sendEmailSafe({ to: email, subject: mail.subject, html: mail.html, text: mail.text, idempotencyKey: `handover:${booking.id}:reminder` });
        }
        await sendPushNotificationsToUsers({
          adminClient: db,
          userIds: [booking.renter_id],
          title: "Got the car?",
          body: `When you have the ${carTitle}, open your trip and tap "I have the car".`,
          collapseId: `booking:${booking.id}:handover`,
          preferenceKey: "booking_updates",
          notificationCategory: "booking_updates",
          data: { type: "booking_status", bookingId: booking.id, carId: booking.car_id, status: "confirm_car_received" },
        });
      } catch (sendError) {
        console.error("[cron/handover-reminders] reminder failed", sendError);
      }
      continue;
    }

    // Reminded on an earlier day and still nothing: the office should call. Not for
    // Hayame's own cars, where no host is waiting for money.
    if (!row.office_chased_at && booking.start_date < today && !fleet.has(car?.owner_id)) {
      const claim = await db.from(HANDOVER_TABLE).update({ office_chased_at: now, updated_at: now }).eq("booking_id", booking.id).is("office_chased_at", null).select("booking_id").maybeSingle();
      if (claim.error || !claim.data) continue;
      overdue.push({
        bookingId: booking.id,
        renterName: renter?.full_name?.trim() || "Renter",
        renterPhone: renter?.phone ?? null,
        carTitle,
        startDate: booking.start_date,
      });
    }
  }

  if (overdue.length) {
    await sendAdminNotificationSafe({ template: buildAdminHandoverOverdueEmail({ trips: overdue }), idempotencyKey: `handover:overdue:${today}` });
  }
  return { reminded, chased: overdue.length };
}
