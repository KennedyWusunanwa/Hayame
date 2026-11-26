import { NextResponse } from "next/server";
import { failJson } from "@/lib/api-errors";
import { buildPayoutMethodChangedEmail, sendEmailSafe } from "@/lib/email";
import {
  PAYOUT_CHANGES_TABLE,
  PAYOUT_METHODS_TABLE,
  cleanAccountName,
  getPayoutMethod,
  isMissingPayoutTables,
  listPayoutProviders,
  namesMatch,
  normaliseBankAccount,
  normaliseGhanaMobile,
  payoutMethodDto,
  registerTransferRecipient,
  removeTransferRecipient,
  resolveAccountName,
} from "@/lib/payouts";
import { checkRateLimit } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getRequestUser } from "@/lib/supabase/request-auth";

export const dynamic = "force-dynamic";

const UNAVAILABLE = "Payout details can't be saved right now. Please try again shortly.";

function requestMeta(req: Request) {
  return {
    ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null,
    user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
  };
}

export async function GET(req: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const user = await getRequestUser(supabase as any, req);
    if (!user) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    const { row, available } = await getPayoutMethod(createSupabaseAdminClient() as any, user.id);
    return NextResponse.json({ data: { available, method: payoutMethodDto(row) } });
  } catch (error: any) {
    return failJson({ error, req, route: "/api/payouts/method", status: 400, userMessage: "Couldn't load your payout details. Please try again." });
  }
}

/** Set or replace where the signed-in host is paid. */
export async function PUT(req: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const user = await getRequestUser(supabase as any, req);
    if (!user) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    // Changing where money goes is the step a thief would take, so it is rate limited.
    const limit = await checkRateLimit({ scope: "payout-method", identifier: user.id, limit: 6, windowSeconds: 3600 }).catch(() => null);
    if (limit && limit.allowed === false) {
      return NextResponse.json({ message: "Too many changes. Please try again in an hour." }, { status: 429 });
    }

    const db = createSupabaseAdminClient() as any;
    const { data: profile } = await db.from("profiles").select("id,full_name,is_host").eq("id", user.id).maybeSingle();
    if (!profile?.is_host) {
      return NextResponse.json({ message: "Payout details are for approved hosts." }, { status: 403 });
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const method = body?.method === "bank" ? "bank" : body?.method === "mobile_money" ? "mobile_money" : null;
    if (!method) return NextResponse.json({ message: "Choose bank account or mobile money." }, { status: 400 });

    const providers = await listPayoutProviders();
    const provider = providers.find((item) => item.code === String(body?.provider_code ?? "") && item.method === method);
    if (!provider) {
      return NextResponse.json({ message: method === "bank" ? "Choose your bank from the list." : "Choose your mobile money network." }, { status: 400 });
    }

    const accountNumber = method === "bank" ? normaliseBankAccount(String(body?.account_number ?? "")) : normaliseGhanaMobile(String(body?.account_number ?? ""));
    if (!accountNumber) {
      return NextResponse.json(
        { message: method === "bank" ? "Enter your bank account number (digits only)." : "Enter a valid Ghana mobile money number, for example 024 123 4567." },
        { status: 400 },
      );
    }
    const accountName = cleanAccountName(String(body?.account_name ?? ""));
    if (!accountName) {
      return NextResponse.json({ message: "Enter the name on the account, exactly as your bank or network has it." }, { status: 400 });
    }

    const current = await getPayoutMethod(db, user.id);
    if (!current.available) return NextResponse.json({ message: UNAVAILABLE }, { status: 503 });

    const resolvedName = await resolveAccountName(provider.code, accountNumber);
    const row = {
      host_id: user.id,
      method,
      provider_code: provider.code,
      provider_name: provider.name,
      account_number: accountNumber,
      account_name: accountName,
      resolved_name: resolvedName,
      name_verified: resolvedName ? namesMatch(resolvedName, accountName) : false,
      // A new account needs a new Paystack recipient.
      paystack_recipient_code: null,
      updated_at: new Date().toISOString(),
    };
    const { data: saved, error } = await db.from(PAYOUT_METHODS_TABLE).upsert(row, { onConflict: "host_id" }).select("*").maybeSingle();
    if (error) {
      if (isMissingPayoutTables(error)) return NextResponse.json({ message: UNAVAILABLE }, { status: 503 });
      throw error;
    }

    // Paystack is told about the account straight away, so a payout can be sent to
    // it the moment it is approved. If Paystack cannot be reached the account is
    // still saved, and it is registered when the first payout is approved.
    if (saved && process.env.PAYSTACK_SECRET_KEY) {
      try {
        saved.paystack_recipient_code = await registerTransferRecipient(db, saved, user.id);
        const previous = current.row?.paystack_recipient_code;
        if (previous && previous !== saved.paystack_recipient_code) await removeTransferRecipient(previous);
      } catch (registerError) {
        console.error("[payouts/method] could not register the account with Paystack", registerError);
      }
    }

    const changed = Boolean(current.row);
    await db.from(PAYOUT_CHANGES_TABLE).insert({
      host_id: user.id,
      action: changed ? "changed" : "set",
      method,
      provider_name: provider.name,
      account_number_last4: accountNumber.slice(-4),
      account_name: accountName,
      ...requestMeta(req),
    });

    // Tell the host by email every time, so a change they did not make is noticed at once.
    if (user.email) {
      const mail = buildPayoutMethodChangedEmail({
        hostName: profile.full_name,
        providerName: provider.name,
        accountLast4: accountNumber.slice(-4),
        changed,
      });
      await sendEmailSafe({ to: user.email, subject: mail.subject, html: mail.html, text: mail.text });
    }

    return NextResponse.json({
      data: { available: true, method: payoutMethodDto(saved) },
      message: resolvedName && !row.name_verified
        ? `Saved. The account is registered to "${resolvedName}", which is different from the name you entered. Please check it.`
        : "Saved. Your earnings will be paid here.",
    });
  } catch (error: any) {
    return failJson({ error, req, route: "/api/payouts/method", status: 400, userMessage: "Couldn't save your payout details. Please try again." });
  }
}
