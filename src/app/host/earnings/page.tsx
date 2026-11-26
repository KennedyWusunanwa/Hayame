import { format, parseISO } from "date-fns";
import { CalendarClock, CheckCircle2, Clock3, WalletCards } from "lucide-react";
import { EarningsChart } from "@/components/dashboard/earnings-chart";
import { HostPageHeader } from "@/components/dashboard/host-page-header";
import { HostStatTile } from "@/components/dashboard/host-stat-tile";
import { PayoutMethodCard } from "@/components/host/payout-method-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getHostLedger, getPayoutMethod, payoutMethodDto, type EarningState, type HostLedger } from "@/lib/payouts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";

export const dynamic = "force-dynamic";

const STATE_LABEL: Record<EarningState, { label: string; className: string }> = {
  paid_out: { label: "Paid", className: "bg-emerald-50 text-emerald-700" },
  in_progress: { label: "Being sent", className: "bg-sky-50 text-brand" },
  ready: { label: "Being approved", className: "bg-amber-50 text-amber-700" },
  on_hold: { label: "On hold: dispute open", className: "bg-rose-50 text-rose-700" },
  upcoming: { label: "Held until pick-up", className: "bg-slate-100 text-slate-600" },
};

function day(value?: string | null) {
  if (!value) return "";
  try {
    return format(parseISO(value), "d MMM yyyy");
  } catch {
    return value;
  }
}

/** Earnings per month for the last six months, by the day each trip ended. */
function monthlySeries(ledger: HostLedger) {
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - index), 1));
    return { key: date.toISOString().slice(0, 7), month: format(date, "MMM"), earnings: 0 };
  });
  for (const line of ledger.lines) {
    const bucket = months.find((item) => item.key === line.end_date.slice(0, 7));
    if (bucket) bucket.earnings += line.amount;
  }
  return months.map(({ month, earnings }) => ({ month, earnings: Math.round(earnings) }));
}

export default async function EarningsPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const hostId = user?.id ?? "";

  let ledger: HostLedger | null = null;
  let method: Awaited<ReturnType<typeof getPayoutMethod>> = { row: null, available: false };
  if (hostId) {
    try {
      const db = createSupabaseAdminClient() as any;
      [ledger, method] = await Promise.all([getHostLedger(db, hostId), getPayoutMethod(db, hostId)]);
    } catch (error) {
      console.error("[host/earnings] could not load the ledger", error);
    }
  }
  const totals = ledger?.totals ?? { earned: 0, paid_out: 0, in_progress: 0, ready: 0, on_hold: 0, upcoming: 0 };
  const waiting = totals.ready + totals.in_progress + totals.on_hold;

  return (
    <div className="space-y-6">
      <HostPageHeader
        eyebrow="Earnings"
        title="Earnings and payouts"
        description="What your cars have earned, what has been paid to you and what is on its way."
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
        <HostStatTile label="Total earned" value={formatCurrency(totals.earned)} icon={WalletCards} tone="blue" />
        <HostStatTile label="Paid to you" value={formatCurrency(totals.paid_out)} icon={CheckCircle2} tone="green" />
        <HostStatTile label="Waiting to be paid" value={formatCurrency(waiting)} hint="Renter has the car" icon={Clock3} tone="amber" />
        <HostStatTile label="Held by Hayame" value={formatCurrency(totals.upcoming)} hint="Until the renter has the car" icon={CalendarClock} tone="navy" />
      </div>

      <PayoutMethodCard initial={payoutMethodDto(method.row)} available={method.available} />

      <Card>
        <CardHeader>
          <CardTitle>How payouts work</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-4 text-sm text-slate-600 md:grid-cols-3">
            {[
              ["Tell us where to pay you", "Add your mobile money number or a bank account above. We email you if it ever changes."],
              ["The renter gets the car", "Hayame holds the renter's payment. When you hand over the car, the renter confirms in the app that they have it. Remind them to do it before they drive off."],
              ["We send your money", "Once the renter has confirmed, Hayame approves your payout and sends it, as long as there is no open dispute. You get the rental price plus any delivery, insurance or outside-region charge you set, and we tell you when it arrives."],
            ].map(([title, body], index) => (
              <li key={title} className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sm font-bold text-brand">{index + 1}</span>
                <span>
                  <span className="block font-semibold text-[#06223a]">{title}</span>
                  {body}
                </span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Earnings, last 6 months</CardTitle>
        </CardHeader>
        <CardContent>
          <EarningsChart data={ledger ? monthlySeries(ledger) : []} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Payments to you</CardTitle>
        </CardHeader>
        <CardContent>
          {ledger && ledger.payouts.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Sent to</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ledger.payouts.map((payout) => (
                  <TableRow key={payout.id}>
                    <TableCell>{day(payout.paid_at ?? payout.created_at)}</TableCell>
                    <TableCell>
                      {payout.provider_name} {payout.account_number_masked}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{payout.reference}</TableCell>
                    <TableCell>
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-semibold ${
                          payout.status === "paid"
                            ? "bg-emerald-50 text-emerald-700"
                            : payout.status === "processing"
                              ? "bg-sky-50 text-brand"
                              : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {payout.status === "paid" ? "Paid" : payout.status === "processing" ? "Being sent" : payout.status === "reversed" ? "Returned" : "Did not go through"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-semibold">{formatCurrency(payout.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-slate-600">No payments yet. Your first payout is sent once your first renter confirms they have the car.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Trip by trip</CardTitle>
        </CardHeader>
        <CardContent>
          {ledger && ledger.lines.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Car</TableHead>
                  <TableHead>Trip</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">You earn</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ledger.lines.slice(0, 100).map((line) => (
                  <TableRow key={line.booking_id}>
                    <TableCell className="font-medium">{line.car_title}</TableCell>
                    <TableCell>
                      {day(line.start_date)} to {day(line.end_date)}
                    </TableCell>
                    <TableCell>
                      <span className={`rounded-full px-2 py-1 text-xs font-semibold ${STATE_LABEL[line.state].className}`}>{STATE_LABEL[line.state].label}</span>
                    </TableCell>
                    <TableCell className="text-right font-semibold">{formatCurrency(line.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-slate-600">Paid bookings on your cars will be listed here.</p>
          )}
          <p className="mt-4 text-xs text-slate-500">
            You earn the rental price and any delivery, insurance or outside-region charge you set. The Hayame service fee and the refundable deposit are not part of your earnings.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
