/**
 * Tells everyone what changed in the November 2026 update (minimum trips, trips
 * from tomorrow, Greater Accra-only cars, buses, the easier listing form):
 *   - hosts get the hosting version, everyone else the renting version, by email
 *   - with --announce, a notice inside the apps plus a push notification
 *
 * Dry run by default: it prints who would get what and sends nothing.
 *
 *   EMAIL_BASE_URL=https://www.hayamegh.com npx tsx --tsconfig <tsconfig that maps "server-only" to an empty file> scripts/send-whats-new.ts
 *   ... scripts/send-whats-new.ts --write-previews <folder>   writes whats-new-renter.html and whats-new-host.html there
 *   ... scripts/send-whats-new.ts --send                      sends the emails
 *   ... scripts/send-whats-new.ts --announce                  publishes the in-app notice and the push
 *
 * Send it once the app update is in the App Store and the new APK is on the
 * website: the email asks people to update. Safe to run twice within a day:
 * every email carries an idempotency key, and the notice is published once.
 */
import { writeFileSync } from "node:fs";
import { buildAdminBroadcastEmail, ctaButton, sendEmailSafe } from "@/lib/email";
import { sendBroadcastPushNotifications } from "@/lib/push";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const CAMPAIGN = "whats-new-2026-11";
const SUBJECT = "What's new on Hayame";
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);

const SITE = (process.env.EMAIL_BASE_URL ?? "https://www.hayamegh.com").replace(/\/$/, "");
const IOS_URL = "https://apps.apple.com/gh/app/hayame/id6760410961";
const APK_URL = `${SITE}/downloads/hayame-android.apk`;
/** Opens the App Store on an iPhone and downloads the APK on Android. */
const GET_APP_URL = `${SITE}/get-app`;

const UPDATE_LINE =
  "To get all of this, update the Hayame app with the button for your phone below. Then open Settings in the app and tap Replay all tips for a short tour of what is new.";

const RENTER_BODY = [
  "We have made booking a car on Hayame clearer. Here is what has changed:",
  [
    "• Minimum trip. Each host chooses the shortest trip they accept, for example 2 or 3 days. You see it on the car's page before you pick your dates.",
    "• Trips start from tomorrow. Hosts need a day to prepare the car, so the earliest pick-up is the next day.",
    "• Some cars stay within Greater Accra. The car's page says so, and you choose where you will drive when you book. Cars that can travel may add the host's charge for other regions, shown before you pay.",
    "• The host confirms each booking. After you pay, the host approves your request and you get a message as soon as they do.",
    "• Buses are now on Hayame. Choose Bus on the Home screen or in search when you need more seats.",
  ].join("\n\n"),
  UPDATE_LINE,
].join("\n\n");

const HOST_BODY = [
  "We have made listing and managing your car on Hayame easier. Here is what has changed:",
  [
    "• Minimum trip. Choose the shortest trip you accept with one tap: 2, 3, 4 or 5 days, or more. Guests cannot book a shorter trip.",
    "• Trips outside Greater Accra. Keep your car within Greater Accra, or allow other regions and add a one-time charge for those trips. Both now sit on the Pricing step, right under your daily price.",
    "• Your daily price is no longer filled in for you. You type your own price, so nothing goes live at the wrong rate.",
    "• Find your brand and model by typing a few letters instead of scrolling the whole list.",
    "• Fix any detail from the Review page with one tap. You come straight back to Review.",
    "• Buses can list up to 60 seats and vans up to 15.",
    "• Every booking waits for your approval, unless you turn on Instant Book for a car.",
    "• Pick-ups start from the next day, so you always have time to prepare the car.",
  ].join("\n\n"),
  "Please take a minute to open each of your listings and check the daily price and the minimum trip. If you hand cars over at a fixed place, add your pick-up point to the description.",
  UPDATE_LINE,
].join("\n\n");

const NOTICE = {
  title: SUBJECT,
  body: "Minimum trips, trips from tomorrow, cars that stay in Greater Accra, and buses. Update the app, then tap Settings > Replay all tips for a short tour.",
  cta_label: "Update now",
  cta_url: GET_APP_URL,
};

