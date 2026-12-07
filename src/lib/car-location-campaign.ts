// The car-location emails that go with app release 2.7:
//   - before the release, hosts are asked to mark where each car is kept
//     (scripts/send-car-location-emails.ts, run by hand);
//   - once version 2.7 (or later) is in the App Store, everyone is told it is
//     here: hosts get the host version, everyone else the renter version. A
//     daily cron (/api/cron/app-release-emails) watches the App Store and sends
//     it once, by itself.
//
// Progress is kept in one JSON file in the private "app-config" Storage bucket
// (the same bucket as the seasonal themes), so no SQL has to be run and a run
// that stops part-way carries on where it left off the next day.
import "server-only";
import { createHash } from "node:crypto";
import {
  buildAdminBroadcastEmail,
  buildCarLocationHostEmail,
  buildCarLocationRenterEmail,
  sendAdminNotificationSafe,
  sendEmailBatchSafe,
  type CarNeedingPin,
} from "@/lib/email";
import { isHayameFleetUser } from "@/lib/payouts";

export const CAR_LOCATION_RELEASE = {
  key: "app-2.7-car-maps",
  /** The iPhone version that carries the maps. */
  iosVersion: "2.7",
  appStoreId: "6760410961",
};

const BUCKET = "app-config";
const OBJECT = `campaigns/${CAR_LOCATION_RELEASE.key}.json`;
const BATCH_SIZE = 50;

/** Test and reserved addresses never get mail. */
const TEST_ADDRESS = /@(example\.(com|org|net)|test\.|localhost|resend\.dev)|\.test$|\.invalid$/i;

export type CampaignRecipient = {
  id: string;
  email: string;
  fullName: string | null;
  isHost: boolean;
  hasListings: boolean;
  carsNeedingPin: CarNeedingPin[];
};

type CampaignState = {
  sentUserIds: string[];
  startedAt?: string;
  finishedAt?: string;
  storeVersion?: string;
  lastError?: string;
};

/**
 * Everyone with an email, split into hosts and everyone else. Hayame's own
 * fleet accounts, banned and deleted accounts and test addresses are left out.
 * A host is anyone marked as a host or who has listed a car.
 */
export async function loadCampaignRecipients(db: any) {
  const users: any[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < 1000) break;
  }
  const [{ data: profiles, error: profileError }, { data: cars, error: carError }, { data: pins, error: pinError }] =
    await Promise.all([
      db.from("profiles").select("id,full_name,is_host"),
      db.from("cars").select("id,owner_id,title,approval_status,created_at"),
      db.from("car_locations").select("car_id"),
    ]);
  if (profileError) throw profileError;
  if (carError) throw carError;
  if (pinError) throw pinError;

  const profileById = new Map<string, any>((profiles ?? []).map((row: any) => [row.id, row]));
  const pinned = new Set<string>((pins ?? []).map((row: any) => row.car_id));
  const carsByOwner = new Map<string, any[]>();
  for (const car of (cars ?? []) as any[]) {
    if (String(car.approval_status ?? "").toLowerCase() === "rejected") continue;
    const list = carsByOwner.get(car.owner_id) ?? [];
    list.push(car);
    carsByOwner.set(car.owner_id, list);
  }

  let leftOut = 0;
  const hosts: CampaignRecipient[] = [];
  const others: CampaignRecipient[] = [];
  for (const user of users) {
    const email = String(user.email ?? "").trim();
    if (!email || user.banned_until || user.deleted_at || TEST_ADDRESS.test(email) || isHayameFleetUser(user)) {
      leftOut += 1;
      continue;
    }
    const profile = profileById.get(user.id);
    const ownCars = (carsByOwner.get(user.id) ?? []).sort((a, b) =>
      String(a.created_at).localeCompare(String(b.created_at)),
    );
    const recipient: CampaignRecipient = {
      id: user.id,
      email,
      fullName: profile?.full_name ?? null,
      isHost: profile?.is_host === true || ownCars.length > 0,
      hasListings: ownCars.length > 0,
      carsNeedingPin: ownCars
        .filter((car) => !pinned.has(car.id))
        .map((car) => ({ id: car.id, title: String(car.title ?? "Your car") })),
    };
    (recipient.isHost ? hosts : others).push(recipient);
  }
  return { hosts, others, leftOut };
}

/** The version the App Store shows (Ghana storefront), or null if it cannot be read. */
export async function appStoreVersion(): Promise<string | null> {
  try {
    const res = await fetch(
      `https://itunes.apple.com/lookup?id=${CAR_LOCATION_RELEASE.appStoreId}&country=gh&t=${Date.now()}`,
      { cache: "no-store", signal: AbortSignal.timeout(8_000) },
    );
    if (!res.ok) return null;
    const json = await res.json();
    const version = json?.results?.[0]?.version;
    return typeof version === "string" ? version : null;
  } catch {
    return null;
  }
}

/** "2.10" is later than "2.9". */
export function versionAtLeast(version: string, minimum: string) {
  const a = version.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const b = minimum.split(".").map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return true;
}

