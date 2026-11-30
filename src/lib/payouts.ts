import "server-only";
import { getHandovers, type HandoverRow } from "@/lib/handover";
import { moneyRoute } from "@/lib/offline-payments";

// Host payouts: where each host is paid (a bank account or a mobile money
// wallet), what each booking earns them, and the ledger of payments made.
//
// Rules this file enforces, in one place for the website, both apps and admin:
//   * A host earns the charges they set themselves: the rental, their insurance,
//     delivery and outside-region fees, less HOST_COMMISSION_PERCENT (0 today).
//     Hayame keeps the service fee. The refundable deposit is never earnings.
//   * Hayame holds what the renter paid. A booking is released for payment when
//     the renter confirms they have the car (or the office confirms it for them),
//     provided it was paid for, was not refunded, and has no open dispute. A trip
//     that has ended is released too, so money is never stuck on a missed tap.
//   * Nothing is sent until an admin approves it.
//   * A booking can be paid out once. The database enforces it (unique index).
//   * Cars on an account marked `app_metadata.hayame_fleet` belong to Hayame: their
//     bookings are Hayame's revenue and are never owed or paid out.

const PAYSTACK_BASE = "https://api.paystack.co";

export const PAYOUT_METHODS_TABLE = "host_payout_methods";
export const PAYOUT_CHANGES_TABLE = "host_payout_method_changes";
export const PAYOUTS_TABLE = "host_payouts";
export const PAYOUT_ITEMS_TABLE = "host_payout_items";

export type PayoutMethodKind = "bank" | "mobile_money";

export type PayoutProvider = {
  code: string;
  name: string;
  method: PayoutMethodKind;
  recommended: boolean;
  /** Why it is recommended, in a few words. */
  note: string | null;
};

export type PayoutMethodRow = {
  id: string;
  host_id: string;
  method: PayoutMethodKind;
  provider_code: string;
  provider_name: string;
  account_number: string;
  account_name: string;
  resolved_name: string | null;
  name_verified: boolean;
  paystack_recipient_code: string | null;
  created_at: string;
  updated_at: string;
};

/** True when the SQL patch (db/patch_host_payouts.sql) has not been run yet. */
export function isMissingPayoutTables(error: any) {
  const code = String(error?.code ?? "");
  const message = String(error?.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "PGRST202" ||
    (message.includes("host_payout") &&
      (message.includes("does not exist") || message.includes("could not find")))
  );
}

/** Percentage Hayame takes from the host's side of a booking. 0 unless set. */
export function hostCommissionPercent() {
  const raw = Number(process.env.HOST_COMMISSION_PERCENT ?? "0");
  return Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 50) : 0;
}

export function round2(value: number) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Providers: every bank and mobile money network a payout can go to
// ---------------------------------------------------------------------------

const MOBILE_MONEY_NAMES: Record<string, string> = {
  MTN: "MTN Mobile Money",
  VOD: "Telecel Cash (Vodafone)",
  ATL: "AT Money (AirtelTigo)",
};

/** Hayame banks with GCB, so a GCB account is the one bank payout that stays in-house. */
const HAYAME_BANK_CODE = "040100";

// Not places a host can be paid: the central bank and Paystack's own account.
const EXCLUDED_CODES = new Set(["010100", "300457"]);

// Used only if Paystack's list cannot be reached. Codes are Ghana's GhIPSS codes.
const FALLBACK_PROVIDERS: Array<[string, string, PayoutMethodKind]> = [
  ["MTN", "MTN", "mobile_money"],
  ["VOD", "Vodafone", "mobile_money"],
  ["ATL", "AirtelTigo", "mobile_money"],
  ["040100", "GCB Bank Limited", "bank"],
  ["030100", "Absa Bank Ghana Ltd", "bank"],
  ["280100", "Access Bank", "bank"],
  ["080100", "ADB Bank Limited", "bank"],
  ["070101", "ARB Apex Bank", "bank"],
  ["210100", "Bank of Africa Ghana", "bank"],
  ["140100", "CAL Bank Limited", "bank"],
  ["340100", "Consolidated Bank Ghana Limited", "bank"],
  ["130100", "Ecobank Ghana Limited", "bank"],
  ["200100", "FBNBank Ghana Limited", "bank"],
  ["240100", "Fidelity Bank Ghana Limited", "bank"],
  ["170100", "First Atlantic Bank Limited", "bank"],
  ["330100", "First National Bank Ghana Limited", "bank"],
  ["230100", "Guaranty Trust Bank (Ghana) Limited", "bank"],
  ["050100", "National Investment Bank Limited", "bank"],
  ["360100", "OmniBSIC Bank Ghana Limited", "bank"],
  ["180100", "Prudential Bank Limited", "bank"],
  ["110100", "Republic Bank (GH) Limited", "bank"],
  ["090100", "Société Générale Ghana Limited", "bank"],
  ["190100", "Stanbic Bank Ghana Limited", "bank"],
  ["020100", "Standard Chartered Bank Ghana Limited", "bank"],
  ["060100", "United Bank for Africa Ghana Limited", "bank"],
  ["100100", "Universal Merchant Bank Ghana Limited", "bank"],
  ["120100", "Zenith Bank Ghana", "bank"],
];

function decorate(code: string, rawName: string, method: PayoutMethodKind): PayoutProvider {
  if (method === "mobile_money") {
    return {
      code,
      name: MOBILE_MONEY_NAMES[code] ?? rawName,
      method,
      recommended: true,
      note: "Fast: usually arrives within minutes",
    };
  }
  const sameBank = code === HAYAME_BANK_CODE;
  return {
    code,
    name: rawName,
    method,
    recommended: sameBank,
    note: sameBank ? "Same bank as Hayame: no transfer charge, so nothing is lost on the way" : null,
  };
}