function buildEmail(audience: "renter" | "host", fullName?: string | null) {
  const email = buildAdminBroadcastEmail({
    subject: SUBJECT,
    body: audience === "host" ? HOST_BODY : RENTER_BODY,
    fullName,
    ctaUrl: IOS_URL,
    ctaLabel: "Update on iPhone",
  });
  // Two buttons: the App Store for iPhone, the APK itself for Android.
  const iosButton = ctaButton(IOS_URL, "Update on iPhone");
  if (!email.html.includes(iosButton)) throw new Error("email layout changed: button not found");
  return {
    ...email,
    html: email.html.replace(iosButton, iosButton + ctaButton(APK_URL, "Download for Android")),
    text: email.text.replace(
      `Update on iPhone: ${IOS_URL}`,
      `Update on iPhone: ${IOS_URL}\nDownload for Android: ${APK_URL}`,
    ),
  };
}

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

  // Test and reserved addresses never get mail.
  const real = users.filter((user) => !/@(example\.(com|org|net)|test\.|localhost|resend\.dev)|\.test$|\.invalid$/i.test(user.email));
  const hosts = real.filter((user) => profileById.get(user.id)?.is_host === true);
  const renters = real.filter((user) => profileById.get(user.id)?.is_host !== true);

  console.log(`Accounts with an email: ${users.length} (${users.length - real.length} test addresses left out)`);
  console.log(`  hosts  -> hosting version: ${hosts.length}`);
  console.log(`  others -> renting version: ${renters.length}`);

  // Links must point at the live site, never at a development machine.
  const sample = buildEmail("renter").html;
  const strayLinks = Array.from(sample.matchAll(/(?:href|src)="([^"]+)"/g)).map((match) => match[1])
    .filter((url) => !/^https:\/\/(www\.)?(hayamegh\.com|youtube\.com|apps\.apple\.com)(\/|$)/.test(url) && !url.startsWith("mailto:"));
  if (GET_APP_URL.startsWith("http://") || !/hayamegh\.com/.test(GET_APP_URL)) strayLinks.push(GET_APP_URL);

  const previewIndex = args.indexOf("--write-previews");
  if (previewIndex >= 0) {
    const folder = args[previewIndex + 1];
    if (!folder || folder.startsWith("--")) throw new Error("--write-previews needs a folder");
    writeFileSync(`${folder}/whats-new-renter.html`, `<meta charset="utf-8">${buildEmail("renter", "Ama Owusu").html}`);
    writeFileSync(`${folder}/whats-new-host.html`, `<meta charset="utf-8">${buildEmail("host", "Kofi Mensah").html}`);
    console.log(`Previews written to ${folder}/whats-new-*.html`);
  }

  if (flag("--send")) {
    if (strayLinks.length) {
      throw new Error(`Refusing to send: the email links to ${strayLinks[0]}. Set EMAIL_BASE_URL=https://www.hayamegh.com.`);
    }
    let sent = 0;
    const failed: string[] = [];
    for (const [audience, list] of [["host", hosts], ["renter", renters]] as const) {
      for (const user of list) {
        const result: any = await sendEmailSafe({
          to: user.email,
          ...buildEmail(audience, profileById.get(user.id)?.full_name),
          idempotencyKey: `${CAMPAIGN}:${user.id}`,
        });
        if (!result || result.skipped || result.error) failed.push(user.id);
        else sent += 1;
        await new Promise((resolve) => setTimeout(resolve, 600)); // stay under the mail provider's rate limit
      }
    }
    console.log(`Emails sent: ${sent}; failed: ${failed.length}`);
  } else {
    console.log("\nEmails: dry run, nothing was sent.");
  }

  if (flag("--announce")) {
    const { data: existing } = await admin.from("app_announcements").select("id").eq("created_by", CAMPAIGN).limit(1);
    if (existing?.length) {
      console.log("In-app notice: already published, left as it is.");
    } else {
      const publishedAt = new Date().toISOString();
      const { data: announcement, error } = await admin.from("app_announcements").insert({
        ...NOTICE,
        category: "system",
        delivery: "both",
        audience: "all",
        show_once: true,
        published_at: publishedAt,
        updated_at: publishedAt,
        created_by: CAMPAIGN,
      }).select("id").single();
      if (error) throw error;
      const push = await sendBroadcastPushNotifications({
        adminClient: admin,
        title: NOTICE.title,
        body: NOTICE.body,
        collapseId: `announcement:${announcement.id}`,
        // A "system" notice: the same preference the admin page uses for them.
        preferenceKey: "account_security",
        notificationCategory: "account_security",
        data: { type: "announcement", announcementId: announcement.id, category: "system", ctaUrl: GET_APP_URL },
      });
      console.log(`In-app notice published (${announcement.id}); push delivered to ${push.delivered} of ${push.attempted} devices.`);
    }
  } else {
    console.log("In-app notice and push: not requested (--announce).");
  }
  process.exit(0);
}

main().catch((error) => { console.error(error); process.exit(1); });
