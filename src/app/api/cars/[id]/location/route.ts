import { NextResponse } from "next/server";
import { failJson } from "@/lib/api-errors";
import { requireAdminApi } from "@/lib/admin-auth";
import { logAdminAction } from "@/lib/admin-audit";
import {
  areaForPin,
  getCarPin,
  parsePinInput,
  saveCarPin,
} from "@/lib/car-location";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getRequestUser } from "@/lib/supabase/request-auth";

type Params = {
  params: Promise<{ id: string }>;
};

// The answer depends on who is asking; never let a cache share it.
const PRIVATE = { "Cache-Control": "private, no-store" };

async function whoIsAsking(req: Request, carId: string) {
  const admin = createSupabaseAdminClient() as any;
  const { data: car } = await admin
    .from("cars")
    .select("id,title,owner_id,approval_status")
    .eq("id", carId)
    .maybeSingle();
  if (!car) return null;

  const adminUser = await requireAdminApi("vehicles.review");
  const supabase = await createSupabaseServerClient();
  const user = await getRequestUser(supabase as any, req);
  const isOwner = Boolean(user?.id && car.owner_id === user.id);
  return {
    car: car as {
      id: string;
      title: string | null;
      owner_id: string;
      approval_status: string | null;
    },
    adminUser,
    user,
    isOwner,
  };
}

/**
 * Where the car is.
 *
 * Everyone gets `area`: a circle that contains the car, with its centre
 * moved. Only a Hayame admin and the car's own host also get `pin`, the
 * exact spot.
 */
export async function GET(req: Request, context: Params) {
  const { id } = await context.params;
  try {
    const asking = await whoIsAsking(req, id);
    if (!asking) {
      return NextResponse.json(
        { message: "Car not found" },
        { status: 404, headers: PRIVATE },
      );
    }
    const { car, adminUser, isOwner } = asking;
    const mayKnowExactly = Boolean(adminUser) || isOwner;
    if (!mayKnowExactly && car.approval_status !== "approved") {
      return NextResponse.json(
        { message: "Car not found" },
        { status: 404, headers: PRIVATE },
      );
    }

    const pin = await getCarPin(id);
    const area = pin ? areaForPin(id, pin) : null;
    return NextResponse.json(
      { data: mayKnowExactly ? { area, pin } : { area } },
      { headers: PRIVATE },
    );
  } catch (error) {
    return failJson({ error, req, route: "/api/cars/[id]/location" });
  }
}

/** Sets the exact spot. The car's host or a Hayame admin only. */
export async function PUT(req: Request, context: Params) {
  const { id } = await context.params;
  try {
    const asking = await whoIsAsking(req, id);
    if (!asking) {
      return NextResponse.json(
        { message: "Car not found" },
        { status: 404, headers: PRIVATE },
      );
    }
    const { car, adminUser, user, isOwner } = asking;
    if (!adminUser && !isOwner) {
      return NextResponse.json(
        { message: user ? "Forbidden" : "Unauthorized" },
        { status: user ? 403 : 401, headers: PRIVATE },
      );
    }

    const parsed = parsePinInput(await req.json().catch(() => null));
    if (!parsed.ok) {
      return NextResponse.json(
        { message: parsed.message },
        { status: 400, headers: PRIVATE },
      );
    }

    const before = await getCarPin(id);
    const saved = await saveCarPin({
      carId: id,
      pin: parsed.pin,
      // The host's own change is recorded as theirs even if they are also
      // signed in to the admin area in the same browser.
      setBy: isOwner ? String(user?.id) : `admin:${adminUser?.email ?? "admin"}`,
    });
    if (!saved.ok) {
      return NextResponse.json(
        {
          message: saved.notReady
            ? "Saving a car's location is not switched on yet. Please try again later."
            : "We could not save the car's location. Please try again.",
        },
        { status: saved.notReady ? 503 : 500, headers: PRIVATE },
      );
    }

    const moved =
      !before || before.lat !== parsed.pin.lat || before.lng !== parsed.pin.lng;
    if (moved) {
      const title = car.title ?? id;
      await logAdminAction({
        action: isOwner
          ? "listing_location_set_by_host"
          : "listing_location_set_by_admin",
        summary: isOwner
          ? `The host ${before ? "moved" : "set"} the location pin of ${title}`
          : `${adminUser?.name ?? "An admin"} ${before ? "moved" : "set"} the location pin of ${title}`,
        targetType: "car",
        targetId: id,
        // The coordinates stay out of the audit log on purpose: more people
        // can read the log than may see where a car is kept.
        metadata: isOwner ? { host_id: user?.id ?? null } : null,
        actor: isOwner ? null : adminUser,
        silent: true,
      });
    }

    return NextResponse.json(
      { data: { pin: parsed.pin, area: areaForPin(id, parsed.pin) } },
      { headers: PRIVATE },
    );
  } catch (error) {
    return failJson({
      error,
      req,
      route: "/api/cars/[id]/location",
      userMessage: "We could not save the car's location. Please try again.",
    });
  }
}
