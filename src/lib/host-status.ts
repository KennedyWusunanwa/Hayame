import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type HostApplicationStatus = "pending" | "approved" | "rejected" | null;

export async function getHostStatus(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{
  isHost: boolean;
  status: HostApplicationStatus;
  /** True when the profile could not be read, so "not a host" is not actually known. */
  unavailable?: boolean;
}> {
  const [applicationResult, profileResult] = await Promise.all([
    supabase
      .from("host_applications")
      .select("status")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("profiles").select("is_host").eq("id", userId).maybeSingle(),
  ]);

  const profileIsHost = Boolean(
    (profileResult.data as { is_host?: boolean } | null)?.is_host,
  );
  const status =
    (applicationResult.data as { status?: HostApplicationStatus } | null)
      ?.status ?? null;

  // If profiles.is_host is already true, keep host access even if the latest application row is stale/pending.
  if (profileIsHost) {
    return { isHost: true, status: status ?? "approved" };
  }

  const unavailable = Boolean(profileResult.error);

  if (applicationResult.error) {
    return { isHost: false, status: null, unavailable };
  }

  if (status) {
    return {
      isHost: status === "approved",
      status,
      unavailable: unavailable && status !== "approved",
    };
  }

  return { isHost: false, status: null, unavailable };
}

export const HOST_NOT_APPROVED_MESSAGE =
  "Only approved hosts can do this. Your host application has not been approved yet.";
export const HOST_CHECK_FAILED_MESSAGE =
  "We couldn't confirm your host account just now. Please try again.";

/**
 * Host gate for API routes. A failed lookup used to read as "not a host", so an
 * approved host could be told "Host approval required" on a passing database
 * hiccup. This checks with the service role first (app requests carry a bearer
 * token, so the cookie client is anonymous), tries once more with the request's
 * own client, and reports "could not check" (503) apart from "not approved" (403).
 */
export async function checkHostAccess(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{ ok: true } | { ok: false; status: 403 | 503; message: string }> {
  const admin = (() => {
    try {
      return createSupabaseAdminClient() as unknown as SupabaseClient<Database>;
    } catch {
      return null;
    }
  })();

  const attempts = admin ? [admin, supabase] : [supabase, supabase];
  let couldNotCheck = false;
  for (const [index, client] of attempts.entries()) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, 250));
    try {
      const result = await getHostStatus(client, userId);
      if (result.isHost) return { ok: true };
      if (!result.unavailable) {
        return { ok: false, status: 403, message: HOST_NOT_APPROVED_MESSAGE };
      }
      couldNotCheck = true;
    } catch {
      couldNotCheck = true;
    }
  }

  return couldNotCheck
    ? { ok: false, status: 503, message: HOST_CHECK_FAILED_MESSAGE }
    : { ok: false, status: 403, message: HOST_NOT_APPROVED_MESSAGE };
}
