import "server-only";
import { buildHowToVideoEmail, sendEmailSafe } from "@/lib/email";
import { getRenterVerificationState } from "@/lib/renter-verification";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Greets a new user once their email address is confirmed: how to book, with the
 * how-to videos, and a request to verify their identity if they have not yet.
 *
 * Sent once per account. The marker lives on the auth record (`app_metadata`),
 * so it needs no database change and the user cannot edit it.
 * Never throws: a mail problem must not break sign-up.
 */
export async function sendWelcomeEmailOnce(userId: string) {
  try {
    const admin = createSupabaseAdminClient() as any;
    const { data } = await admin.auth.admin.getUserById(userId);
    const user = data?.user;
    if (!user?.email || user.app_metadata?.welcome_sent_at) return { sent: false };

    const { data: profile } = await admin
      .from("profiles")
      .select("full_name,is_host")
      .eq("id", userId)
      .maybeSingle();
    // Hosts are welcomed by the approval email, with the hosting videos.
    if ((profile as { is_host?: boolean | null } | null)?.is_host) return { sent: false };

    let askToVerify = true;
    try {
      const state = await getRenterVerificationState(admin, userId);
      askToVerify = state.required && state.available && (state.status === "unverified" || state.status === "rejected");
    } catch {
      askToVerify = true;
    }

    const fullName =
      (profile as { full_name?: string | null } | null)?.full_name ??
      (user.user_metadata?.full_name as string | undefined) ??
      (user.user_metadata?.first_name as string | undefined) ??
      null;
    const result: any = await sendEmailSafe({
      to: user.email,
      ...buildHowToVideoEmail({ audience: "renter", fullName, welcome: true, askToVerify }),
      idempotencyKey: `welcome:${userId}`,
    });
    if (!result || result.skipped || result.error) return { sent: false };

    await admin.auth.admin.updateUserById(userId, {
      app_metadata: { ...(user.app_metadata ?? {}), welcome_sent_at: new Date().toISOString() },
    });
    return { sent: true };
  } catch (error) {
    console.error("[welcome] could not send the welcome email", error);
    return { sent: false };
  }
}
