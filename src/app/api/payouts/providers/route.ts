import { NextResponse } from "next/server";
import { failJson } from "@/lib/api-errors";
import { listPayoutProviders } from "@/lib/payouts";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getRequestUser } from "@/lib/supabase/request-auth";

export const dynamic = "force-dynamic";

/** The banks and mobile money networks a host can be paid to, recommended ones first. */
export async function GET(req: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const user = await getRequestUser(supabase as any, req);
    if (!user) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    const providers = await listPayoutProviders();
    return NextResponse.json({
      data: {
        mobile_money: providers.filter((item) => item.method === "mobile_money"),
        banks: providers.filter((item) => item.method === "bank"),
      },
    });
  } catch (error: any) {
    return failJson({ error, req, route: "/api/payouts/providers", status: 400, userMessage: "Couldn't load the list of banks. Please try again." });
  }
}
