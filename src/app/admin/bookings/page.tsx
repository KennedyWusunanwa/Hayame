import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarClock, CarFront, KeyRound, Undo2 } from "lucide-react";
import { AdminSearchForm } from "@/components/admin/admin-search";
import { BookingStagePill } from "@/components/admin/booking-stage-pill";
import { PageHeader, Panel } from "@/components/admin/admin-ui";
import { requireAdmin } from "@/lib/admin-auth";
import {
  VIEWS,
  addDays,
  bookingCode,
  bookingStage,
  cedis,
  daysLabel,
  findExtensions,
  formatTripRange,
  ghanaToday,
  paymentLabel,
  resolveView,
  stageWithExtension,
  tripArea,
  tripDays,
  type BookingStage,
  type ExtensionLink,
} from "@/lib/admin-bookings";
import { resolveCarImage } from "@/lib/car-images";
import { offlinePaymentProgress, isOfflinePayment } from "@/lib/offline-payments";
import { OPEN_DISPUTE_STATUSES, hayameFleetHostIds } from "@/lib/payouts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 30;

const LIST_SELECT =
  "id,car_id,renter_id,start_date,end_date,status,payment_status,payment_provider,payment_reference,total_price,created_at,paid_at,hold_expires_at,trip_use_region,trip_use_city,trip_outside_accra,delivery_address,cars(id,title,owner_id,city,region,car_type,car_photos(url,created_at))";

async function inChunks<T>(ids: string[], size: number, work: (chunk: string[]) => Promise<T[]>) {
  const out: T[] = [];
  for (let index = 0; index < ids.length; index += size) out.push(...(await work(ids.slice(index, index + size))));
  return out;
}

type Row = {
  id: string;
  car_id: string;
  renter_id: string;
  start_date: string;
  end_date: string;
  status: string;
  payment_status: string | null;
  payment_provider: string | null;
  payment_reference: string | null;
  total_price: number | null;
  created_at: string;
  paid_at: string | null;
  hold_expires_at: string | null;
  trip_use_region: string | null;
  trip_use_city: string | null;
  trip_outside_accra: boolean | null;
  delivery_address: string | null;
  cars: { id: string; title: string | null; owner_id: string | null; city: string | null; region: string | null; car_type: string | null; car_photos: { url: string | null }[] | null } | null;
};

