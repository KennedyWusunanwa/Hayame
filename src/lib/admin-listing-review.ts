import "server-only";
import { revalidatePath } from "next/cache";
import { logAdminAction } from "@/lib/admin-audit";
import type { AdminIdentity } from "@/lib/admin-identity";
import { buildListingDecisionEmail, sendEmailSafe } from "@/lib/email";
import { sendPushNotificationsToUsers } from "@/lib/push";

/**
 * The public pages that list cars are cached for a few minutes. Call this after a
 * listing is approved, rejected or deleted so the change shows straight away
 * instead of when the cache next expires.
 */
export function refreshPublicListings() {
  try {
    revalidatePath("/", "layout");
  } catch (error) {
    console.error("[admin] could not refresh the public pages", error);
  }
}

/**
 * Approves or rejects a listing: saves the decision, writes the audit row, tells the
 * host by email and push, and refreshes the public pages. Used by the moderation
 * queue and by the vehicles page, so both do exactly the same thing.
 */
export async function reviewListing(params: {
  admin: any;
  actor: AdminIdentity;
  carId: string;
  action: "approve" | "reject";
  reason?: string | null;
}) {
  const { admin, actor, carId, action } = params;
  const approved = action === "approve";
  const reason = params.reason?.trim() ?? "";

  const { data: car } = await admin
    .from("cars")
    .select("id,title,owner_id")
    .eq("id", carId)
    .maybeSingle();

  const { error } = await admin
    .from("cars")
    .update({
      approval_status: approved ? "approved" : "rejected",
      reviewed_at: new Date().toISOString(),
      reviewed_by: actor.email,
      rejection_reason: approved ? null : reason || "Rejected by admin",
    })
    .eq("id", carId);
  if (error) {
    console.error("[admin] listing review failed", error.message);
    return { ok: false as const };
  }

  const carTitle = (car as { title?: string | null } | null)?.title ?? null;
  await logAdminAction({
    action: approved ? "listing_approved" : "listing_rejected",
    summary: `${actor.name} ${approved ? "approved" : "rejected"} the listing ${carTitle ?? carId}`,
    targetId: carId,
    targetType: "car",
    metadata: approved ? null : { reason },
    actor,
  });

  // Tell the host (email + push).
  const ownerId = (car as { owner_id?: string } | null)?.owner_id ?? null;
  if (ownerId) {
    try {
      const { data: hostAuth } = await admin.auth.admin.getUserById(ownerId);
      const { data: hostProfile } = await admin
        .from("profiles")
        .select("full_name")
        .eq("id", ownerId)
        .maybeSingle();
      const hostEmail = hostAuth?.user?.email ?? null;
      const hostName =
        (hostProfile as { full_name?: string | null } | null)?.full_name ?? null;
      if (hostEmail) {
        const email = buildListingDecisionEmail({
          approved,
          hostName,
          carTitle,
          carId,
          reason: approved ? null : reason || "Rejected by admin",
        });
        await sendEmailSafe({
          to: hostEmail,
          ...email,
          idempotencyKey: `listing:${carId}:${action}`,
        });
      }
    } catch (emailError) {
      console.error("[admin] listing decision email failed", emailError);
    }

    try {
      await sendPushNotificationsToUsers({
        adminClient: admin,
        userIds: [ownerId],
        title: approved ? "Listing approved" : "Listing needs changes",
        body: approved
          ? `${carTitle ?? "Your listing"} is approved and now live for renters.`
          : `${carTitle ?? "Your listing"} was not approved.${reason ? ` Reason: ${reason}` : ""}`,
        collapseId: `listing:${carId}`,
        preferenceKey: "account_security",
        notificationCategory: "account_security",
        data: {
          type: "listing_status",
          carId: String(carId),
          status: approved ? "approved" : "rejected",
        },
      });
    } catch (pushError) {
      console.error("[admin] listing decision push failed", pushError);
    }
  }

  refreshPublicListings();
  return { ok: true as const, title: carTitle };
}
