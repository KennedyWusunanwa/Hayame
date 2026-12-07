import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CarForm } from "@/components/car-form";
import { AvailabilityForm } from "@/components/availability-form";
import { requireAdmin } from "@/lib/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadCarPhotos } from "@/lib/car-photos";
import { getCarPin } from "@/lib/car-location";

type PageProps = {
  params: { id: string } | Promise<{ id: string }>;
};

export const dynamic = "force-dynamic";

export default async function AdminEditCarPage({ params }: PageProps) {
  await requireAdmin("vehicles.review");
  const resolvedParams = await params;
  const admin = createSupabaseAdminClient() as any;
  const { data: car } = await admin
    .from("cars")
    .select("*")
    .eq("id", resolvedParams.id)
    .maybeSingle();
  if (!car) return notFound();

  // Cover first, then in the order added.
  const existingPhotos = await loadCarPhotos(admin, car.id).catch(() => []);
  const initialPin = await getCarPin(car.id);
  const { data: owner } = car.owner_id
    ? await admin
        .from("profiles")
        .select("id,full_name")
        .eq("id", car.owner_id)
        .maybeSingle()
    : { data: null };
  const status = String(car.approval_status ?? "pending").toLowerCase();
  const statusLabel =
    status === "approved"
      ? "Live"
      : status === "rejected"
        ? "Rejected"
        : "Waiting for review";

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-primary">Admin edit</p>
          <h1 className="text-2xl font-semibold text-foreground">
            {car.title}
          </h1>
          <p className="text-sm text-gray-600">
            {statusLabel}
            {owner?.full_name ? (
              <>
                {" \u00b7 Host: "}
                <Link
                  href={`/admin/users/${owner.id}`}
                  className="font-semibold text-brand hover:underline"
                >
                  {owner.full_name}
                </Link>
              </>
            ) : null}
          </p>
          <p className="mt-1 text-sm text-gray-600">
            Change anything below: details, prices, rules, photos, the cover
            photo and blocked dates.{" "}
            {status === "approved"
              ? "Saving publishes the changes straight away."
              : "Saving also approves the listing and puts it live."}{" "}
            Photo and cover changes are saved as soon as you make them.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <Link
            href={`/admin/cars/${car.id}/preview`}
            className="text-sm font-semibold text-brand"
          >
            Preview
          </Link>
          <Link
            href="/admin?tab=vehicles"
            className="text-sm font-semibold text-brand"
          >
            Back to vehicles
          </Link>
        </div>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Car details</CardTitle>
        </CardHeader>
        <CardContent>
          <CarForm
            carId={car.id}
            redirectTo="/admin?tab=vehicles"
            existingPhotos={existingPhotos}
            canChooseCover
            initialPin={initialPin}
            defaultValues={{
              title: car.title ?? "",
              description: car.description ?? "",
              daily_price: Number(car.daily_price ?? 0),
              city: car.city ?? "",
              region: car.region ?? "",
              car_type: car.car_type ?? "",
              brand: (car as any).brand ?? "",
              model: (car as any).model ?? "",
              fuel_type: (car as any).fuel_type ?? undefined,
              car_year: (car as any).car_year ?? undefined,
              seats: car.seats ?? undefined,
              transmission: car.transmission ?? undefined,
              features: car.features ?? [],
              is_available: car.is_available ?? true,
              instant_book: (car as any).instant_book ?? false,
              delivery_available: (car as any).delivery_available ?? false,
              allow_one_day_booking:
                (car as any).allow_one_day_booking ?? false,
              min_trip_days:
                (car as any).min_trip_days ?? undefined,
              allow_outside_accra:
                (car as any).allow_outside_accra ?? true,
              with_driver: (car as any).with_driver ?? false,
              air_conditioning: (car as any).air_conditioning ?? false,
              delivery_fee: Number((car as any).delivery_fee ?? 0),
              insurance_fee: Number((car as any).insurance_fee ?? 0),
              deposit_amount: Number((car as any).deposit_amount ?? 0),
              outside_accra_fee: Number((car as any).outside_accra_fee ?? 0),
              cancellation_policy:
                (car as any).cancellation_policy ?? "moderate",
            }}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Availability</CardTitle>
        </CardHeader>
        <CardContent>
          <AvailabilityForm carId={car.id} />
        </CardContent>
      </Card>
    </div>
  );
}
