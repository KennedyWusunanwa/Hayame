/**
 * Sends everyone the guide to using Hayame, with the YouTube how-to videos:
 *   - hosts get the hosting videos (app and website)
 *   - everyone else gets the renting videos (app and website), and those who have
 *     not verified their identity are asked to do it
 *
 * Dry run by default: it prints who would get what and sends nothing.
 *
 *   EMAIL_BASE_URL=https://www.hayamegh.com npx tsx --tsconfig <tsconfig that maps "server-only" to an empty file> scripts/send-getting-started.ts
 *   ... scripts/send-getting-started.ts --write-previews     writes /tmp/getting-started-*.html
 *   ... scripts/send-getting-started.ts --send
 *
 * Safe to run twice within a day: every email carries an idempotency key.
 */
import { writeFileSync } from "node:fs";
import { buildHostApplicationDecisionEmail, buildHowToVideoEmail, sendEmailSafe } from "@/lib/email";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const CAMPAIGN = "getting-started-2026-11";
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);

async function main() {
  const admin = createSupabaseAdminClient() as any;

  const users: { id: string; email: string }[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const user of data.users) {
      if (user.email && !user.banned_until && !(user as any).deleted_at) users.push({ id: user.id, email: user.email });
    }
    if (data.users.length < 1000) break;
  }
  const { data: profiles, error: profileError } = await admin.from("profiles").select("id,full_name,is_host");
  if (profileError) throw profileError;
  const profileById = new Map<string, { full_name: string | null; is_host: boolean | null }>(
    (profiles ?? []).map((row: any) => [row.id, row]),
  );
  const { data: verifications, error: verificationError } = await admin.from("renter_verifications").select("user_id,status");
  if (verificationError) throw verificationError;
  // Approved, or sent in and waiting for our review: neither needs asking.
  const verifiedOrWaiting = new Set<string>(
    (verifications ?? []).filter((row: any) => row.status === "approved" || row.status === "pending").map((row: any) => String(row.user_id)),
  );

  // Test and reserved addresses never get mail.
  const real = users.filter((user) => !/@(example\.(com|org|net)|test\.|localhost)|\.test$|\.invalid$/i.test(user.email));
  const hosts = real.filter((user) => profileById.get(user.id)?.is_host === true);
  const renters = real.filter((user) => profileById.get(user.id)?.is_host !== true);
  const toVerify = renters.filter((user) => !verifiedOrWaiting.has(user.id));

  console.log(`Accounts with an email: ${users.length} (${users.length - real.length} test addresses left out)`);
  console.log(`  hosts  -> hosting videos: ${hosts.length}`);
  console.log(`  others -> renting videos: ${renters.length}`);
  console.log(`     of those, asked to verify their identity: ${toVerify.length}`);
  console.log(`     already verified or waiting for review:   ${renters.length - toVerify.length}`);

  // Links must point at the live site, never at a development machine.
  const sample = buildHowToVideoEmail({ audience: "renter", fullName: null, askToVerify: true }).html;
  const strayLinks = Array.from(sample.matchAll(/(?:href|src)="([^"]+)"/g)).map((match) => match[1])
    .filter((url) => !/^https:\/\/(www\.)?(hayamegh\.com|youtube\.com|apps\.apple\.com)(\/|$)/.test(url) && !url.startsWith("mailto:"));

  if (flag("--write-previews")) {
    writeFileSync("/tmp/getting-started-renter-verify.html", buildHowToVideoEmail({ audience: "renter", fullName: "Ama Owusu", askToVerify: true }).html);
    writeFileSync("/tmp/getting-started-renter.html", buildHowToVideoEmail({ audience: "renter", fullName: "Ama Owusu" }).html);
    writeFileSync("/tmp/getting-started-host.html", buildHowToVideoEmail({ audience: "host", fullName: "Kofi Mensah" }).html);
    writeFileSync("/tmp/getting-started-welcome.html", buildHowToVideoEmail({ audience: "renter", fullName: "Ama Owusu", welcome: true, askToVerify: true }).html);
    writeFileSync("/tmp/getting-started-host-approved.html", buildHostApplicationDecisionEmail({ approved: true, hostName: "Kofi Mensah" }).html);
    console.log("Previews written to /tmp/getting-started-*.html");
  }

  if (flag("--send")) {
    if (strayLinks.length) {
      throw new Error(`Refusing to send: the email links to ${strayLinks[0]}. Set EMAIL_BASE_URL=https://www.hayamegh.com.`);
    }
    const verifySet = new Set(toVerify.map((user) => user.id));
    let sent = 0;
    const failed: string[] = [];
    for (const [audience, list] of [["host", hosts], ["renter", renters]] as const) {
      for (const user of list) {
        const result: any = await sendEmailSafe({
          to: user.email,
          ...buildHowToVideoEmail({
            audience,
            fullName: profileById.get(user.id)?.full_name,
            askToVerify: audience === "renter" && verifySet.has(user.id),
          }),
          idempotencyKey: `${CAMPAIGN}:${user.id}`,
        });
        if (!result || result.skipped || result.error) failed.push(user.id);
        else sent += 1;
        await new Promise((resolve) => setTimeout(resolve, 600)); // stay under the mail provider's rate limit
      }
    }
    console.log(`Emails sent: ${sent}; failed: ${failed.length}`);
  } else {
    console.log("\nDry run: nothing was sent.");
  }
  process.exit(0);
}

main().catch((error) => { console.error(error); process.exit(1); });
