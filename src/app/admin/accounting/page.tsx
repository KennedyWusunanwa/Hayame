import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminNotice } from "@/components/admin/admin-notice";
import { PageHeader, Panel, dangerButtonClass, inputClass, primaryButtonClass, secondaryButtonClass } from "@/components/admin/admin-ui";
import { PendingSubmitButton } from "@/components/admin/pending-submit-button";
import { logAdminAction } from "@/lib/admin-audit";
import { requireAdmin } from "@/lib/admin-auth";
import { can } from "@/lib/admin-permissions";
import { buildPayoutSentEmail, sendEmailSafe } from "@/lib/email";
import {
  PAYSTACK_FEE_PERCENT,
  closePayout,
  getAccountingSnapshot,
  hostCommissionPercent,
  maskAccount,
  payHost,
  paystackTransfersEnabled,
  type AccountingHost,
  type EarningState,
} from "@/lib/payouts";
import { getPaystackBalance, isPaystackConfigured, listPaystackSettlements } from "@/lib/paystack-reports";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Tab = "hosts" | "payouts" | "bookings";
const TABS: { key: Tab; label: string }[] = [
  { key: "hosts", label: "Hosts to pay" },
  { key: "payouts", label: "Payments made" },
  { key: "bookings", label: "Every booking" },
];
const resolveTab = (raw?: string): Tab => (raw === "payouts" || raw === "bookings" ? raw : "hosts");