function sortProviders(list: PayoutProvider[]) {
  return list.sort((a, b) => {
    if (a.recommended !== b.recommended) return a.recommended ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

let providerCache: { at: number; list: PayoutProvider[] } | null = null;
const PROVIDER_TTL_MS = 6 * 60 * 60 * 1000;

/**
 * Banks and mobile money networks in Ghana that can receive a payout, from
 * Paystack's live list (so a newly licensed bank appears without a deploy),
 * with a built-in list as the fallback. Recommended ones come first.
 */
export async function listPayoutProviders(): Promise<PayoutProvider[]> {
  if (providerCache && Date.now() - providerCache.at < PROVIDER_TTL_MS) return providerCache.list;
  const secret = process.env.PAYSTACK_SECRET_KEY;
  let list: PayoutProvider[] = [];
  if (secret) {
    try {
      const res = await fetch(`${PAYSTACK_BASE}/bank?country=ghana&currency=GHS&perPage=100`, {
        headers: { Authorization: `Bearer ${secret}` },
        cache: "no-store",
      });
      const payload = (await res.json()) as any;
      if (res.ok && Array.isArray(payload?.data)) {
        const seen = new Set<string>();
        for (const raw of payload.data) {
          const code = String(raw?.code ?? "").trim();
          const type = String(raw?.type ?? "");
          if (!code || seen.has(code) || EXCLUDED_CODES.has(code)) continue;
          if (raw?.active === false || raw?.is_deleted === true) continue;
          if (raw?.currency && raw.currency !== "GHS") continue;
          if (type !== "ghipss" && type !== "mobile_money") continue;
          seen.add(code);
          list.push(decorate(code, String(raw?.name ?? code).trim(), type === "mobile_money" ? "mobile_money" : "bank"));
        }
      }
    } catch (error) {
      console.error("[payouts] could not load the provider list from Paystack", error);
    }
  }
  if (list.length < 5) {
    list = FALLBACK_PROVIDERS.map(([code, name, method]) => decorate(code, name, method));
  } else {
    providerCache = { at: Date.now(), list: sortProviders(list) };
  }
  return sortProviders(list);
}

// ---------------------------------------------------------------------------
// Validating what a host types
// ---------------------------------------------------------------------------

/** 0241234567 from "+233 24 123 4567", "233241234567" or "024 123 4567"; null if not a Ghana mobile number. */
export function normaliseGhanaMobile(raw: string) {
  let digits = String(raw ?? "").replace(/\D+/g, "");
  if (digits.startsWith("233") && digits.length === 12) digits = `0${digits.slice(3)}`;
  if (digits.length === 9 && !digits.startsWith("0")) digits = `0${digits}`;
  return /^0[25]\d{8}$/.test(digits) ? digits : null;
}

export function normaliseBankAccount(raw: string) {
  const digits = String(raw ?? "").replace(/[\s-]+/g, "");
  return /^\d{8,16}$/.test(digits) ? digits : null;
}

export function cleanAccountName(raw: string) {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 3 || name.length > 80) return null;
  if (!/^[\p{L}\p{M}0-9 .,'&()/-]+$/u.test(name)) return null;
  return name;
}

export function maskAccount(value?: string | null) {
  const text = String(value ?? "");
  if (text.length <= 4) return text;
  return `${"•".repeat(Math.max(text.length - 4, 2))}${text.slice(-4)}`;
}

/** Loose comparison of two names: the same words in any order, ignoring case and titles. */
export function namesMatch(a?: string | null, b?: string | null) {
  const words = (value?: string | null) =>
    String(value ?? "")
      .toLowerCase()
      .replace(/[^a-z\s]/g, " ")
      .split(/\s+/)
      .filter((word) => word.length > 1 && !["mr", "mrs", "ms", "miss", "dr", "the", "ltd", "limited"].includes(word));
  const left = words(a);
  const right = new Set(words(b));
  if (left.length === 0 || right.size === 0) return false;
  const shared = left.filter((word) => right.has(word)).length;
  return shared >= Math.min(2, left.length, right.size);
}

/**
 * Asks the bank or network whose name is on this number. Returns null when it
 * cannot be checked (the lookup is not offered for every provider): the host can
 * still save, and the admin sees that the name was not confirmed.
 */
export async function resolveAccountName(providerCode: string, accountNumber: string): Promise<string | null> {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(
      `${PAYSTACK_BASE}/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(providerCode)}`,
      { headers: { Authorization: `Bearer ${secret}` }, cache: "no-store", signal: controller.signal },
    );
    clearTimeout(timer);
    const payload = (await res.json()) as any;
    const name = String(payload?.data?.account_name ?? "").trim();
    return res.ok && payload?.status !== false && name ? name : null;
  } catch {
    return null;
  }
}

/** What the host and the apps are shown: never the full account number. */
export function payoutMethodDto(row: PayoutMethodRow | null) {
  if (!row) return null;
  return {
    method: row.method,
    provider_code: row.provider_code,
    provider_name: row.provider_name,
    account_number_masked: maskAccount(row.account_number),
    account_name: row.account_name,
    name_verified: Boolean(row.name_verified),
    updated_at: row.updated_at,
  };
}

export async function getPayoutMethod(db: any, hostId: string): Promise<{ row: PayoutMethodRow | null; available: boolean }> {
  const { data, error } = await db.from(PAYOUT_METHODS_TABLE).select("*").eq("host_id", hostId).maybeSingle();
  if (error) {
    if (isMissingPayoutTables(error)) return { row: null, available: false };
    throw error;
  }
  return { row: (data as PayoutMethodRow | null) ?? null, available: true };
}

// ---------------------------------------------------------------------------
// What a booking earns its host
// ---------------------------------------------------------------------------

export type BookingMoney = {
  id: string;
  car_id: string;
  start_date: string;
  end_date: string;
  status: string;
  payment_status: string | null;
  subtotal: number | null;
  platform_fee: number | null;
  insurance_fee: number | null;
  delivery_fee: number | null;
  outside_accra_surcharge: number | null;
  deposit_amount: number | null;
  total_price: number | null;
  paid_at: string | null;
  payment_reference: string | null;
  /** "paystack" (or null on old rows) for money taken in the app; "bank_transfer" for a
   * booking paid outside it and recorded by an admin. */
  payment_provider?: string | null;
};

export const BOOKING_MONEY_COLUMNS =
  "id,car_id,start_date,end_date,status,payment_status,subtotal,platform_fee,insurance_fee,delivery_fee,outside_accra_surcharge,deposit_amount,total_price,paid_at,payment_reference,payment_provider";

/** Paystack only charges for money it handled: not for a booking paid by bank transfer. */
export function paystackFeeEstimate(booking: Pick<BookingMoney, "payment_provider">, collected: number) {
  const provider = String(booking.payment_provider ?? "paystack").trim().toLowerCase();
  return provider === "paystack" || provider === "" ? round2((collected * PAYSTACK_FEE_PERCENT) / 100) : 0;
}

/** The host's side of a booking, before and after Hayame's host commission. */
export function hostShare(booking: BookingMoney) {
  const gross = round2(
    Number(booking.subtotal ?? 0) +
      Number(booking.insurance_fee ?? 0) +
      Number(booking.delivery_fee ?? 0) +
      Number(booking.outside_accra_surcharge ?? 0),
  );
  const commission = round2((gross * hostCommissionPercent()) / 100);
  return { gross, commission, net: round2(gross - commission) };
}

/**
 * Hosts whose cars Hayame itself owns. An admin marks the account with
 * `app_metadata.hayame_fleet = true` on its auth record (only the service role can
 * write app_metadata). Their bookings are Hayame's own revenue: nothing is owed or
 * paid out to them.
 */
export function isHayameFleetUser(user: { app_metadata?: Record<string, any> | null } | null | undefined) {
  return user?.app_metadata?.hayame_fleet === true;
}

export async function hayameFleetHostIds(db: any, hostIds: string[]): Promise<Set<string>> {
  const fleet = new Set<string>();
  const unique = [...new Set(hostIds.filter(Boolean))];
  for (let index = 0; index < unique.length; index += 20) {
    const chunk = unique.slice(index, index + 20);
    const users = await Promise.all(
      chunk.map((id) => db.auth.admin.getUserById(id).then((r: any) => r?.data?.user ?? null).catch(() => null)),
    );
    users.forEach((user, i) => {
      if (isHayameFleetUser(user)) fleet.add(chunk[i]);
    });
  }
  return fleet;
}

export type EarningState = "paid_out" | "in_progress" | "ready" | "on_hold" | "upcoming";

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

/** Why a booking's money can be paid: who said the renter has the car. */
export type ReleaseReason = "renter" | "admin" | "trip_over";

/** What released this booking's money, or null while Hayame is still holding it. */
export function releaseReason(booking: BookingMoney, handover?: Pick<HandoverRow, "confirmed_at" | "confirmed_by"> | null): ReleaseReason | null {
  if (handover?.confirmed_at) return handover.confirmed_by === "admin" ? "admin" : "renter";
  const tripOver = booking.status === "completed" || (booking.status === "confirmed" && booking.end_date < todayUtc());
  return tripOver ? "trip_over" : null;
}

/**
 * Where a paid booking stands for payout purposes.
 *   upcoming: Hayame is holding the money; the renter has not confirmed the car.
 *   ready:    released, waiting for an admin to approve the payment.
 */
export function earningState(
  booking: BookingMoney,
  item: { payoutStatus: string } | undefined,
  hasOpenDispute: boolean,
  handover?: Pick<HandoverRow, "confirmed_at" | "confirmed_by"> | null,
): EarningState {
  if (item) return item.payoutStatus === "paid" ? "paid_out" : "in_progress";
  if (!releaseReason(booking, handover)) return "upcoming";
  return hasOpenDispute ? "on_hold" : "ready";
}

export type LedgerLine = {
  booking_id: string;
  car_id: string;
  car_title: string;
  start_date: string;
  end_date: string;
  amount: number;
  state: EarningState;
  payout_id: string | null;
  /** When the renter (or the office for them) confirmed they have the car. */
  received_at: string | null;
  /** What released the money for payment; null while it is still held. */
  release: ReleaseReason | null;
};

export type HostLedger = {
  available: boolean;
  lines: LedgerLine[];
  totals: { earned: number; paid_out: number; in_progress: number; ready: number; on_hold: number; upcoming: number };
  payouts: Array<{
    id: string;
    amount: number;
    status: string;
    channel: string;
    reference: string;
    provider_name: string;
    account_number_masked: string;
    created_at: string;
    paid_at: string | null;
  }>;
};

const EARNING_BOOKING_STATUSES = ["confirmed", "completed"];
export const OPEN_DISPUTE_STATUSES = new Set(["open", "pending", "in_review", "under_review", "investigating"]);

async function inChunks<T>(ids: string[], size: number, work: (chunk: string[]) => Promise<T[]>) {
  const out: T[] = [];
  for (let index = 0; index < ids.length; index += size) out.push(...(await work(ids.slice(index, index + size))));
  return out;
}

/**
 * Everything one host has earned, booking by booking, and what has been paid.
 * `db` must be the service-role client: the payout tables are closed to everyone else.
 */
export async function getHostLedger(db: any, hostId: string): Promise<HostLedger> {
  const empty: HostLedger = {
    available: true,
    lines: [],
    totals: { earned: 0, paid_out: 0, in_progress: 0, ready: 0, on_hold: 0, upcoming: 0 },
    payouts: [],
  };
  const { data: cars } = await db.from("cars").select("id,title").eq("owner_id", hostId);
  const carTitles = new Map<string, string>((cars ?? []).map((car: any) => [car.id, car.title ?? "Car"]));
  const carIds = [...carTitles.keys()];

  const bookings: BookingMoney[] = carIds.length
    ? await inChunks(carIds, 100, async (chunk) => {
        const { data, error } = await db
          .from("bookings")
          .select(BOOKING_MONEY_COLUMNS)
          .in("car_id", chunk)
          .eq("payment_status", "paid")
          .in("status", EARNING_BOOKING_STATUSES);
        if (error) throw error;
        return (data ?? []) as BookingMoney[];
      })
    : [];

  const { data: payoutRows, error: payoutError } = await db
    .from(PAYOUTS_TABLE)
    .select("id,amount,status,channel,reference,provider_name,account_number,created_at,paid_at")
    .eq("host_id", hostId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (payoutError) {
    if (!isMissingPayoutTables(payoutError)) throw payoutError;
    empty.available = false;
  }
  const payoutStatus = new Map<string, string>((payoutRows ?? []).map((row: any) => [row.id, row.status]));

  const bookingIds = bookings.map((booking) => booking.id);
  const items = new Map<string, { payoutId: string; payoutStatus: string }>();
  const disputed = new Set<string>();
  if (bookingIds.length && empty.available) {
    const itemRows = await inChunks(bookingIds, 150, async (chunk) => {
      const { data, error } = await db.from(PAYOUT_ITEMS_TABLE).select("payout_id,booking_id").in("booking_id", chunk);
      if (error) throw error;
      return data ?? [];
    });
    for (const row of itemRows as any[]) {
      items.set(row.booking_id, { payoutId: row.payout_id, payoutStatus: payoutStatus.get(row.payout_id) ?? "processing" });
    }
  }
  if (bookingIds.length) {
    const disputeRows = await inChunks(bookingIds, 150, async (chunk) => {
      const { data } = await db.from("disputes").select("booking_id,status").in("booking_id", chunk);
      return data ?? [];
    });
    for (const row of disputeRows as any[]) {
      if (OPEN_DISPUTE_STATUSES.has(String(row.status ?? "").toLowerCase())) disputed.add(row.booking_id);
    }
  }

  const handovers = await getHandovers(db, bookingIds);

  const ledger: HostLedger = { ...empty, lines: [], totals: { ...empty.totals } };
  for (const booking of bookings) {
    const item = items.get(booking.id);
    const handover = handovers.byBooking.get(booking.id) ?? null;
    const state = earningState(booking, item, disputed.has(booking.id), handover);
    const amount = hostShare(booking).net;
    ledger.lines.push({
      booking_id: booking.id,
      car_id: booking.car_id,
      car_title: carTitles.get(booking.car_id) ?? "Car",
      start_date: booking.start_date,
      end_date: booking.end_date,
      amount,
      state,
      payout_id: item?.payoutId ?? null,
      received_at: handover?.confirmed_at ?? null,
      release: releaseReason(booking, handover),
    });
    ledger.totals.earned = round2(ledger.totals.earned + amount);
    ledger.totals[state] = round2(ledger.totals[state] + amount);
  }
  ledger.lines.sort((a, b) => (a.end_date < b.end_date ? 1 : -1));
  ledger.payouts = (payoutRows ?? []).map((row: any) => ({
    id: row.id,
    amount: Number(row.amount),
    status: row.status,
    channel: row.channel,
    reference: row.reference,
    provider_name: row.provider_name,
    account_number_masked: maskAccount(row.account_number),
    created_at: row.created_at,
    paid_at: row.paid_at,
  }));
  return ledger;
}

// ---------------------------------------------------------------------------
// Paystack transfers (used only when PAYSTACK_TRANSFERS_ENABLED=true)
// ---------------------------------------------------------------------------

export function paystackTransfersEnabled() {
  return String(process.env.PAYSTACK_TRANSFERS_ENABLED ?? "").toLowerCase() === "true" && Boolean(process.env.PAYSTACK_SECRET_KEY);
}

async function paystackCall(method: "GET" | "POST" | "DELETE", path: string, body?: Record<string, unknown>) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) throw new Error("Paystack is not set up.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${PAYSTACK_BASE}${path}`, {
      method,
      headers: { Authorization: `Bearer ${secret}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: controller.signal,
    });
    const payload = (await res.json().catch(() => null)) as any;
    if (!res.ok || payload?.status === false) {
      throw new Error(String(payload?.message ?? `Paystack ${path} failed (${res.status})`));
    }
    return payload?.data;
  } finally {
    clearTimeout(timer);
  }
}

const paystackPost = (path: string, body: Record<string, unknown>) => paystackCall("POST", path, body);

/** What Paystack charges Hayame to send a payout in Ghana, in cedis. */
export const PAYSTACK_TRANSFER_FEE: Record<PayoutMethodKind, number> = { mobile_money: 1, bank: 8 };
/** The smallest amount Paystack will send. */
export const PAYSTACK_MIN_TRANSFER = 10;

/**
 * Registers a payout account with Paystack as a transfer recipient and stores
 * the code Paystack gives back. Called every time a host saves an account, so
 * Paystack always holds the account the host has on file.
 */
export async function registerTransferRecipient(db: any, method: PayoutMethodRow, hostId = method.host_id) {
  const data = await paystackPost("/transferrecipient", {
    type: method.method === "mobile_money" ? "mobile_money" : "ghipss",
    name: method.account_name,
    account_number: method.account_number,
    bank_code: method.provider_code,
    currency: "GHS",
    description: "Hayame host payout",
    metadata: { host_id: hostId },
  });
  const code = String(data?.recipient_code ?? "");
  if (!code) throw new Error("Paystack did not return a recipient for this account.");
  await db.from(PAYOUT_METHODS_TABLE).update({ paystack_recipient_code: code }).eq("id", method.id);
  return code;
}

/** The Paystack recipient for this account, registering it now if that has not happened yet. */
export async function ensureTransferRecipient(db: any, method: PayoutMethodRow) {
  if (method.paystack_recipient_code) return method.paystack_recipient_code;
  return registerTransferRecipient(db, method);
}

/** Removes an account the host no longer uses from Paystack. Never throws. */
export async function removeTransferRecipient(recipientCode?: string | null) {
  if (!recipientCode) return;
  try {
    await paystackCall("DELETE", `/transferrecipient/${encodeURIComponent(recipientCode)}`);
  } catch (error) {
    console.error("[payouts] could not remove the old Paystack recipient", error);
  }
}

/** Cedis in the Paystack balance right now, or null if Paystack cannot be reached. */
export async function paystackBalanceCedis(): Promise<number | null> {
  try {
    const data = (await paystackCall("GET", "/balance")) as any[];
    const ghs = (data ?? []).find((item) => String(item?.currency ?? "").toUpperCase() === "GHS");
    return ghs ? Number(ghs.balance ?? 0) / 100 : 0;
  } catch {
    return null;
  }
}

/**
 * Marker kept in a payout's failure_reason while Paystack waits for the code it
 * sent to the business owner's phone. Cleared when the payout is confirmed.
 */
export const AWAITING_PAYSTACK_CODE = "awaiting_paystack_code";

/** Completes a transfer that Paystack is holding for a one-time code. */
export async function finalizePaystackTransfer(transferCode: string, otp: string) {
  const data = await paystackPost("/transfer/finalize_transfer", { transfer_code: transferCode, otp });
  return { status: String(data?.status ?? "pending") };
}

/** Asks Paystack how a transfer ended, for when its webhook has not arrived. */
export async function lookUpPaystackTransfer(reference: string) {
  const data = await paystackCall("GET", `/transfer/verify/${encodeURIComponent(reference)}`);
  return {
    status: String(data?.status ?? ""),
    reason: String(data?.reason ?? data?.gateway_response ?? ""),
  };
}

/**
 * Sends money from the Paystack balance. `reference` makes it safe to retry:
 * Paystack refuses a second transfer with the same reference.
 */
export async function sendPaystackTransfer(params: { amount: number; recipientCode: string; reference: string; reason: string }) {
  const data = await paystackPost("/transfer", {
    source: "balance",
    amount: Math.round(params.amount * 100),
    recipient: params.recipientCode,
    reference: params.reference,
    reason: params.reason.slice(0, 100),
    currency: "GHS",
  });
  return {
    transferCode: String(data?.transfer_code ?? ""),
    /** "otp" means Paystack is waiting for the code it sent to the business owner. */
    status: String(data?.status ?? "pending"),
  };
}

/** Lower-case letters, digits, dash and underscore only: what Paystack accepts as a transfer reference. */
export function newPayoutReference() {
  const random = Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `hayame-payout-${Date.now().toString(36)}-${random}`;
}

// ---------------------------------------------------------------------------
// Accounting: the whole platform's money, for the admin
// ---------------------------------------------------------------------------

/** Paystack's charge on local payments in Ghana, used to estimate fees per booking. */
export const PAYSTACK_FEE_PERCENT = 1.95;

export type AccountingBooking = {
  id: string;
  host_id: string | null;
  host_name: string;
  renter_name: string;
  car_title: string;
  start_date: string;
  end_date: string;
  status: string;
  payment_status: string;
  paid_at: string | null;
  payment_reference: string | null;
  collected: number;
  service_fee: number;
  deposit: number;
  paystack_fee_estimate: number;
  host_gross: number;
  host_commission: number;
  host_net: number;
  /** The car belongs to Hayame: the host share is Hayame's revenue, not owed to anyone. */
  hayame_owned: boolean;
  /** Null for refunded bookings: nothing is owed on them. */
  state: EarningState | null;
  payout_id: string | null;
  /** When the renter (or the office for them) confirmed they have the car. */
  received_at: string | null;
  release: ReleaseReason | null;
};

/** One trip waiting for an admin to approve its payment. */
export type ReadyTrip = {
  booking_id: string;
  car_title: string;
  renter_name: string;
  start_date: string;
  end_date: string;
  amount: number;
  received_at: string | null;
  release: ReleaseReason | null;
};

export type AccountingHost = {
  id: string;
  name: string;
  phone: string | null;
  method: PayoutMethodRow | null;
  /** Hours since the payout account was last set or changed. */
  method_age_hours: number | null;
  ready: number;
  ready_bookings: number;
  /** The trips behind `ready`, so each can be approved on its own. */
  ready_trips: ReadyTrip[];
  on_hold: number;
  in_progress: number;
  upcoming: number;
  paid_out: number;
  earned: number;
};

export type AccountingSnapshot = {
  available: boolean;
  /** False until db/patch_booking_handovers.sql is run: trips then release only when they end. */
  handovers_available: boolean;
  /** Paid trips whose pick-up day has come but the renter has not confirmed the car. */
  awaiting_confirmation: Array<{
    booking_id: string;
    car_title: string;
    renter_name: string;
    renter_phone: string | null;
    host_name: string;
    start_date: string;
    end_date: string;
    amount: number;
  }>;
  totals: {
    /** The value of every paid booking, however it was paid. */
    collected: number;
    /** Of that, what has actually reached Hayame (Paystack, bank, cash). */
    received: number;
    /** Of that, what renters paid straight to hosts: it never reached Hayame. */
    paid_direct: number;
    /** Of that, what renters still owe on part-paid bookings. */
    owed_by_renters: number;
    refunded: number;
    service_fees: number;
    host_commission: number;
    paystack_fees_estimate: number;
    deposits_held: number;
    host_earned: number;
    host_paid: number;
    host_in_progress: number;
    host_ready: number;
    host_on_hold: number;
    host_upcoming: number;
    transfer_fees: number;
    /** Rental income from Hayame's own cars (the host share of those bookings). */
    hayame_fleet_revenue: number;
  };
  hosts: AccountingHost[];
  bookings: AccountingBooking[];
  payouts: any[];
};

/** Reads every paid or refunded booking and every payout, and adds it all up. */
export async function getAccountingSnapshot(db: any): Promise<AccountingSnapshot> {
  const { data: bookingRows, error: bookingError } = await db
    .from("bookings")
    .select(`${BOOKING_MONEY_COLUMNS},renter_id`)
    .in("payment_status", ["paid", "refunded"])
    .order("paid_at", { ascending: false })
    .limit(5000);
  if (bookingError) throw bookingError;
  const bookings = (bookingRows ?? []) as Array<BookingMoney & { renter_id: string }>;

  const carIds = [...new Set(bookings.map((booking) => booking.car_id))];
  const cars = await inChunks(carIds, 200, async (chunk) => {
    const { data } = await db.from("cars").select("id,title,owner_id").in("id", chunk);
    return data ?? [];
  });
  const carById = new Map<string, any>((cars as any[]).map((car) => [car.id, car]));

  let available = true;
  const { data: methodRows, error: methodError } = await db.from(PAYOUT_METHODS_TABLE).select("*");
  if (methodError) {
    if (!isMissingPayoutTables(methodError)) throw methodError;
    available = false;
  }
  const { data: payoutRows } = available
    ? await db.from(PAYOUTS_TABLE).select("*").order("created_at", { ascending: false }).limit(1000)
    : { data: [] };
  const { data: itemRows } = available ? await db.from(PAYOUT_ITEMS_TABLE).select("payout_id,booking_id").limit(20000) : { data: [] };
  const payoutById = new Map<string, any>((payoutRows ?? []).map((row: any) => [row.id, row]));
  const itemByBooking = new Map<string, { payoutId: string; payoutStatus: string }>(
    (itemRows ?? []).map((row: any) => [row.booking_id, { payoutId: row.payout_id, payoutStatus: payoutById.get(row.payout_id)?.status ?? "processing" }]),
  );
  const methodByHost = new Map<string, PayoutMethodRow>((methodRows ?? []).map((row: any) => [row.host_id, row as PayoutMethodRow]));
  const fleet = await hayameFleetHostIds(db, [...(cars as any[]).map((car) => car.owner_id), ...methodByHost.keys()]);

  const disputed = new Set<string>();
  const { data: disputeRows } = await db.from("disputes").select("booking_id,status").limit(5000);
  for (const row of (disputeRows ?? []) as any[]) {
    if (OPEN_DISPUTE_STATUSES.has(String(row.status ?? "").toLowerCase())) disputed.add(row.booking_id);
  }
  // Only live trips can still be waiting for a confirmation.
  const handovers = await getHandovers(db, bookings.filter((booking) => EARNING_BOOKING_STATUSES.includes(booking.status)).map((booking) => booking.id));
  const awaitingConfirmation: AccountingSnapshot["awaiting_confirmation"] = [];

  const personIds = [
    ...new Set([
      ...bookings.map((booking) => booking.renter_id),
      ...(cars as any[]).map((car) => car.owner_id),
      ...(methodRows ?? []).map((row: any) => row.host_id),
      ...(payoutRows ?? []).map((row: any) => row.host_id),
    ].filter(Boolean)),
  ] as string[];
  const people = await inChunks(personIds, 200, async (chunk) => {
    const { data } = await db.from("profiles").select("id,full_name,phone").in("id", chunk);
    return data ?? [];
  });
  const personById = new Map<string, any>((people as any[]).map((person) => [person.id, person]));
  const nameOf = (id?: string | null) => personById.get(id ?? "")?.full_name?.trim() || (id ? `User ${id.slice(0, 8).toUpperCase()}` : "Unknown");

  const totals: AccountingSnapshot["totals"] = {
    collected: 0, received: 0, paid_direct: 0, owed_by_renters: 0, refunded: 0, service_fees: 0, host_commission: 0, paystack_fees_estimate: 0, deposits_held: 0,
    host_earned: 0, host_paid: 0, host_in_progress: 0, host_ready: 0, host_on_hold: 0, host_upcoming: 0, transfer_fees: 0,
    hayame_fleet_revenue: 0,
  };
  const hosts = new Map<string, AccountingHost>();
  const hostEntry = (id: string) => {
    let entry = hosts.get(id);
    if (!entry) {
      const method = methodByHost.get(id) ?? null;
      entry = {
        id,
        name: nameOf(id),
        phone: personById.get(id)?.phone ?? null,
        method,
        method_age_hours: method ? Math.max(0, (Date.now() - new Date(method.updated_at).getTime()) / 3_600_000) : null,
        ready: 0, ready_bookings: 0, ready_trips: [], on_hold: 0, in_progress: 0, upcoming: 0, paid_out: 0, earned: 0,
      };
      hosts.set(id, entry);
    }
    return entry;
  };

  const lines: AccountingBooking[] = [];
  for (const booking of bookings) {
    const car = carById.get(booking.car_id);
    const hostId: string | null = car?.owner_id ?? null;
    const hayameOwned = Boolean(hostId && fleet.has(hostId));
    const collected = round2(Number(booking.total_price ?? 0));
    const share = hostShare(booking);
    const refunded = booking.payment_status === "refunded";
    const counts = !refunded && EARNING_BOOKING_STATUSES.includes(booking.status);
    const item = itemByBooking.get(booking.id);
    const handover = handovers.byBooking.get(booking.id) ?? null;
    const state = counts ? earningState(booking, item, disputed.has(booking.id), handover) : null;
    const release = counts ? releaseReason(booking, handover) : null;

    if (refunded) {
      totals.refunded = round2(totals.refunded + collected);
    } else {
      totals.collected = round2(totals.collected + collected);
      const route = moneyRoute(booking);
      totals.received = round2(totals.received + route.received);
      totals.paid_direct = round2(totals.paid_direct + route.direct);
      totals.owed_by_renters = round2(totals.owed_by_renters + route.owed);
      totals.paystack_fees_estimate = round2(totals.paystack_fees_estimate + paystackFeeEstimate(booking, collected));
    }
    if (counts && state && hayameOwned) {
      // Hayame's own car: the whole rental is Hayame's; no host is owed anything.
      totals.service_fees = round2(totals.service_fees + Number(booking.platform_fee ?? 0));
      totals.hayame_fleet_revenue = round2(totals.hayame_fleet_revenue + share.gross);
      if (state === "upcoming" || state === "on_hold") totals.deposits_held = round2(totals.deposits_held + Number(booking.deposit_amount ?? 0));
    } else if (counts && state) {
      totals.service_fees = round2(totals.service_fees + Number(booking.platform_fee ?? 0));
      totals.host_commission = round2(totals.host_commission + share.commission);
      totals.host_earned = round2(totals.host_earned + share.net);
      // The deposit is held until the trip is over and settled.
      if (state === "upcoming" || state === "on_hold") totals.deposits_held = round2(totals.deposits_held + Number(booking.deposit_amount ?? 0));
      const key = ({ paid_out: "host_paid", in_progress: "host_in_progress", ready: "host_ready", on_hold: "host_on_hold", upcoming: "host_upcoming" } as const)[state];
      totals[key] = round2(totals[key] + share.net);
      if (hostId) {
        const entry = hostEntry(hostId);
        entry.earned = round2(entry.earned + share.net);
        entry[state] = round2(entry[state] + share.net);
        if (state === "ready") {
          entry.ready_bookings += 1;
          entry.ready_trips.push({
            booking_id: booking.id,
            car_title: car?.title ?? "Car",
            renter_name: nameOf(booking.renter_id),
            start_date: booking.start_date,
            end_date: booking.end_date,
            amount: share.net,
            received_at: handover?.confirmed_at ?? null,
            release,
          });
        }
      }
      // Pick-up day has come and nobody has said the renter has the car: the office should call.
      if (handovers.available && state === "upcoming" && booking.start_date <= todayUtc()) {
        awaitingConfirmation.push({
          booking_id: booking.id,
          car_title: car?.title ?? "Car",
          renter_name: nameOf(booking.renter_id),
          renter_phone: personById.get(booking.renter_id)?.phone ?? null,
          host_name: nameOf(hostId),
          start_date: booking.start_date,
          end_date: booking.end_date,
          amount: share.net,
        });
      }
    }
    lines.push({
      id: booking.id,
      host_id: hostId,
      host_name: nameOf(hostId),
      renter_name: nameOf(booking.renter_id),
      car_title: car?.title ?? "Car",
      start_date: booking.start_date,
      end_date: booking.end_date,
      status: booking.status,
      payment_status: String(booking.payment_status ?? ""),
      paid_at: booking.paid_at,
      payment_reference: booking.payment_reference,
      collected,
      service_fee: round2(Number(booking.platform_fee ?? 0)),
      deposit: round2(Number(booking.deposit_amount ?? 0)),
      paystack_fee_estimate: refunded ? 0 : paystackFeeEstimate(booking, collected),
      host_gross: hayameOwned ? 0 : share.gross,
      host_commission: hayameOwned ? 0 : share.commission,
      host_net: hayameOwned ? 0 : share.net,
      hayame_owned: hayameOwned,
      state,
      payout_id: item?.payoutId ?? null,
      received_at: handover?.confirmed_at ?? null,
      release,
    });
  }
  // Hosts who have set a payout account but have no paid trips yet still show up.
  for (const hostId of methodByHost.keys()) if (!fleet.has(hostId)) hostEntry(hostId);
  for (const payout of payoutRows ?? []) {
    if (payout.status === "paid" || payout.status === "processing") totals.transfer_fees = round2(totals.transfer_fees + Number(payout.transfer_fee ?? 0));
  }

  return {
    available,
    handovers_available: handovers.available,
    awaiting_confirmation: awaitingConfirmation.sort((a, b) => (a.start_date < b.start_date ? -1 : 1)),
    totals,
    hosts: [...hosts.values()].sort((a, b) => b.ready - a.ready || b.earned - a.earned),
    bookings: lines,
    payouts: (payoutRows ?? []).map((row: any) => ({ ...row, host_name: nameOf(row.host_id) })),
  };
}

/** A transfer charge above GH₵50 and above 5% of the payment is almost certainly the amount typed in the wrong box. */
export function transferFeeLooksWrong(fee: number, amount: number) {
  return fee > Math.max(50, amount * 0.05);
}

export type PayHostResult =
  | { ok: true; payoutId: string; amount: number; bookings: number; reference: string; status: "paid" | "processing"; needsCode: boolean }
  | { ok: false; reason: string };

/**
 * Approves and pays a host: everything that is ready, or only the trips named
 * in `bookingIds`. The amount is worked out here, on the server, from the
 * bookings themselves: the admin never types an amount.
 *
 *   channel "manual":   the admin has already sent the money from the bank and
 *                       gives the bank's reference; the payout is recorded as paid.
 *   channel "paystack": the money is sent now from the Paystack balance and the
 *                       payout stays "processing" until Paystack confirms it.
 */
export async function payHost(
  db: any,
  params: {
    hostId: string;
    channel: "manual" | "paystack";
    externalReference?: string;
    transferFee?: number;
    note?: string;
    actor: { email: string; name: string };
    /** The total the admin saw on screen; if it has changed since, nothing is paid. */
    expectedAmount: number;
    /** Pay only these trips. Leave out to pay everything that is ready. */
    bookingIds?: string[];
  },
): Promise<PayHostResult> {
  if ((await hayameFleetHostIds(db, [params.hostId])).has(params.hostId)) {
    return { ok: false, reason: "This account's cars belong to Hayame, so its bookings are Hayame's revenue. Nothing is paid out to it." };
  }
  const method = await getPayoutMethod(db, params.hostId);
  if (!method.available) return { ok: false, reason: "The payout tables have not been created yet. Run db/patch_host_payouts.sql." };
  if (!method.row) return { ok: false, reason: "This host has not said where they want to be paid." };

  const ledger = await getHostLedger(db, params.hostId);
  const only = params.bookingIds?.length ? new Set(params.bookingIds) : null;
  const ready = ledger.lines.filter((line) => line.state === "ready" && line.amount > 0 && (!only || only.has(line.booking_id)));
  const amount = round2(ready.reduce((sum, line) => sum + line.amount, 0));
  if (ready.length === 0 || amount <= 0) {
    return { ok: false, reason: only ? "That trip is not waiting for approval any more. Reload the page." : "Nothing is ready to pay for this host." };
  }
  if (Math.abs(amount - round2(params.expectedAmount)) > 0.005) {
    return { ok: false, reason: "The amount owed changed while this page was open. Check the new amount and try again." };
  }

  if (params.channel === "manual" && !String(params.externalReference ?? "").trim()) {
    return { ok: false, reason: "Enter the bank or mobile money reference for the payment you made." };
  }
  // The charge box is for what the bank took to send the money, not the amount sent.
  if (params.channel === "manual" && transferFeeLooksWrong(Number(params.transferFee ?? 0), amount)) {
    return { ok: false, reason: "The transfer charge looks too high. Enter only what the bank or network charged to send the money (usually GH₵0 to GH₵20), not the amount you paid the host." };
  }
  let transferFee = round2(Math.max(Number(params.transferFee ?? 0), 0));
  if (params.channel === "paystack") {
    if (!paystackTransfersEnabled()) return { ok: false, reason: "Paystack transfers are switched off." };
    if (amount < PAYSTACK_MIN_TRANSFER) return { ok: false, reason: `Paystack cannot send less than GH₵${PAYSTACK_MIN_TRANSFER}.` };
    transferFee = PAYSTACK_TRANSFER_FEE[method.row.method] ?? 0;
    // Checked before anything is written, so a short balance costs nothing and says why.
    const balance = await paystackBalanceCedis();
    if (balance !== null && balance < amount + transferFee) {
      return {
        ok: false,
        reason: `The Paystack balance is GH₵${balance.toFixed(2)}, and this payment needs GH₵${(amount + transferFee).toFixed(2)} with Paystack's charge. Top up the balance in Paystack, or pay from the bank and record it here.`,
      };
    }
  }

  const reference = newPayoutReference();
  const status: "paid" | "processing" = params.channel === "manual" ? "paid" : "processing";
  // Written first, in one transaction, so the bookings are locked to this payout
  // before any money moves. A second click or a second admin fails right here.
  const { data: payoutId, error } = await db.rpc("record_host_payout", {
    p_host_id: params.hostId,
    p_amount: amount,
    p_transfer_fee: transferFee,
    p_channel: params.channel,
    p_status: status,
    p_reference: reference,
    p_external_reference: String(params.externalReference ?? "").trim().slice(0, 120),
    p_method: method.row.method,
    p_provider_code: method.row.provider_code,
    p_provider_name: method.row.provider_name,
    p_account_number: method.row.account_number,
    p_account_name: method.row.account_name,
    p_note: String(params.note ?? "").trim().slice(0, 500),
    p_created_by: params.actor.email,
    p_created_by_name: params.actor.name,
    p_items: ready.map((line) => ({ booking_id: line.booking_id, amount: line.amount })),
  });
  if (error) {
    if (String(error.code) === "23505") return { ok: false, reason: "One of these trips has just been paid by someone else. Reload the page." };
    if (isMissingPayoutTables(error)) return { ok: false, reason: "The payout tables have not been created yet. Run db/patch_host_payouts.sql." };
    throw error;
  }

  let needsCode = false;
  if (params.channel === "paystack") {
    try {
      const recipient = await ensureTransferRecipient(db, method.row);
      const transfer = await sendPaystackTransfer({ amount, recipientCode: recipient, reference, reason: `Hayame earnings, ${ready.length} trip${ready.length === 1 ? "" : "s"}` });
      needsCode = transfer.status === "otp";
      await db
        .from(PAYOUTS_TABLE)
        .update({
          paystack_transfer_code: transfer.transferCode || null,
          failure_reason: needsCode ? AWAITING_PAYSTACK_CODE : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", payoutId);
    } catch (failure: any) {
      // The transfer did not start: release the bookings and keep the record of the attempt.
      await closePayout(db, String(payoutId), "failed", String(failure?.message ?? "Paystack refused the transfer").slice(0, 300));
      return { ok: false, reason: `Paystack did not send the money: ${String(failure?.message ?? "unknown error")}` };
    }
  }
  return { ok: true, payoutId: String(payoutId), amount, bookings: ready.length, reference, status, needsCode };
}

/**
 * Marks a payout as failed or reversed and frees its bookings to be paid again,
 * or confirms a processing payout as paid. Returns the payout row, or null if
 * it was already in that state (so webhooks and double clicks are harmless).
 */
export async function closePayout(db: any, payoutId: string, outcome: "paid" | "failed" | "reversed", reason?: string) {
  const allowedFrom = outcome === "paid" ? ["processing"] : outcome === "failed" ? ["processing"] : ["paid", "processing"];
  const { data: updated, error } = await db
    .from(PAYOUTS_TABLE)
    .update({
      status: outcome,
      failure_reason: outcome === "paid" ? null : (reason ?? null),
      paid_at: outcome === "paid" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", payoutId)
    .in("status", allowedFrom)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!updated) return null;
  if (outcome !== "paid") await db.from(PAYOUT_ITEMS_TABLE).delete().eq("payout_id", payoutId);
  return updated;
}
