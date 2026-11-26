import { NextResponse } from "next/server";
import { failJson } from "@/lib/api-errors";
import { confirmHandover } from "@/lib/handover";
import { announceHandover } from "@/lib/payout-notify";
import { BOOKING_MONEY_COLUMNS } from "@/lib/payouts";
import { checkRateLimit } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getRequestUser } from "@/lib/supabase/request-auth";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * The renter confirms they have received the car. This is what releases the
 * host's money for the office to approve, so only the renter on the booking
 * can do it, and only from pick-up day.
 */
export async function POST(req: Request, { params }: Params) {
  try {
    const { id } = await params;
    const supabase = await createSupabaseServerClient();
    const user = await getRequestUser(supabase as any, req);
    if (!user) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const limit = await checkRateLimit({ scope: "handover-confirm", identifier: user.id, limit: 20, windowSeconds: 3600 }).catch(() => null);
    if (limit && limit.allowed === false) {
      return NextResponse.json({ message: "Too many tries. Please try again shortly." }, { status: 429 });
    }

    const db = createSupabaseAdminClient() as any;
    const { data: booking, error } = await db.from("bookings").select(`${BOOKING_MONEY_COLUMNS},renter_id`).eq("id", id).maybeSingle();
    if (error) throw error;
    if (!booking) return NextResponse.json({ message: "Booking not found." }, { status: 404 });
    // The host can never confirm for the renter: it is the renter's word that releases the money.
    if (booking.renter_id !== user.id) return NextResponse.json({ message: "Only the renter on this booking can confirm it." }, { status: 403 });

    const { data: profile } = await db.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
    const result = await confirmHandover(db, {
      booking,
      by: "renter",
      byName: profile?.full_name?.trim() || user.email || "Renter",
      ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null,
      userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
    });
    if (!result.ok) {
      return NextResponse.json({ message: result.reason }, { status: result.unavailable ? 503 : 400 });
    }

    // Tell the office and the host once, on the first confirmation only.
    if (!result.already) await announceHandover(db, { booking, handover: result.row });

    return NextResponse.json({
      data: { booking_id: id, car_received_at: result.row.confirmed_at, can_confirm_car_received: false },
      message: "Thank you. Enjoy your trip.",
    });
  } catch (error: any) {
    return failJson({ error, req, route: "/api/bookings/[id]/handover", status: 400, userMessage: "Couldn't save your confirmation. Please try again." });
  }
}