function cedis(value: number | null | undefined) {
  return `GH₵${Number(value ?? 0).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function when(value?: string | null) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}
function day(value?: string | null) {
  if (!value) return "";
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

const STATE_LABEL: Record<EarningState, { label: string; className: string }> = {
  paid_out: { label: "Paid to host", className: "bg-emerald-100 text-emerald-800" },
  in_progress: { label: "Being sent", className: "bg-sky-100 text-sky-900" },
  ready: { label: "Ready to pay", className: "bg-amber-100 text-amber-900" },
  on_hold: { label: "On hold: dispute", className: "bg-red-100 text-red-800" },
  upcoming: { label: "Trip not over", className: "bg-gray-100 text-gray-700" },
};
const PAYOUT_STATUS: Record<string, { label: string; className: string }> = {
  paid: { label: "Paid", className: "bg-emerald-100 text-emerald-800" },
  processing: { label: "Being sent", className: "bg-sky-100 text-sky-900" },
  failed: { label: "Not received", className: "bg-red-100 text-red-800" },
  reversed: { label: "Reversed", className: "bg-red-100 text-red-800" },
};

const NOTICES: Record<string, { tone: "success" | "error" | "info"; title: string }> = {
  paid: { tone: "success", title: "Payment recorded. The host has been emailed." },
  sent: { tone: "success", title: "Paystack is sending the money. It will show as paid once Paystack confirms it." },
  failed: { tone: "info", title: "Marked as not received. Those trips are ready to pay again." },
  reversed: { tone: "info", title: "Payout reversed. Those trips are ready to pay again." },
  confirmed: { tone: "success", title: "Marked as received." },
  unchanged: { tone: "info", title: "That payout had already been updated." },
  confirm: { tone: "error", title: "Tick the box to confirm before paying." },
};

/** Pays one host everything that is ready. The amount is recalculated on the server. */
async function payHostAction(formData: FormData) {
  "use server";
  const actor = await requireAdmin("payouts.manage");
  const hostId = String(formData.get("hostId") ?? "");
  const channel = String(formData.get("channel") ?? "manual") === "paystack" ? "paystack" : "manual";
  const back = (query: string) => redirect(`/admin/accounting?tab=hosts&${query}`);
  if (!hostId) back("error=" + encodeURIComponent("Missing host."));
  if (formData.get("confirm") !== "yes") back("notice=confirm");

  const db = createSupabaseAdminClient() as any;
  let result: Awaited<ReturnType<typeof payHost>>;
  try {
    result = await payHost(db, {
      hostId,
      channel,
      externalReference: String(formData.get("externalReference") ?? ""),
      transferFee: Number(formData.get("transferFee") ?? 0) || 0,
      note: String(formData.get("note") ?? ""),
      expectedAmount: Number(formData.get("expectedAmount") ?? 0),
      actor: { email: actor.email, name: actor.name },
    });
  } catch (error: any) {
    console.error("[admin/accounting] pay host failed", error);
    result = { ok: false, reason: "Something went wrong and nothing was recorded. Please try again." };
  }
  if (!result.ok) return back("error=" + encodeURIComponent(result.reason));

  const { data: payout } = await db.from("host_payouts").select("*").eq("id", result.payoutId).maybeSingle();
  const { data: profile } = await db.from("profiles").select("full_name").eq("id", hostId).maybeSingle();
  const hostName = profile?.full_name ?? hostId.slice(0, 8).toUpperCase();
  await logAdminAction({
    action: channel === "paystack" ? "host_payout_sent" : "host_payout_recorded",
    summary: `${actor.name} ${channel === "paystack" ? "sent" : "paid"} ${cedis(result.amount)} to ${hostName} for ${result.bookings} trip${result.bookings === 1 ? "" : "s"} (${payout?.provider_name ?? ""} ${maskAccount(payout?.account_number)})`,
    targetType: "host_payout",
    targetId: result.payoutId,
    metadata: { host_id: hostId, amount: result.amount, bookings: result.bookings, reference: result.reference, channel, external_reference: payout?.external_reference ?? null },
    actor,
  });
  if (result.status === "paid") {
    try {
      const { data: authUser } = await db.auth.admin.getUserById(hostId);
      const email = authUser?.user?.email;
      if (email) {
        const mail = buildPayoutSentEmail({
          hostName: profile?.full_name,
          amount: result.amount,
          providerName: payout?.provider_name ?? "your account",
          accountLast4: String(payout?.account_number ?? "").slice(-4),
          reference: payout?.external_reference || result.reference,
          tripCount: result.bookings,
        });
        await sendEmailSafe({ to: email, subject: mail.subject, html: mail.html, text: mail.text });
      }
    } catch (error) {
      console.error("[admin/accounting] payout email failed", error);
    }
  }
  back(`notice=${result.status === "paid" ? "paid" : "sent"}`);
}

/** Corrects a payout: money that never arrived, came back, or (for Paystack) is confirmed. */
async function closePayoutAction(formData: FormData) {
  "use server";
  const actor = await requireAdmin("payouts.manage");
  const payoutId = String(formData.get("payoutId") ?? "");
  const outcome = String(formData.get("outcome") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);
  const back = (query: string) => redirect(`/admin/accounting?tab=payouts&${query}`);
  if (!payoutId || !["paid", "failed", "reversed"].includes(outcome)) back("error=" + encodeURIComponent("Invalid request."));
  if (outcome !== "paid" && !reason) back("error=" + encodeURIComponent("Say what happened, so the record explains itself."));

  const db = createSupabaseAdminClient() as any;
  const updated = await closePayout(db, payoutId, outcome as "paid" | "failed" | "reversed", reason);
  if (!updated) back("notice=unchanged");
  await logAdminAction({
    action: outcome === "paid" ? "host_payout_confirmed" : outcome === "failed" ? "host_payout_failed" : "host_payout_reversed",
    summary: `${actor.name} marked the ${cedis(updated.amount)} payout ${updated.reference} as ${outcome === "paid" ? "received" : outcome === "failed" ? "not received" : "reversed"}${reason ? `: ${reason}` : ""}`,
    targetType: "host_payout",
    targetId: payoutId,
    metadata: { host_id: updated.host_id, amount: Number(updated.amount), reason: reason || null },
    actor,
  });
  back(`notice=${outcome === "paid" ? "confirmed" : outcome}`);
}

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "warn" | "good" }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-white p-4 shadow-[0_1px_2px_rgba(10,43,84,0.04)]">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p className={`mt-1 text-xl font-black tracking-tight ${tone === "warn" ? "text-amber-700" : tone === "good" ? "text-emerald-700" : "text-[#0A2B54]"}`}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-gray-500">{hint}</p> : null}
    </div>
  );
}

function HostRow({ host, canPay, transfers }: { host: AccountingHost; canPay: boolean; transfers: boolean }) {
  const method = host.method;
  const recentlyChanged = host.method_age_hours !== null && host.method_age_hours < 72;
  return (
    <div className="rounded-2xl border border-border/80 p-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-bold text-[#0A2B54]">{host.name}</p>
          {host.phone ? <p className="text-xs text-gray-500">{host.phone}</p> : null}
          {method ? (
            <div className="mt-2 text-sm text-gray-700">
              <p>
                <span className="font-semibold">{method.provider_name}</span> · <span className="font-mono">{method.account_number}</span>
              </p>
              <p>
                {method.account_name}{" "}
                {method.name_verified ? (
                  <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Name confirmed</span>
                ) : method.resolved_name ? (
                  <span className="ml-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">Registered to: {method.resolved_name}</span>
                ) : (
                  <span className="ml-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700">Name not checked</span>
                )}
              </p>
              {recentlyChanged ? (
                <p className="mt-1 text-xs font-semibold text-amber-800">
                  This account was set or changed {Math.max(1, Math.round(host.method_age_hours ?? 0))} hours ago. If the host did not expect that, call them before paying.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-2 text-sm font-semibold text-red-700">No payout account yet. Ask the host to add one under Earnings.</p>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-right text-sm sm:grid-cols-4">
          <div><dt className="text-xs text-gray-500">Ready to pay</dt><dd className="font-black text-amber-700">{cedis(host.ready)}</dd></div>
          <div><dt className="text-xs text-gray-500">On hold</dt><dd className="font-semibold">{cedis(host.on_hold + host.in_progress)}</dd></div>
          <div><dt className="text-xs text-gray-500">Upcoming</dt><dd className="font-semibold">{cedis(host.upcoming)}</dd></div>
          <div><dt className="text-xs text-gray-500">Paid so far</dt><dd className="font-semibold text-emerald-700">{cedis(host.paid_out)}</dd></div>
        </dl>
      </div>

      {canPay && method && host.ready > 0 ? (
        <details className="mt-4 rounded-xl bg-gray-50 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-brand">
            Pay {cedis(host.ready)} for {host.ready_bookings} trip{host.ready_bookings === 1 ? "" : "s"}
          </summary>
          <form action={payHostAction} className="mt-4 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="hostId" value={host.id} />
            <input type="hidden" name="expectedAmount" value={host.ready} />
            <label className="space-y-1 text-sm">
              <span className="font-medium">How it is paid</span>
              <select name="channel" className={inputClass} defaultValue="manual">
                <option value="manual">I have sent it from the bank or mobile money</option>
                {transfers ? <option value="paystack">Send it now from the Paystack balance</option> : null}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Bank or mobile money reference</span>
              <input name="externalReference" className={inputClass} placeholder="From your bank's receipt" autoComplete="off" />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Transfer charge we paid (GH₵)</span>
              <input name="transferFee" type="number" min="0" step="0.01" defaultValue="0" className={inputClass} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Note (optional)</span>
              <input name="note" className={inputClass} maxLength={500} autoComplete="off" />
            </label>
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="confirm" value="yes" className="mt-1" required />
              <span>
                I confirm {cedis(host.ready)} goes to {method.account_name}, {method.provider_name} {method.account_number}.
              </span>
            </label>
            <div className="sm:col-span-2">
              <PendingSubmitButton className={primaryButtonClass} pendingLabel="Recording…">
                Record payment of {cedis(host.ready)}
              </PendingSubmitButton>
            </div>
          </form>
        </details>
      ) : null}
    </div>
  );
}

export default async function AccountingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin("accounting.view");
  const params = await searchParams;
  const tab = resolveTab(params.tab);
  const canPay = can(admin.role, "payouts.manage");
  const transfers = paystackTransfersEnabled();

  const db = createSupabaseAdminClient() as any;
  const snapshot = await getAccountingSnapshot(db);
  const totals = snapshot.totals;
  const owedNow = totals.host_ready + totals.host_on_hold + totals.host_in_progress;
  // What Hayame keeps once hosts, Paystack and transfer charges are paid. Rentals of
  // Hayame's own cars are all Hayame's.
  const margin = totals.service_fees + totals.host_commission + totals.hayame_fleet_revenue - totals.paystack_fees_estimate - totals.transfer_fees;

  let balance: number | null = null;
  let lastSettlement: { date: string | null; amount: number | null } | null = null;
  if (isPaystackConfigured()) {
    try {
      const [balances, settlements] = await Promise.all([getPaystackBalance(), listPaystackSettlements({ perPage: 1 })]);
      balance = Number(balances.balance ?? 0) / 100;
      const latest = settlements.settlements[0] as any;
      if (latest) lastSettlement = { date: latest.settlement_date ?? null, amount: latest.effective_amount ?? latest.total_amount ?? null };
    } catch (error) {
      console.error("[admin/accounting] Paystack lookup failed", error);
    }
  }

  const notice = params.notice ? NOTICES[params.notice] : null;
  const hostsToPay = snapshot.hosts.filter((host) => host.ready > 0);
  const otherHosts = snapshot.hosts.filter((host) => host.ready <= 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Trust & money"
        title="Accounts & payouts"
        description="Every cedi collected, what Hayame keeps, what Paystack takes, and what each host is owed and has been paid."
        actions={
          <>
            {/* Plain links, not <Link>: Next.js fetches a <Link> ahead of time, which ran the export (and its alert) just by opening this page. */}
            <a href="/admin/accounting/export?type=bookings" download className={secondaryButtonClass}>Download bookings (CSV)</a>
            <a href="/admin/accounting/export?type=payouts" download className={secondaryButtonClass}>Download payouts (CSV)</a>
          </>
        }
      />

      {params.error ? <AdminNotice tone="error" title="Nothing was changed" description={params.error} /> : null}
      {notice ? <AdminNotice tone={notice.tone} title={notice.title} /> : null}
      {!snapshot.available ? (
        <AdminNotice
          tone="error"
          title="Payouts are not switched on yet"
          description="Run db/patch_host_payouts.sql in the Supabase SQL editor. Until then hosts cannot save where they are paid and no payout can be recorded. The totals below are still correct."
        />
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Collected from renters" value={cedis(totals.collected)} hint={`Refunded on top of this: ${cedis(totals.refunded)}`} />
        <Tile label="Owed to hosts now" value={cedis(owedNow)} hint={`${cedis(totals.host_ready)} ready · ${cedis(totals.host_on_hold)} on hold · ${cedis(totals.host_in_progress)} being sent`} tone="warn" />
        <Tile label="Paid to hosts" value={cedis(totals.host_paid)} hint={`Transfer charges paid: ${cedis(totals.transfer_fees)}`} tone="good" />
        <Tile label="Owed after upcoming trips" value={cedis(totals.host_upcoming)} hint="Becomes payable the day after each trip ends" />
        <Tile label="Hayame service fees" value={cedis(totals.service_fees)} hint={hostCommissionPercent() > 0 ? `Plus host commission: ${cedis(totals.host_commission)}` : "Host commission is 0%"} />
        <Tile label="Paystack charges (estimate)" value={cedis(totals.paystack_fees_estimate)} hint={`${PAYSTACK_FEE_PERCENT}% of what was collected. Exact figures are on the Payments page.`} />
        <Tile label="Hayame keeps (estimate)" value={cedis(margin)} hint={totals.hayame_fleet_revenue > 0 ? `Service fees and ${cedis(totals.hayame_fleet_revenue)} from Hayame's own cars, less Paystack and transfer charges` : "Service fees less Paystack and transfer charges"} />
        <Tile label="Deposits being held" value={cedis(totals.deposits_held)} hint="Returned to renters after their trips" />
      </div>

      <Panel title="When the money reaches Hayame" description="Paystack pays what renters paid into Hayame's bank account automatically on the next working day, less its charge. Payments made on a Friday, at the weekend or on a holiday arrive on the next working day.">
        <div className="grid gap-3 text-sm sm:grid-cols-3">
          <p><span className="block text-xs font-semibold uppercase tracking-wide text-gray-500">Last paid into the bank</span>{lastSettlement ? `${cedis(Number(lastSettlement.amount ?? 0) / 100)} on ${day(lastSettlement.date)}` : "Nothing yet"}</p>
          <p><span className="block text-xs font-semibold uppercase tracking-wide text-gray-500">Still with Paystack</span>{balance === null ? "Not available" : cedis(balance)}</p>
          <p><span className="block text-xs font-semibold uppercase tracking-wide text-gray-500">Paying hosts from Paystack</span>{transfers ? "Switched on" : "Switched off: pay from the bank, then record it here"}</p>
        </div>
      </Panel>

      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <Link
            key={item.key}
            href={`/admin/accounting?tab=${item.key}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === item.key ? "bg-[#0A2B54] text-white" : "border border-border bg-white text-gray-700"}`}
          >
            {item.label}
          </Link>
        ))}
      </div>

      {tab === "hosts" ? (
        <>
          <Panel title={`Ready to pay (${hostsToPay.length})`} description="Trips that have ended, were paid for, and have no open dispute. The amount is worked out from the bookings; you never type it.">
            {hostsToPay.length ? (
              <div className="space-y-3">{hostsToPay.map((host) => <HostRow key={host.id} host={host} canPay={canPay} transfers={transfers} />)}</div>
            ) : (
              <p className="text-sm text-gray-600">No host is waiting for money.</p>
            )}
          </Panel>
          <Panel title={`Other hosts (${otherHosts.length})`} description="Nothing to pay right now.">
            {otherHosts.length ? (
              <div className="space-y-3">{otherHosts.map((host) => <HostRow key={host.id} host={host} canPay={false} transfers={transfers} />)}</div>
            ) : (
              <p className="text-sm text-gray-600">No hosts with earnings or a payout account yet.</p>
            )}
          </Panel>
        </>
      ) : null}

      {tab === "payouts" ? (
        <Panel title={`Payments made (${snapshot.payouts.length})`} description="Every payment to a host. Records are never deleted: a payment that did not arrive is marked, and its trips become payable again.">
          {snapshot.payouts.length ? (
            <div className="space-y-3">
              {snapshot.payouts.map((payout: any) => {
                const status = PAYOUT_STATUS[payout.status] ?? PAYOUT_STATUS.processing;
                return (
                  <div key={payout.id} className="rounded-2xl border border-border/80 p-4 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#0A2B54]">{cedis(payout.amount)} to {payout.host_name}</p>
                        <p className="text-gray-700">{payout.provider_name} · <span className="font-mono">{payout.account_number}</span> · {payout.account_name}</p>
                        <p className="text-xs text-gray-500">
                          {when(payout.created_at)} GMT · by {payout.created_by_name ?? payout.created_by} · {payout.channel === "paystack" ? "Paystack transfer" : "Paid from the bank"} · ref <span className="font-mono">{payout.external_reference || payout.reference}</span>
                          {Number(payout.transfer_fee) > 0 ? ` · charge ${cedis(payout.transfer_fee)}` : ""}
                        </p>
                        {payout.note ? <p className="mt-1 text-xs text-gray-600">Note: {payout.note}</p> : null}
                        {payout.failure_reason ? <p className="mt-1 text-xs font-semibold text-red-700">{payout.failure_reason}</p> : null}
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status.className}`}>{status.label}</span>
                    </div>
                    {canPay && (payout.status === "paid" || payout.status === "processing") ? (
                      <details className="mt-3">
                        <summary className="cursor-pointer text-xs font-semibold text-gray-600">Correct this record</summary>
                        <form action={closePayoutAction} className="mt-3 flex flex-wrap items-end gap-2">
                          <input type="hidden" name="payoutId" value={payout.id} />
                          <label className="min-w-[220px] flex-1 space-y-1 text-xs">
                            <span className="font-medium">What happened</span>
                            <input name="reason" className={inputClass} maxLength={300} placeholder="For example: bank returned it, wrong account" />
                          </label>
                          {payout.status === "processing" ? (
                            <>
                              <PendingSubmitButton name="outcome" value="paid" className={secondaryButtonClass}>Mark as received</PendingSubmitButton>
                              <PendingSubmitButton name="outcome" value="failed" className={dangerButtonClass}>Did not go through</PendingSubmitButton>
                            </>
                          ) : (
                            <PendingSubmitButton name="outcome" value="reversed" className={dangerButtonClass}>Money came back: reverse</PendingSubmitButton>
                          )}
                        </form>
                      </details>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-gray-600">No host has been paid yet.</p>
          )}
        </Panel>
      ) : null}

      {tab === "bookings" ? (
        <Panel title={`Every paid booking (${snapshot.bookings.length})`} description="What the renter paid and how it splits. Host earns = rental + their insurance, delivery and outside-region charges. On Hayame's own cars the whole rental is Hayame's.">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="py-2 pr-3">Paid</th><th className="py-2 pr-3">Renter</th><th className="py-2 pr-3">Host · car</th><th className="py-2 pr-3">Trip</th>
                  <th className="py-2 pr-3 text-right">Collected</th><th className="py-2 pr-3 text-right">Service fee</th><th className="py-2 pr-3 text-right">Deposit</th>
                  <th className="py-2 pr-3 text-right">Paystack (est.)</th><th className="py-2 pr-3 text-right">Host earns</th><th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {snapshot.bookings.slice(0, 500).map((line) => (
                  <tr key={line.id}>
                    <td className="py-2 pr-3 whitespace-nowrap">{line.paid_at ? day(line.paid_at) : "N/A"}</td>
                    <td className="py-2 pr-3">{line.renter_name}</td>
                    <td className="py-2 pr-3">{line.host_name}<span className="block text-xs text-gray-500">{line.car_title}</span></td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <Link href={`/admin/bookings/${line.id}`} className="font-semibold text-[#0A2B54] hover:underline">
                        {day(line.start_date)} to {day(line.end_date)}
                      </Link>
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold">{cedis(line.collected)}</td>
                    <td className="py-2 pr-3 text-right">{cedis(line.service_fee)}</td>
                    <td className="py-2 pr-3 text-right">{cedis(line.deposit)}</td>
                    <td className="py-2 pr-3 text-right">{cedis(line.paystack_fee_estimate)}</td>
                    <td className="py-2 pr-3 text-right font-semibold">{line.hayame_owned ? <span className="text-xs font-semibold text-gray-500">Hayame&apos;s car</span> : line.state ? cedis(line.host_net) : "N/A"}</td>
                    <td className="py-2">
                      {line.state && line.hayame_owned ? (
                        <span className="rounded-full bg-[#0A2B54]/10 px-2 py-1 text-xs font-semibold text-[#0A2B54]">Hayame revenue</span>
                      ) : line.state ? (
                        <span className={`rounded-full px-2 py-1 text-xs font-semibold ${STATE_LABEL[line.state].className}`}>{STATE_LABEL[line.state].label}</span>
                      ) : (
                        <span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-700">{line.payment_status === "refunded" ? "Refunded" : line.status}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {snapshot.bookings.length > 500 ? <p className="mt-3 text-xs text-gray-500">Showing the latest 500. Download the CSV for all of them.</p> : null}
        </Panel>
      ) : null}
    </div>
  );
}
