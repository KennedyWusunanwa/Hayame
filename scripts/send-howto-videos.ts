/**
 * Tells everyone about the how-to videos:
 *   - an email to each account (hosts get the hosting video, everyone else the renting one)
 *   - an in-app announcement plus a push notification introducing the YouTube channel
 *
 * Dry run by default: it prints who would get what and sends nothing.
 *
 *   npx tsx --tsconfig <tsconfig that maps "server-only" to an empty file> scripts/send-howto-videos.ts
 *   ... scripts/send-howto-videos.ts --preview you@example.com    one copy of each email to that address
 *   ... scripts/send-howto-videos.ts --send-emails
 *   ... scripts/send-howto-videos.ts --send-push                  only people who switched on news
 *   ... scripts/send-howto-videos.ts --send-push --push-everyone  everyone with the app
 *
 * Run it with EMAIL_BASE_URL=https://www.hayamegh.com: a local .env points the links at the
 * development machine, and the script refuses to send mail whose links are not on the live site.
 *
 * Safe to run twice: every email carries an idempotency key, and the push is refused if the
 * announcement already exists.
 */
import { writeFileSync } from "node:fs";
import { buildHowToVideoEmail, sendEmailSafe } from "@/lib/email";
import { getUsersAllowedForPreference } from "@/lib/notifications";
import { sendBroadcastPushNotifications } from "@/lib/push";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { YOUTUBE_CHANNEL_URL } from "@/lib/support";

const CAMPAIGN = "howto-videos-2026-11";
const PUSH = {
  title: "Hayame is on YouTube",
  body: "New 1-minute videos show how to rent a car and how to earn with yours. Watch them on our channel.",
  ctaLabel: "Watch on YouTube",
};

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const everyone = flag("--push-everyone");
const previewTo = args.includes("--preview") ? args[args.indexOf("--preview") + 1] : null;

async function main() {
  const admin = createSupabaseAdminClient() as any;

  // Every account with an email address.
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
  const real = users.filter((user) => !/@(example\.(com|org|net)|test\.|localhost)|\.test$|\.invalid$/i.test(user.email));
  const hosts = real.filter((user) => profileById.get(user.id)?.is_host === true);
  const renters = real.filter((user) => profileById.get(user.id)?.is_host !== true);

  const { data: tokens } = await admin.from("mobile_push_tokens").select("user_id");
  const deviceUsers: string[] = Array.from(new Set((tokens ?? []).map((row: any) => String(row.user_id)).filter(Boolean)));
  const pushUsers = await getUsersAllowedForPreference({ admin, userIds: deviceUsers, preferenceKey: "news_announcements" });

  console.log(`Accounts with an email: ${users.length} (${users.length - real.length} test addresses left out)`);
  console.log(`  hosts   -> hosting video email: ${hosts.length}`);
  console.log(`  others  -> renting video email: ${renters.length}`);
  console.log(`Devices registered for push: ${(tokens ?? []).length} (${deviceUsers.length} people)`);
  console.log(`  of those, opted in to news: ${pushUsers.length}`);

  if (flag("--write-previews")) {
    for (const audience of ["renter", "host"] as const) {
      writeFileSync(`/tmp/howto-email-${audience}.html`, buildHowToVideoEmail({ audience, fullName: "Ama Owusu" }).html);
    }
  }

  // Links must point at the live site, never at a development machine.
  const sample = buildHowToVideoEmail({ audience: "renter", fullName: null }).html;
  const strayLinks = Array.from(sample.matchAll(/(?:href|src)="([^"]+)"/g)).map((match) => match[1])
    .filter((url) => !/^https:\/\/(www\.)?(hayamegh\.com|youtube\.com|apps\.apple\.com)(\/|$)/.test(url) && !url.startsWith("mailto:"));
  if (strayLinks.length && (previewTo || flag("--send-emails"))) {
    throw new Error(`Refusing to send: the email links to ${strayLinks[0]}. Set EMAIL_BASE_URL=https://www.hayamegh.com.`);
  }

  if (previewTo) {
    for (const audience of ["renter", "host"] as const) {
      const result = await sendEmailSafe({ to: previewTo, ...buildHowToVideoEmail({ audience, fullName: null }) });
      console.log(`preview ${audience}:`, JSON.stringify(result));
    }
  }

  if (flag("--send-emails")) {
    let sent = 0;
    const failed: string[] = [];
    for (const [audience, list] of [["host", hosts], ["renter", renters]] as const) {
      for (const user of list) {
        const result: any = await sendEmailSafe({
          to: user.email,
          ...buildHowToVideoEmail({ audience, fullName: profileById.get(user.id)?.full_name }),
          idempotencyKey: `${CAMPAIGN}:${user.id}`,
        });
        if (!result || result.skipped || result.error) failed.push(user.id);
        else sent += 1;
        await new Promise((resolve) => setTimeout(resolve, 600)); // stay under the mail provider's rate limit
      }
    }
    console.log(`Emails sent: ${sent}; failed: ${failed.length}`);
  }

  if (flag("--send-push")) {
    const { data: existing } = await admin.from("app_announcements").select("id").eq("created_by", CAMPAIGN).limit(1);
    if (existing?.length) {
      console.log("Push already sent for this campaign; not sending again.");
    } else {
      const now = new Date().toISOString();
      const { data: announcement, error } = await admin
        .from("app_announcements")
        .insert({
          title: PUSH.title, body: PUSH.body, category: everyone ? "system" : "news", delivery: "both", audience: "all", show_once: true,
          cta_label: PUSH.ctaLabel, cta_url: YOUTUBE_CHANNEL_URL, published_at: now, created_by: CAMPAIGN, updated_at: now,
        })
        .select("id")
        .single();
      if (error) throw error;
      const result = await sendBroadcastPushNotifications({
        adminClient: admin, title: PUSH.title, body: PUSH.body,
        collapseId: `announcement:${announcement.id}`,
        preferenceKey: everyone ? null : "news_announcements", notificationCategory: everyone ? "admin_message" : "news_announcements",
        data: { type: "announcement", announcementId: announcement.id, category: everyone ? "system" : "news", ctaUrl: YOUTUBE_CHANNEL_URL },
      });
      console.log("Announcement published; push:", JSON.stringify(result));
    }
  }

  if (!previewTo && !flag("--send-emails") && !flag("--send-push")) console.log("\nDry run: nothing was sent.");
}

main().catch((error) => { console.error(error); process.exit(1); });
