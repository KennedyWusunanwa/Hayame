import { NextResponse } from "next/server";
import { failJson } from "@/lib/api-errors";
import { requireAdminApi } from "@/lib/admin-auth";
import { logAdminAction } from "@/lib/admin-audit";
import { refreshPublicListings } from "@/lib/admin-listing-review";
import { loadCarPhotos, makeCoverPhoto } from "@/lib/car-photos";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestUser } from "@/lib/supabase/request-auth";

const MAX_PHOTOS = 7;
const MAX_PHOTO_FILE_BYTES = 4 * 1024 * 1024;

function getPhotoBucketName() {
  const configured =
    process.env.NEXT_PUBLIC_SUPABASE_CAR_PHOTOS_BUCKET ||
    process.env.SUPABASE_CAR_PHOTOS_BUCKET ||
    process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ||
    "";
  const reservedBuckets = new Set(
    [
      process.env.NEXT_PUBLIC_SUPABASE_AVATAR_BUCKET,
      process.env.NEXT_PUBLIC_SUPABASE_HOST_ID_BUCKET,
      process.env.SUPABASE_HOST_ID_BUCKET,
    ].filter(Boolean),
  );
  if (!configured || reservedBuckets.has(configured)) {
    return "car-photos";
  }
  return configured;
}

function getStoragePathFromPublicUrl(
  publicUrl: string,
  bucket: string,
): string | null {
  try {
    const url = new URL(publicUrl);
    const prefix = `/storage/v1/object/public/${bucket}/`;
    const start = url.pathname.indexOf(prefix);
    if (start === -1) return null;
    return decodeURIComponent(url.pathname.slice(start + prefix.length));
  } catch {
    return null;
  }
}

async function canManageCar(carId: string, req?: Request) {
  const adminAllowed = await requireAdminApi("vehicles.review");
  if (adminAllowed) {
    try {
      const adminClient = createSupabaseAdminClient() as any;
      const { data: car, error } = await adminClient
        .from("cars")
        .select("id,owner_id")
        .eq("id", carId)
        .single();
      if (error || !car) {
        return { ok: false as const, status: 404, message: "Car not found" };
      }
      return {
        ok: true as const,
        client: adminClient,
        car,
        isAdmin: true as const,
      };
    } catch {
      return {
        ok: false as const,
        status: 500,
        message:
          "Server storage configuration error. Missing service role key.",
      };
    }
  }

  const supabase = await createSupabaseServerClient();
  const client = supabase as any;
  const user = await getRequestUser(supabase as any, req);
  if (!user) {
    return { ok: false as const, status: 401, message: "Unauthorized" };
  }
  const { data: car, error } = await client
    .from("cars")
    .select("id,owner_id")
    .eq("id", carId)
    .single();
  if (error || !car) {
    return { ok: false as const, status: 404, message: "Car not found" };
  }
  if (car.owner_id !== user.id) {
    return { ok: false as const, status: 403, message: "Forbidden" };
  }
  return { ok: true as const, client, car, isAdmin: false as const };
}

type Params = {
  params: Promise<{ id: string }>;
};

export async function GET(req: Request, context: Params) {
  const { id: carId } = await context.params;
  try {
    const access = await canManageCar(carId, req);
    if (!access.ok) {
      return NextResponse.json(
        { message: access.message },
        { status: access.status },
      );
    }

    // Cover first, then in the order added.
    const data = await loadCarPhotos(access.client, carId);

    return NextResponse.json({
      data,
      meta: {
        max_photos: MAX_PHOTOS,
      },
    });
  } catch (error: any) {
    return failJson({
      error,
      req,
      route: "/api/cars/[id]/photos",
      status: 400,
      userMessage: "Couldn't load the car photos. Please try again.",
    });
  }
}