async function readState(): Promise<CampaignState> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("storage not configured");
  const res = await fetch(`${url}/storage/v1/object/authenticated/${BUCKET}/${OBJECT}?v=${Date.now()}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Cache-Control": "no-cache" },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  // No file yet: nothing has been sent.
  if (res.status === 400 || res.status === 404) return { sentUserIds: [] };
  if (!res.ok) throw new Error(`could not read campaign progress (${res.status})`);
  const json = await res.json();
  return { ...json, sentUserIds: Array.isArray(json?.sentUserIds) ? json.sentUserIds : [] };
}

async function writeState(db: any, state: CampaignState) {
  const { error: bucketError } = await db.storage.createBucket(BUCKET, { public: false });
  if (bucketError && !/already exists|duplicate/i.test(bucketError.message ?? "")) throw bucketError;
  const { error } = await db.storage
    .from(BUCKET)
    .upload(OBJECT, new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }), {
      upsert: true,
      contentType: "application/json",
      cacheControl: "0",
    });
  if (error) throw error;
}

export function buildReleaseEmail(recipient: CampaignRecipient) {
  return recipient.isHost
    ? buildCarLocationHostEmail({
        fullName: recipient.fullName,
        carsNeedingPin: recipient.carsNeedingPin,
        hasListings: recipient.hasListings,
        stage: "app-live",
      })
    : buildCarLocationRenterEmail({ fullName: recipient.fullName });
}

export type ReleaseRunResult =
  | { status: "done"; finishedAt?: string }
  | { status: "switched-off" }
  | { status: "waiting"; storeVersion: string | null; needs: string }
  | { status: "ready"; storeVersion: string; hosts: number; others: number; pending: number }
  | { status: "sent"; storeVersion: string; sentNow: number; remaining: number; error?: string };

/**
 * Sends the "the new app is here" emails once the App Store shows the release.
 * Safe to call every day: it does nothing until then, and nothing after it has
 * finished. With dryRun it only reports what it would do.
 */
export async function runReleaseEmails(
  db: any,
  options: { dryRun?: boolean; budgetMs?: number; ignoreStoreVersion?: boolean } = {},
): Promise<ReleaseRunResult> {
  const started = Date.now();
  const budgetMs = options.budgetMs ?? 45_000;
  if ((process.env.APP_RELEASE_EMAILS ?? "").trim().toLowerCase() === "off") return { status: "switched-off" };

  const state = await readState();
  if (state.finishedAt) return { status: "done", finishedAt: state.finishedAt };

  const storeVersion = await appStoreVersion();
  const live = storeVersion !== null && versionAtLeast(storeVersion, CAR_LOCATION_RELEASE.iosVersion);
  if (!live && !options.ignoreStoreVersion) {
    return { status: "waiting", storeVersion, needs: CAR_LOCATION_RELEASE.iosVersion };
  }

  const { hosts, others } = await loadCampaignRecipients(db);
  const sent = new Set(state.sentUserIds);
  const pending = [...hosts, ...others].filter((recipient) => !sent.has(recipient.id));
  if (options.dryRun) {
    return { status: "ready", storeVersion: storeVersion ?? "?", hosts: hosts.length, others: others.length, pending: pending.length };
  }

  state.startedAt ??= new Date().toISOString();
  state.storeVersion = storeVersion ?? undefined;
  let sentNow = 0;
  let error: string | undefined;
  for (let index = 0; index < pending.length; index += BATCH_SIZE) {
    if (Date.now() - started > budgetMs) break;
    const chunk = pending.slice(index, index + BATCH_SIZE);
    const key = `${CAR_LOCATION_RELEASE.key}:${createHash("sha1").update(chunk.map((r) => r.id).join(",")).digest("hex")}`;
    const result = await sendEmailBatchSafe(
      chunk.map((recipient) => {
        const email = buildReleaseEmail(recipient);
        return { to: recipient.email, subject: email.subject, html: email.html, text: email.text };
      }),
      key,
    );
    if (!result.ok) {
      error = result.error instanceof Error ? result.error.message : JSON.stringify(result.error);
      break;
    }
    state.sentUserIds.push(...chunk.map((recipient) => recipient.id));
    sentNow += chunk.length;
    await writeState(db, state);
  }

  const remaining = pending.length - sentNow;
  if (remaining === 0) state.finishedAt = new Date().toISOString();
  state.lastError = error;
  await writeState(db, state);

  if (remaining === 0 || error) {
    await sendAdminNotificationSafe({
      template: buildAdminBroadcastEmail({
        subject: remaining === 0 ? "App release emails sent" : "App release emails stopped",
        body:
          remaining === 0
            ? `The App Store now shows Hayame ${storeVersion}. The "new app is here" emails went out: ${state.sentUserIds.length} in total (${hosts.length} hosts, ${others.length} renters and others).`
            : `The App Store shows Hayame ${storeVersion}, but sending stopped after ${state.sentUserIds.length} emails: ${error}. The daily job will try the rest again tomorrow.`,
      }),
      idempotencyKey: `${CAR_LOCATION_RELEASE.key}:admin:${remaining === 0 ? "done" : started}`,
    }).catch(() => undefined);
  }

  return { status: "sent", storeVersion: storeVersion ?? "?", sentNow, remaining, error };
}
