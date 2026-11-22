import { NextResponse } from "next/server";
import { logAdminAction } from "@/lib/admin-audit";
import { requireAdminApi } from "@/lib/admin-auth";
import { getAccountingSnapshot } from "@/lib/payouts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function csv(rows: Array<Array<string | number | null | undefined>>) {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          let text = cell === null || cell === undefined ? "" : String(cell);
          // Stop a spreadsheet from treating a cell as a formula.
          if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
          return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        })
        .join(","),
    )
    .join("\r\n");
}

/** The accounts as a spreadsheet: every paid booking, or every payout. */
export async function GET(req: Request) {
  // A browser or framework fetching the link ahead of time is not an export.
  const purpose = `${req.headers.get("purpose") ?? ""} ${req.headers.get("sec-purpose") ?? ""}`.toLowerCase();
  if (purpose.includes("prefetch") || req.headers.has("next-router-prefetch")) {
    return new NextResponse(null, { status: 204 });
  }
  const guard = await requireAdminApi("accounting.view");
  if (!guard) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  const type = new URL(req.url).searchParams.get("type") === "payouts" ? "payouts" : "bookings";
  const snapshot = await getAccountingSnapshot(createSupabaseAdminClient() as any);

  const rows: Array<Array<string | number | null | undefined>> =
    type === "payouts"
      ? [
          ["Date (GMT)", "Host", "Amount GHS", "Transfer charge GHS", "Status", "Channel", "Provider", "Account number", "Account name", "Our reference", "Bank reference", "Paid by", "Note", "Problem"],
          ...snapshot.payouts.map((p: any) => [p.created_at, p.host_name, p.amount, p.transfer_fee, p.status, p.channel, p.provider_name, p.account_number, p.account_name, p.reference, p.external_reference, p.created_by, p.note, p.failure_reason]),
        ]
      : [
          ["Booking", "Paid at (GMT)", "Paystack reference", "Renter", "Host", "Car", "Trip start", "Trip end", "Booking status", "Payment status", "Collected GHS", "Service fee GHS", "Deposit GHS", "Paystack charge (estimate) GHS", "Host gross GHS", "Host commission GHS", "Host earns GHS", "Hayame-owned car", "Payout state", "Payout id"],
          ...snapshot.bookings.map((b) => [b.id, b.paid_at, b.payment_reference, b.renter_name, b.host_name, b.car_title, b.start_date, b.end_date, b.status, b.payment_status, b.collected, b.service_fee, b.deposit, b.paystack_fee_estimate, b.host_gross, b.host_commission, b.state ? b.host_net : 0, b.hayame_owned ? "Yes" : "No", b.hayame_owned && b.state ? "hayame_revenue" : (b.state ?? ""), b.payout_id]),
        ];

  await logAdminAction({ action: "accounting.exported", summary: `Exported the ${type} accounts (${rows.length - 1} rows)`, metadata: { type, rows: rows.length - 1 } });
  return new NextResponse(`﻿${csv(rows)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="hayame-${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