export default async function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; q?: string; page?: string; renter?: string; host?: string; car?: string }>;
}) {
  await requireAdmin("bookings.view");
  const params = await searchParams;
  const view = resolveView(params.view);
  const query = (params.q ?? "").trim();
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const renterFilter = params.renter?.trim() || undefined;
  const hostFilter = params.host?.trim() || undefined;
  const carFilter = params.car?.trim() || undefined;
  const today = ghanaToday();
  const weekAhead = addDays(today, 7);

  const db = createSupabaseAdminClient() as any;
  let bookingsQuery = db
    .from("bookings")
    .select(LIST_SELECT)
    .order("start_date", { ascending: false })
    .order("created_at", { referencedTable: "cars.car_photos", ascending: true })
    .limit(3000);
  if (renterFilter) bookingsQuery = bookingsQuery.eq("renter_id", renterFilter);
  if (carFilter) bookingsQuery = bookingsQuery.eq("car_id", carFilter);
  const { data: bookingData, error } = await bookingsQuery;
  const rows = ((bookingData ?? []) as Row[]).filter((row) => !hostFilter || row.cars?.owner_id === hostFilter);

  const personIds = [...new Set(rows.flatMap((row) => [row.renter_id, row.cars?.owner_id ?? ""]).filter(Boolean))];
  const hostIds = [...new Set(rows.map((row) => row.cars?.owner_id ?? "").filter(Boolean))];
  const bookingIds = rows.map((row) => row.id);
  const [people, disputeRows, fleet] = await Promise.all([
    inChunks(personIds, 200, async (chunk) => {
      const { data } = await db.from("profiles").select("id,full_name,phone").in("id", chunk);
      return (data ?? []) as { id: string; full_name: string | null; phone: string | null }[];
    }),
    inChunks(bookingIds, 200, async (chunk) => {
      const { data } = await db.from("disputes").select("booking_id,status").in("booking_id", chunk);
      return (data ?? []) as { booking_id: string; status: string | null }[];
    }),
    hayameFleetHostIds(db, hostIds),
  ]);
  const personById = new Map(people.map((person) => [person.id, person]));
  const nameOf = (id?: string | null) => personById.get(id ?? "")?.full_name?.trim() || "Unknown";
  const disputed = new Set(
    disputeRows.filter((row) => OPEN_DISPUTE_STATUSES.has(String(row.status ?? "").toLowerCase())).map((row) => row.booking_id),
  );

  const extensions = findExtensions(rows);
  const enriched = rows.map((row) => {
    const extension = extensions.get(row.id);
    const stage = stageWithExtension(bookingStage(row, today), extension);
    const owed =
      row.payment_status === "paid" && isOfflinePayment(row.payment_provider)
        ? offlinePaymentProgress(row.payment_reference, Number(row.total_price ?? 0)).owed
        : 0;
    const issues = [
      stage === "paid_unconfirmed" ? "Paid but never confirmed" : null,
      row.payment_status === "refund_failed" ? "Refund failed" : null,
      owed > 0 ? `${cedis(owed)} still owed` : null,
      disputed.has(row.id) ? "Open dispute" : null,
    ].filter((issue): issue is string => Boolean(issue));
    return {
      row,
      stage,
      extension,
      owed,
      issues,
      renter: nameOf(row.renter_id),
      renterPhone: personById.get(row.renter_id)?.phone ?? null,
      host: nameOf(row.cars?.owner_id),
      hayameCar: Boolean(row.cars?.owner_id && fleet.has(row.cars.owner_id)),
    };
  });

  // --- Today at a glance (ignores the tab and search, keeps a renter/host/car filter)
  const pickupsToday = enriched.filter((item) => item.stage === "starts_today");
  const returnsToday = enriched.filter((item) => item.stage === "returns_today");
  const onTrip = enriched.filter((item) => item.stage === "on_trip" || item.stage === "returns_today");
  const nextWeek = enriched.filter((item) => item.stage === "upcoming" && !item.extension?.extends && item.row.start_date <= weekAhead);
  const waiting = enriched.filter((item) => item.stage === "awaiting_host" || item.stage === "paid_unconfirmed");

  // --- The list -------------------------------------------------------------
  const lowered = query.toLowerCase();
  const matchesSearch = (item: (typeof enriched)[number]) =>
    !lowered ||
    [
      item.renter,
      item.renterPhone,
      item.host,
      item.row.cars?.title,
      item.row.id,
      bookingCode(item.row.id),
      item.row.payment_reference,
      item.row.trip_use_city,
      item.row.trip_use_region,
    ]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(lowered));
  const searched = enriched.filter(matchesSearch);
  const inView = (key: (typeof VIEWS)[number]["key"]) => {
    const stages = VIEWS.find((item) => item.key === key)?.stages;
    return stages ? searched.filter((item) => stages.includes(item.stage)) : searched;
  };
  const stageOrder = VIEWS[0].stages as BookingStage[];
  const listed = [...inView(view)].sort((a, b) => {
    if (view === "current") {
      const byStage = stageOrder.indexOf(a.stage) - stageOrder.indexOf(b.stage);
      return byStage !== 0 ? byStage : a.row.start_date.localeCompare(b.row.start_date);
    }
    if (view === "unfinished") return b.row.created_at.localeCompare(a.row.created_at);
    return b.row.start_date.localeCompare(a.row.start_date) || b.row.created_at.localeCompare(a.row.created_at);
  });
  const pageCount = Math.max(1, Math.ceil(listed.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = listed.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const filterLabel = renterFilter
    ? `Trips booked by ${nameOf(renterFilter)}`
    : hostFilter
      ? `Bookings on ${nameOf(hostFilter)}'s cars`
      : carFilter
        ? `Bookings on ${rows[0]?.cars?.title ?? "this car"}`
        : null;

  const href = (overrides: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams();
    const merged: Record<string, string | number | undefined> = {
      view: view === "current" ? undefined : view,
      q: query || undefined,
      renter: renterFilter,
      host: hostFilter,
      car: carFilter,
      ...overrides,
    };
    Object.entries(merged).forEach(([key, value]) => {
      if (value === undefined || value === "") return;
      next.set(key, String(value));
    });
    const text = next.toString();
    return text ? `/admin/bookings?${text}` : "/admin/bookings";
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Bookings"
        description="Every booking on Hayame: who is collecting a car today, who is out on a trip, what is coming up, and the full details of each trip."
      />

      {error ? (
        <Panel>
          <p className="text-sm text-red-700">Bookings could not be loaded. Refresh to try again.</p>
        </Panel>
      ) : null}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat icon={KeyRound} label="Pick-ups today" value={pickupsToday.length} helper="Cars going out today" />
        <Stat icon={Undo2} label="Returns today" value={returnsToday.length} helper="Cars due back today" />
        <Stat icon={CarFront} label="On a trip now" value={onTrip.length} helper="Cars out with renters" />
        <Stat
          icon={CalendarClock}
          label="Starting in 7 days"
          value={nextWeek.length}
          helper={waiting.length > 0 ? `${waiting.length} waiting for the host or a check` : "Confirmed and paid"}
        />
      </div>

      {pickupsToday.length > 0 || returnsToday.length > 0 ? (
        <Panel title="Today" description="Call the renter or host if a hand-over looks off.">
          <div className="grid gap-4 lg:grid-cols-2">
            <TodayList title="Picking up" empty="No pick-ups today." items={pickupsToday} />
            <TodayList title="Bringing back" empty="No returns today." items={returnsToday} />
          </div>
        </Panel>
      ) : null}

      {filterLabel ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand/30 bg-brand/5 px-4 py-2.5 text-sm">
          <span className="font-semibold text-[#0A2B54]">{filterLabel}</span>
          <Link href={href({ renter: undefined, host: undefined, car: undefined, page: undefined })} className="font-semibold text-brand hover:underline">
            Show all bookings
          </Link>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {VIEWS.map((item) => (
            <Link
              key={item.key}
              href={href({ view: item.key === "current" ? undefined : item.key, page: undefined })}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-sm font-semibold transition",
                item.key === view ? "border-[#0A2B54] bg-[#0A2B54] text-white" : "border-border bg-white text-gray-700 hover:bg-gray-50",
              )}
            >
              {item.label}
              <span className={cn("ml-2", item.key === view ? "text-white/75" : "text-gray-500")}>{inView(item.key).length}</span>
            </Link>
          ))}
        </div>
        <AdminSearchForm
          action="/admin/bookings"
          placeholder="Search name, car, town or booking no."
          query={query}
          className="w-full sm:w-80"
          keep={{ view: view === "current" ? undefined : view, renter: renterFilter, host: hostFilter, car: carFilter }}
        />
      </div>

      <Panel>
        {visible.length === 0 ? (
          <div className="py-6 text-center text-sm text-gray-600">
            <p>{query ? "No bookings match that search." : "No bookings here right now."}</p>
            {view !== "all" ? (
              <Link href={href({ view: "all", page: undefined })} className="mt-2 inline-block font-semibold text-brand hover:underline">
                See all bookings
              </Link>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-border/70">
            {visible.map((item) => (
              <li key={item.row.id}>
                <BookingRow item={item} />
              </li>
            ))}
          </ul>
        )}
        {pageCount > 1 ? (
          <div className="mt-4 flex items-center justify-between border-t border-border/70 pt-4 text-sm">
            <p className="text-gray-600">
              Page {currentPage} of {pageCount} · {listed.length} bookings
            </p>
            <div className="flex gap-2">
              {currentPage > 1 ? (
                <Link href={href({ page: currentPage - 1 })} className="rounded-lg border border-border bg-white px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50">
                  Previous
                </Link>
              ) : null}
              {currentPage < pageCount ? (
                <Link href={href({ page: currentPage + 1 })} className="rounded-lg border border-border bg-white px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50">
                  Next
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}

type Item = {
  row: Row;
  stage: BookingStage;
  extension?: ExtensionLink;
  issues: string[];
  renter: string;
  renterPhone: string | null;
  host: string;
  hayameCar: boolean;
};

function carPhoto(row: Row) {
  return resolveCarImage(row.cars?.car_photos?.[0]?.url, {
    id: row.car_id,
    title: row.cars?.title ?? undefined,
    city: row.cars?.city ?? undefined,
    region: row.cars?.region ?? undefined,
    carType: row.cars?.car_type ?? undefined,
  });
}

function BookingRow({ item }: { item: Item }) {
  const { row } = item;
  const area = tripArea(row);
  const days = tripDays(row.start_date, row.end_date);
  return (
    <Link
      href={`/admin/bookings/${row.id}`}
      className="group grid grid-cols-[72px_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-xl px-1 py-3.5 transition hover:bg-gray-50 sm:grid-cols-[104px_minmax(0,1fr)_auto] sm:px-2"
    >
      <div className="relative row-span-2 aspect-[4/3] overflow-hidden rounded-lg bg-gray-100 sm:row-span-1">
        <Image src={carPhoto(row)} alt="" fill sizes="104px" className="object-cover" />
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-bold text-[#0A2B54]">{row.cars?.title ?? "Car"}</p>
          <BookingStagePill stage={item.stage} />
          {item.hayameCar ? <span className="rounded-full bg-[#0A2B54]/10 px-2 py-0.5 text-[11px] font-bold text-[#0A2B54]">Hayame&apos;s car</span> : null}
          {item.extension?.extends ? (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-700">Extension of {bookingCode(item.extension.extends)}</span>
          ) : null}
          {item.extension?.extendedBy ? (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-700">Extended</span>
          ) : null}
          {item.issues.map((issue) => (
            <span key={issue} className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800">
              {issue}
            </span>
          ))}
        </div>
        <p className="mt-1 text-sm text-gray-800">
          <span className="font-semibold">{item.renter}</span>
          <span className="text-gray-500"> renting from </span>
          <span className="font-semibold">{item.host}</span>
        </p>
        <p className="mt-0.5 text-sm text-gray-600">
          {formatTripRange(row.start_date, row.end_date)} · {daysLabel(days)}
        </p>
        <p className="mt-0.5 text-xs text-gray-500">
          {area.outside && area.known ? <span className="font-semibold text-amber-800">Outside Accra: </span> : null}
          {area.label}
          {row.delivery_address ? " · Delivery" : " · Pick-up from host"}
        </p>
      </div>
      <div className="col-start-2 flex items-end justify-between gap-3 sm:col-start-3 sm:flex-col sm:items-end sm:justify-center sm:text-right">
        <div>
          <p className="font-semibold text-foreground">{cedis(row.total_price)}</p>
          <p className="text-xs text-gray-500">{paymentLabel(row)}</p>
        </div>
        <p className="flex items-center gap-1 font-mono text-[11px] text-gray-400">
          {bookingCode(row.id)}
          <ArrowRight className="h-3.5 w-3.5 text-gray-300 transition group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden="true" />
        </p>
      </div>
    </Link>
  );
}

function TodayList({ title, empty, items }: { title: string; empty: string; items: Item[] }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gray-500">{title}</p>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-gray-600">{empty}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {items.map((item) => (
            <li key={item.row.id}>
              <Link href={`/admin/bookings/${item.row.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-border/80 px-3 py-2.5 transition hover:bg-gray-50">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#0A2B54]">{item.row.cars?.title ?? "Car"}</p>
                  <p className="truncate text-xs text-gray-600">
                    {item.renter}
                    {item.renterPhone ? ` · ${item.renterPhone}` : ""} · host {item.host}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({ icon: Icon, label, value, helper }: { icon: typeof CarFront; label: string; value: number; helper: string }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-white p-3.5 shadow-sm sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium leading-snug text-gray-600">{label}</p>
        <Icon className="h-4 w-4 text-brand" aria-hidden="true" />
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
      <p className="mt-1 text-xs text-gray-500">{helper}</p>
    </div>
  );
}
