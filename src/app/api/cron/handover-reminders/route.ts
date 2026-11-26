import { NextResponse } from "next/server";
import { buildAdminHandoverOverdueEmail, buildHandoverReminderEmail, sendAdminNotificationSafe, sendEmailSafe } from "@/lib/email";
import { HANDOVER_TABLE, getHandovers, ghanaDate } from "@/lib/handover";
import { PAYOUT_ITEMS_TABLE, hayameFleetHostIds } from "@/lib/payouts";
import { sendPushNotificationsToUsers } from "@/lib/push";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Runs once a day (see vercel.json). On pick-up day it asks each renter, once,
 * to confirm in the app that they have the car. The day after, it tells the
 * office, once, which renters still have not, so someone can call them.
 *
 * Every step is recorded on the handover row, so running it twice sends nothing twice.
 */
export async function GET(req: Request) {
  // Vercel sends "Authorization: Bearer <CRON_SECRET>" when that variable is set.
  const secret = process.env.CRON_SECRET;
  const fromVercel = (req.headers.get("user-agent") ?? "").toLowerCase().includes("vercel-cron");
  if (secret ? req.headers.get("authorization") !== `Bearer ${secret}` : !fromVercel) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const db = createSupabaseAdminClient() as any;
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
  if (error) return NextResponse.json({ message: "Could not read bookings" }, { status: 500 });

  const ids = (bookings ?? []).map((booking: any) => booking.id);
  const handovers = await getHandovers(db, ids);
  if (!handovers.available) return NextResponse.json({ skipped: "handover table missing" });

  // A booking that has already been paid out (for example one paid straight to the host) needs no confirmation.
  const settled = new Set<string>();
  if (ids.length) {
    const { data: items } = await db.from(PAYOUT_ITEMS_TABLE).select("booking_id").in("booking_id", ids);
    for (const item of items ?? []) settled.add(item.booking_id);
  }
  const open = (bookings ?? []).filter((booking: any) => !settled.has(booking.id) && !handovers.byBooking.get(booking.id)?.confirmed_at);
  if (open.length === 0) return NextResponse.json({ reminded: 0, chased: 0 });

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
  return NextResponse.json({ reminded, chased: overdue.length });
}
