// Registers every saved host payout account with Paystack as a transfer
// recipient, for accounts saved before that happened automatically.
//
//   npx tsx --env-file=.env.local scripts/register-payout-recipients.ts          (shows what it would do)
//   npx tsx --env-file=.env.local scripts/register-payout-recipients.ts --apply  (does it)
//
// Safe to run again: accounts that already have a recipient are skipped.
// It moves no money. It only tells Paystack where each host is paid.
import { createClient } from "@supabase/supabase-js";

const apply = process.argv.includes("--apply");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const secret = process.env.PAYSTACK_SECRET_KEY;
if (!url || !key || !secret) throw new Error("Missing Supabase or Paystack settings in .env.local");

const db = createClient(url, key, { auth: { persistSession: false } });

async function main() {
  const { data: methods, error } = await db.from("host_payout_methods").select("*");
  if (error) throw error;
  let done = 0;
  for (const method of methods ?? []) {
    const label = `${method.provider_name} ending ${String(method.account_number).slice(-4)}`;
    if (method.paystack_recipient_code) {
      console.log(`skip   ${label}: already registered`);
      continue;
    }
    if (!apply) {
      console.log(`would  register ${label}`);
      continue;
    }
    const res = await fetch("https://api.paystack.co/transferrecipient", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        type: method.method === "mobile_money" ? "mobile_money" : "ghipss",
        name: method.account_name,
        account_number: method.account_number,
        bank_code: method.provider_code,
        currency: "GHS",
        description: "Hayame host payout",
        metadata: { host_id: method.host_id },
      }),
    });
    const payload = (await res.json().catch(() => null)) as any;
    const code = String(payload?.data?.recipient_code ?? "");
    if (!res.ok || payload?.status === false || !code) {
      console.log(`FAILED ${label}: ${payload?.message ?? res.status}`);
      continue;
    }
    const { error: saveError } = await db.from("host_payout_methods").update({ paystack_recipient_code: code }).eq("id", method.id);
    if (saveError) throw saveError;
    done += 1;
    console.log(`ok     ${label}: registered`);
  }
  console.log(apply ? `Registered ${done} account(s).` : "Nothing was changed. Add --apply to register them.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
