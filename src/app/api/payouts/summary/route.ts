import { NextResponse } from "next/server";
import { failJson } from "@/lib/api-errors";
import { getHostLedger, getPayoutMethod, payoutMethodDto } from "@/lib/payouts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getRequestUser } from "@/lib/supabase/request-auth";

export const dynamic = "force-dynamic";

/** The signed-in host's earnings: what is paid, ready, on hold and still to come, plus where they are paid. */
export async function GET(req: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const user = await getRequestUser(supabase as any, req);
    if (!user) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    const db = createSupabaseAdminClient() as any;
    const [ledger, method] = await Promise.all([getHostLedger(db, user.id), getPayoutMethod(db, user.id)]);
    return NextResponse.json({
      data: {
        available: ledger.available && method.available,
        totals: ledger.totals,
        lines: ledger.lines.slice(0, 200),
        payouts: ledger.payouts,
        method: payoutMethodDto(method.row),
      },
    });
  } catch (error: any) {
    return failJson({ error, req, route: "/api/payouts/summary", status: 400, userMessage: "Couldn't load your earnings. Please try again." });
  }
}
