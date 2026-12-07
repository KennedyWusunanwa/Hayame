/**
 * Car location on the map (app release 2.7): the emails, by hand.
 *
 * Dry run by default: lists who would get what and sends nothing.
 *
 *   EMAIL_BASE_URL=https://www.hayamegh.com npx tsx --tsconfig <tsconfig that maps "server-only" to an empty file> scripts/send-car-location-emails.ts
 *   ... --write-previews <folder>   writes the four emails as HTML files
 *   ... --test <address>            sends all four, marked [Test], to that one address
 *   ... --send-hosts                sends the BEFORE-launch email to every host (once each)
 *   ... --release-status            what the daily release job would do now
 *
 * The "the new app is here" email to everyone is not sent from here: the daily
 * cron /api/cron/app-release-emails sends it once the App Store shows 2.7.
 */
import { writeFileSync } from "node:fs";
import {
  CAR_LOCATION_RELEASE,
  loadCampaignRecipients,
  runReleaseEmails,
} from "@/lib/car-location-campaign";
import { buildCarLocationHostEmail, buildCarLocationRenterEmail, sendEmailSafe } from "@/lib/email";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const valueOf = (name: string) => {
  const index = args.indexOf(name);
  const value = index >= 0 ? args[index + 1] : undefined;
  if (index >= 0 && (!value || value.startsWith("--"))) throw new Error(`${name} needs a value`);
  return value;
};

const BEFORE_KEY = `${CAR_LOCATION_RELEASE.key}:hosts-before`;
const SAMPLE_CARS = [
  { id: "00000000-0000-0000-0000-000000000001", title: "Toyota RAV4 2020" },
  { id: "00000000-0000-0000-0000-000000000002", title: "Honda CR-V 2022" },
];

function samples() {
  return {
    "host-before": buildCarLocationHostEmail({ fullName: "Kofi Mensah", carsNeedingPin: SAMPLE_CARS, hasListings: true, stage: "before-launch" }),
    "host-before-no-cars": buildCarLocationHostEmail({ fullName: "Kofi Mensah", carsNeedingPin: [], hasListings: false, stage: "before-launch" }),
    "host-live": buildCarLocationHostEmail({ fullName: "Kofi Mensah", carsNeedingPin: SAMPLE_CARS, hasListings: true, stage: "app-live" }),
    "renter-live": buildCarLocationRenterEmail({ fullName: "Ama Owusu" }),
  };
}

function strayLinks(html: string) {
  return Array.from(html.matchAll(/(?:href|src)="([^"]+)"/g))
    .map((match) => match[1])
    .filter((url) => !/^https:\/\/(www\.)?(hayamegh\.com|apps\.apple\.com)(\/|$)/.test(url) && !url.startsWith("mailto:"));
}

async function main() {
  const db = createSupabaseAdminClient() as any;
  const emails = samples();
  const stray = Object.values(emails).flatMap((email) => strayLinks(email.html));

  const folder = valueOf("--write-previews");
  if (folder) {
    for (const [name, email] of Object.entries(emails)) {
      writeFileSync(`${folder}/${name}.html`, `<meta charset="utf-8"><title>${email.subject}</title>${email.html}`);
    }
    console.log(`Previews written to ${folder}`);
  }

  const testAddress = valueOf("--test");
  if (testAddress) {
    if (stray.length) throw new Error(`Refusing to send: the email links to ${stray[0]}. Set EMAIL_BASE_URL=https://www.hayamegh.com.`);
    for (const [name, email] of Object.entries(emails)) {
      const result: any = await sendEmailSafe({ to: testAddress, ...email, subject: `[Test: ${name}] ${email.subject}` });
      console.log(`test ${name}: ${result?.error ? "FAILED" : result?.skipped ? "skipped (no mail settings)" : "sent"}`);
    }
  }

  const { hosts, others, leftOut } = await loadCampaignRecipients(db);
  console.log(`Hosts: ${hosts.length}; renters and others: ${others.length}; left out (test, banned, Hayame fleet): ${leftOut}`);
  for (const host of hosts) {
    console.log(`  ${host.fullName ?? "(no name)"}: ${host.carsNeedingPin.length} car(s) without a location${host.hasListings ? "" : " (no listings)"}`);
  }

  if (flag("--send-hosts")) {
    if (stray.length) throw new Error(`Refusing to send: the email links to ${stray[0]}. Set EMAIL_BASE_URL=https://www.hayamegh.com.`);
    let sent = 0;
    const failed: string[] = [];
    for (const host of hosts) {
      const result: any = await sendEmailSafe({
        to: host.email,
        ...buildCarLocationHostEmail({
          fullName: host.fullName,
          carsNeedingPin: host.carsNeedingPin,
          hasListings: host.hasListings,
          stage: "before-launch",
        }),
        idempotencyKey: `${BEFORE_KEY}:${host.id}`,
      });
      if (!result || result.skipped || result.error) failed.push(host.fullName ?? host.id);
      else sent += 1;
      await new Promise((resolve) => setTimeout(resolve, 600)); // the mail provider's rate limit
    }
    console.log(`Before-launch host emails sent: ${sent}; failed: ${failed.length ? failed.join(", ") : 0}`);
  } else {
    console.log("Host emails: dry run, nothing was sent (--send-hosts sends them).");
  }

  if (flag("--release-status")) {
    console.log("Release job now:", await runReleaseEmails(db, { dryRun: true }));
  }
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