export async function POST(req: Request, context: Params) {
  const { id: carId } = await context.params;
  try {
    const access = await canManageCar(carId, req);
    if (!access.ok) {
      return NextResponse.json(
        { message: access.message },
        { status: access.status },
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ message: "Missing file" }, { status: 400 });
    }
    if (!file.type?.startsWith("image/")) {
      return NextResponse.json(
        { message: "Only image files are allowed" },
        { status: 400 },
      );
    }
    if (file.size > MAX_PHOTO_FILE_BYTES) {
      return NextResponse.json(
        {
          message:
            "Photo upload failed because the image file is too large. Please use a photo under 4MB.",
        },
        { status: 413 },
      );
    }

    const replacePhotoId =
      String(formData.get("replacePhotoId") ?? "").trim() || null;
    const client = access.client;
    // Storage requests use the service-role client rather than the user's
    // session client: the session's JWT can expire mid-upload for larger
    // files/slow connections, which Supabase Storage rejects with an
    // "exp claim timestamp check failed" error even though ownership was
    // already verified above.
    const storageClient = access.isAdmin
      ? access.client
      : (createSupabaseAdminClient() as any);
    const existingPhotoCount = await client
      .from("car_photos")
      .select("id", { count: "exact", head: true })
      .eq("car_id", carId);
    if (!replacePhotoId && (existingPhotoCount.count ?? 0) >= MAX_PHOTOS) {
      return NextResponse.json(
        { message: `Maximum ${MAX_PHOTOS} photos allowed.` },
        { status: 400 },
      );
    }

    const oldPhoto = replacePhotoId
      ? await client
          .from("car_photos")
          .select("id,url")
          .eq("id", replacePhotoId)
          .eq("car_id", carId)
          .single()
      : null;
    if (replacePhotoId && !oldPhoto?.data) {
      return NextResponse.json({ message: "Photo not found" }, { status: 404 });
    }

    const bucket = getPhotoBucketName();
    const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase();
    const path = `${access.car.owner_id}/${carId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const bytes = Buffer.from(await file.arrayBuffer());
    const { error: uploadError } = await storageClient.storage
      .from(bucket)
      .upload(path, bytes, {
        // Unique, never-overwritten path — immutable content, cache for a year.
        cacheControl: "31536000",
        contentType: file.type || "image/jpeg",
        upsert: false,
      });
    if (uploadError) throw uploadError;

    const {
      data: { publicUrl },
    } = storageClient.storage.from(bucket).getPublicUrl(path);

    if (replacePhotoId) {
      const { data: updatedPhoto, error: updateError } = await client
        .from("car_photos")
        .update({ url: publicUrl })
        .eq("id", replacePhotoId)
        .eq("car_id", carId)
        .select("id,url")
        .single();
      if (updateError) {
        await storageClient.storage.from(bucket).remove([path]);
        throw updateError;
      }

      const oldPath = getStoragePathFromPublicUrl(oldPhoto.data.url, bucket);
      if (oldPath) {
        await storageClient.storage.from(bucket).remove([oldPath]);
      }

      refreshPublicListings();
      return NextResponse.json({ data: updatedPhoto });
    }

    const { data: insertedPhoto, error: insertError } = await client
      .from("car_photos")
      .insert({ car_id: carId, url: publicUrl })
      .select("id,url")
      .single();
    if (insertError) {
      await storageClient.storage.from(bucket).remove([path]);
      throw insertError;
    }

    refreshPublicListings();
    return NextResponse.json({ data: insertedPhoto });
  } catch (error: any) {
    const message = error?.message ?? "Failed to upload photo";
    const status = /too large/i.test(message) ? 413 : 400;
    return failJson({
      error,
      req,
      route: "/api/cars/[id]/photos",
      status,
      userMessage: "Couldn't upload the photo. Please try again.",
    });
  }
}

/**
 * Chooses the listing's cover photo: `{ "coverPhotoId": "<photo id>" }`.
 * Admins only. The photo is moved to the front of the listing's photos, which is
 * what the home page, Explore, the listing page and both apps read as the cover
 * (see src/lib/car-photos.ts).
 */
export async function PATCH(req: Request, context: Params) {
  const { id: carId } = await context.params;
  try {
    const admin = await requireAdminApi("vehicles.review");
    if (!admin) {
      return NextResponse.json(
        { message: "Only an admin can choose the cover photo." },
        { status: 403 },
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      coverPhotoId?: string;
    };
    const photoId = String(body.coverPhotoId ?? "").trim();
    if (!photoId) {
      return NextResponse.json(
        { message: "Missing coverPhotoId" },
        { status: 400 },
      );
    }

    const adminClient = createSupabaseAdminClient() as any;
    const { data: car } = await adminClient
      .from("cars")
      .select("id,title")
      .eq("id", carId)
      .maybeSingle();
    if (!car) {
      return NextResponse.json({ message: "Car not found" }, { status: 404 });
    }

    const result = await makeCoverPhoto(adminClient, carId, photoId);
    if (!result.ok) {
      return NextResponse.json(
        { message: result.message },
        { status: result.status },
      );
    }

    if (result.changed) {
      await logAdminAction({
        action: "listing_cover_changed",
        summary: `${admin.name} chose a new cover photo for the listing ${car.title ?? carId}`,
        targetType: "car",
        targetId: carId,
        actor: admin,
      });
      refreshPublicListings();
    }

    return NextResponse.json({ data: result.photos });
  } catch (error: any) {
    return failJson({
      error,
      req,
      route: "/api/cars/[id]/photos",
      status: 400,
      userMessage: "Couldn't change the cover photo. Please try again.",
    });
  }
}

export async function DELETE(req: Request, context: Params) {
  const { id: carId } = await context.params;
  try {
    const access = await canManageCar(carId, req);
    if (!access.ok) {
      return NextResponse.json(
        { message: access.message },
        { status: access.status },
      );
    }

    const body = (await req.json().catch(() => ({}))) as { photoId?: string };
    const photoId = String(body.photoId ?? "").trim();
    if (!photoId) {
      return NextResponse.json({ message: "Missing photoId" }, { status: 400 });
    }

    const client = access.client;
    const { data: photo } = await client
      .from("car_photos")
      .select("id,url")
      .eq("id", photoId)
      .eq("car_id", carId)
      .single();
    if (!photo) {
      return NextResponse.json({ message: "Photo not found" }, { status: 404 });
    }

    const { error: deleteError } = await client
      .from("car_photos")
      .delete()
      .eq("id", photoId)
      .eq("car_id", carId);
    if (deleteError) throw deleteError;

    const bucket = getPhotoBucketName();
    const path = getStoragePathFromPublicUrl(photo.url, bucket);
    if (path) {
      const storageClient = access.isAdmin
        ? access.client
        : (createSupabaseAdminClient() as any);
      await storageClient.storage.from(bucket).remove([path]);
    }

    refreshPublicListings();
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return failJson({
      error,
      req,
      route: "/api/cars/[id]/photos",
      status: 400,
      userMessage: "Couldn't delete the photo. Please try again.",
    });
  }
}
