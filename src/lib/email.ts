import "server-only";
import { Resend } from "resend";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  ANDROID_APK_URL,
  ANDROID_PLAY_STORE_URL,
  HOW_TO_VIDEOS,
  IOS_APP_STORE_URL,
  YOUTUBE_VIDEOS_URL,
} from "@/lib/support";

export type EmailAttachment = {
  /** File name shown to the recipient, e.g. "invoice.pdf". */
  filename: string;
  /** Raw bytes, base64-encoded (no data: prefix). */
  content: string;
  contentType?: string;
};

type SendEmailInput = {
  to: string | string[];
  replyTo?: string | string[];
  subject: string;
  html: string;
  text?: string;
  idempotencyKey?: string;
  attachments?: EmailAttachment[];
};

const appName = process.env.APP_NAME ?? "Hayame";
const siteUrl =
  process.env.EMAIL_BASE_URL ??
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : "https://hayame.vercel.app");
const supportEmail =
  process.env.SUPPORT_INBOX_EMAIL?.trim() ||
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() ||
  "support@hayamegh.com";
const supportAddress =
  process.env.NEXT_PUBLIC_SUPPORT_ADDRESS?.trim() ||
  "Accra Digital Centre, Ring Road West";
// The logo must be a publicly reachable HTTPS URL for email clients. Dev
// site URLs are LAN addresses, so fall back to the production asset.
// The white wordmark sits on the blue header band.
const publicSiteUrl = siteUrl.startsWith("https://")
  ? siteUrl.replace(/\/+$/, "")
  : "https://www.hayamegh.com";
const logoUrl =
  process.env.EMAIL_LOGO_URL?.trim() || `${publicSiteUrl}/logo-white.png`;

/**
 * Addresses that receive internal "something happened on the platform"
 * notices (host applications, vehicle submissions, paid bookings, disputes,
 * fee changes). Configure ADMIN_NOTIFICATIONS_EMAIL, comma separated for
 * several inboxes. Falls back to the support inbox.
 */
export function getAdminNotificationRecipients(): string[] {
  const configured = (process.env.ADMIN_NOTIFICATIONS_EMAIL ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (configured.length > 0) return Array.from(new Set(configured));
  return supportEmail ? [supportEmail] : [];
}

type AppLink = { label: string; url: string };

/** App download links for the footer: App Store, then Google Play or the APK hosted on the site. */
function getAppLinks(): AppLink[] {
  const links: AppLink[] = [];
  if (IOS_APP_STORE_URL) {
    links.push({ label: "iPhone (App Store)", url: IOS_APP_STORE_URL });
  }
  if (ANDROID_PLAY_STORE_URL) {
    links.push({ label: "Android (Google Play)", url: ANDROID_PLAY_STORE_URL });
  } else if (ANDROID_APK_URL) {
    const url = ANDROID_APK_URL.startsWith("/")
      ? `${publicSiteUrl}${ANDROID_APK_URL}`
      : ANDROID_APK_URL;
    links.push({ label: "Android (download APK)", url });
  }
  if (links.length === 0) {
    links.push({ label: "Download the app", url: `${publicSiteUrl}/download` });
  }
  return links;
}

function escapeHtml(input: string) {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Brand tokens mirrored from tailwind.config.ts / globals.css so emails match
// the website (email clients need inline styles; CSS vars are unavailable).
const BRAND = "#0e86d4";
const INK = "#0b1220";
const MUTED = "#6b7280";
const FAINT = "#9ca3af";
const BORDER = "#e6e9ef";
const FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function ctaButton(href: string, label: string) {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin: 28px 0 4px;">
      <tr>
        <td style="border-radius: 10px; background-color: ${BRAND};">
          <a href="${href}" style="display:inline-block; padding: 12px 28px; font-family: ${FONT_STACK}; font-size: 14px; font-weight: 600; color: #ffffff; text-decoration: none; border-radius: 10px;">${label}</a>
        </td>
      </tr>
    </table>`;
}

function metaRow(label: string, value: string) {
  return `
    <tr>
      <td style="padding: 7px 16px 7px 0; font-size: 13px; color: ${MUTED}; white-space: nowrap; vertical-align: top;">${label}</td>
      <td style="padding: 7px 0; font-size: 13px; color: ${INK}; font-weight: 500; text-align: right; word-break: break-all;">${value}</td>
    </tr>`;
}

function amountRow(label: string, value: string, opts?: { muted?: boolean }) {
  return `
    <tr>
      <td style="padding: 8px 0; font-size: 14px; color: ${opts?.muted ? FAINT : MUTED};">${label}</td>
      <td style="padding: 8px 0; font-size: 14px; color: ${INK}; text-align: right; font-variant-numeric: tabular-nums;">${value}</td>
    </tr>`;
}

function statusPill(status: string) {
  const normalized = status.toLowerCase();
  const styles: Record<string, { bg: string; fg: string; label: string }> = {
    confirmed: { bg: "#dcfce7", fg: "#15803d", label: "Confirmed" },
    awaiting_host: {
      bg: "#fef3c7",
      fg: "#b45309",
      label: "Awaiting host approval",
    },
    cancelled: { bg: "#fee2e2", fg: "#b91c1c", label: "Cancelled" },
    rejected: { bg: "#fee2e2", fg: "#b91c1c", label: "Rejected" },
    refunded: { bg: "#e0f2fe", fg: "#0a6aa9", label: "Refunded" },
    completed: { bg: "#e0f2fe", fg: "#0a6aa9", label: "Completed" },
  };
  const s = styles[normalized] ?? {
    bg: "#f4f4f5",
    fg: MUTED,
    label: status,
  };
  return `<span style="display:inline-block; padding: 4px 12px; border-radius: 999px; background-color:${s.bg}; color:${s.fg}; font-size: 12px; font-weight: 600;">${escapeHtml(s.label)}</span>`;
}

function withOfficialFooter(html: string, text: string) {
  const appLinks = getAppLinks();
  const appLinksText = appLinks
    .map((link) => `${link.label} ${link.url}`)
    .join(" | ");
  const appLinksHtml = appLinks
    .map(
      (link) =>
        `<a href="${escapeHtml(link.url)}" style="color:${BRAND}; text-decoration:none; font-weight:600;">${escapeHtml(link.label)}</a>`,
    )
    .join(" &middot; ");
  const footerText = `\n\nThis is an official notification from ${appName}.\nThis email was sent from a no-reply address that is not monitored. Need help? Contact ${supportEmail}.\n${appName} · ${supportAddress}\nGet the ${appName} app: ${appLinksText}\nVisit ${siteUrl}\n`;
  const brandedHtml = `
  <div style="background-color:#f4f6f8; padding: 32px 16px; font-family: ${FONT_STACK};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; margin: 0 auto;">
      <tr>
        <td style="background-color:#ffffff; border:1px solid ${BORDER}; border-radius: 16px; overflow:hidden;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td bgcolor="${BRAND}" style="background-color:${BRAND}; padding: 22px 32px; border-radius: 16px 16px 0 0;">
                <a href="${siteUrl}" style="text-decoration:none; color:#ffffff;">
                  <img src="${logoUrl}" alt="${appName}" width="124" style="display:block; width:124px; max-width:50%; height:auto; border:0; color:#ffffff; font-family: ${FONT_STACK}; font-size: 22px; font-weight: 700;" />
                </a>
              </td>
            </tr>
            <tr>
              <td style="padding: 32px; font-family: ${FONT_STACK}; color: ${INK};">
                ${html}
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td align="center" style="padding: 24px 8px 0; font-family: ${FONT_STACK}; font-size: 12px; line-height: 1.7; color: ${FAINT};">
          This is an official notification from ${appName}.<br />
          Sent from a no-reply address that is not monitored &mdash; need help? <a href="mailto:${supportEmail}" style="color:${BRAND}; text-decoration:none;">${supportEmail}</a><br />
          ${appName} &middot; ${escapeHtml(supportAddress)}<br />
          Get the ${appName} app: ${appLinksHtml}<br />
          <a href="${siteUrl}" style="color:${BRAND}; text-decoration:none;">Visit ${appName}</a>
        </td>
      </tr>
    </table>
  </div>`;
  return {
    html: brandedHtml,
    text: `${text}${footerText}`,
  };
}

function getResend() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  return new Resend(apiKey);
}

function formatCurrency(value: number) {
  // Same formatter the website uses (src/lib/utils.ts), with pesewas shown —
  // official invoices and receipts should carry exact amounts.
  return new Intl.NumberFormat("en-GH", {
    style: "currency",
    currency: "GHS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value ?? 0));
}

function formatDateTime(value?: string | Date | null) {
  if (!value) return "N/A";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toUTCString();
}

export async function sendEmailSafe(input: SendEmailInput) {
  const resend = getResend();
  const from = process.env.RESEND_FROM;
  if (!resend || !from) {
    console.warn(
      "[email] Skipping send; missing RESEND_API_KEY or RESEND_FROM.",
      {
        to: input.to,
        subject: input.subject,
      },
    );
    return { skipped: true };
  }

  try {
    const payload: Record<string, unknown> = {
      from,
      to: input.to,
      // The sender is a no-reply mailbox; route replies to support by default.
      replyTo: input.replyTo ?? supportEmail,
      subject: input.subject,
      html: input.html,
      text: input.text,
    };
    if (input.attachments?.length) {
      payload.attachments = input.attachments.map((file) => ({
        filename: file.filename,
        content: file.content,
        contentType: file.contentType,
      }));
    }
    // The idempotency key must go in the request OPTIONS (HTTP header), not in
    // payload.headers — the latter only stamps a MIME header on the email and
    // performs no deduplication.
    return await resend.emails.send(
      payload as any,
      input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {},
    );
  } catch (error) {
    console.error("[email] send failed", error);
    return { error };
  }
}

/**
 * Up to 100 emails in one request (the mail provider's batch endpoint). Used
 * for announcements, where one email at a time would take minutes. The key
 * makes a retried batch send nothing twice. Attachments are not supported.
 */
export async function sendEmailBatchSafe(
  items: { to: string; subject: string; html: string; text?: string }[],
  idempotencyKey?: string,
): Promise<{ ok: true; ids: string[] } | { ok: false; error: unknown }> {
  const resend = getResend();
  const from = process.env.RESEND_FROM;
  if (!resend || !from) return { ok: false, error: "missing RESEND_API_KEY or RESEND_FROM" };
  if (items.length === 0) return { ok: true, ids: [] };
  if (items.length > 100) return { ok: false, error: "a batch holds at most 100 emails" };
  try {
    const result: any = await resend.batch.send(
      items.map((item) => ({ from, replyTo: supportEmail, ...item })) as any,
      idempotencyKey ? { idempotencyKey } : {},
    );
    if (result?.error) return { ok: false, error: result.error };
    return { ok: true, ids: (result?.data?.data ?? result?.data ?? []).map((row: any) => row?.id).filter(Boolean) };
  } catch (error) {
    console.error("[email] batch send failed", error);
    return { ok: false, error };
  }
}

export function buildMessageEmail(params: {
  senderName: string;
  messageBody: string;
  conversationUrl: string;
  carTitle?: string | null;
}) {
  const senderName = escapeHtml(params.senderName || "Someone");
  const messageBody = escapeHtml(params.messageBody || "");
  const carTitle = params.carTitle ? escapeHtml(params.carTitle) : null;
  const titleLine = carTitle ? `Listing: ${carTitle}` : "New message";

  const subject = `${appName}: New message from ${senderName}`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <h2>${titleLine}</h2>
      <p><strong>${senderName}</strong> sent you a message:</p>
      <blockquote style="border-left: 3px solid #e5e7eb; margin: 16px 0; padding-left: 12px;">
        ${messageBody}
      </blockquote>
      <p>
        <a href="${params.conversationUrl}" style="color:${BRAND};">Open conversation</a>
      </p>
      <p style="color:#6b7280; font-size: 12px;">${appName}</p>
    </div>
  `;
  const text = `${titleLine}\n\n${senderName} sent you a message:\n\n${params.messageBody}\n\nOpen conversation: ${params.conversationUrl}\n\n${appName}`;

  return { subject, ...withOfficialFooter(html, text) };
}

export function buildHostDecisionEmail(params: {
  approved: boolean;
  hostName?: string | null;
  carTitle?: string | null;
  startDate: string;
  endDate: string;
  reason?: string | null;
}) {
  const hostName = escapeHtml(params.hostName || "Host");
  const carTitle = params.carTitle
    ? escapeHtml(params.carTitle)
    : "your booking";
  const subject = params.approved
    ? `${appName}: Booking confirmed by ${hostName}`
    : `${appName}: Booking rejected by ${hostName}`;

  const decisionLine = params.approved ? "approved" : "rejected";
  const reasonLine = params.approved
    ? ""
    : `<p><strong>Reason:</strong> ${escapeHtml(params.reason || "No reason provided.")}</p>`;

  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <h2>Booking ${decisionLine}</h2>
      <p>Your booking for <strong>${carTitle}</strong> was ${decisionLine} by ${hostName}.</p>
      <p><strong>Dates:</strong> ${escapeHtml(params.startDate)} to ${escapeHtml(params.endDate)}</p>
      ${reasonLine}
      <p><a href="${siteUrl}/messages" style="color:${BRAND};">Open messages</a></p>
      <p style="color:#6b7280; font-size: 12px;">${appName}</p>
    </div>
  `;
  const text = `Booking ${decisionLine}\nYour booking for ${params.carTitle ?? "your booking"} was ${decisionLine} by ${
    params.hostName ?? "Host"
  }.\nDates: ${params.startDate} to ${params.endDate}${
    params.approved ? "" : `\nReason: ${params.reason ?? "No reason provided."}`
  }\nOpen messages: ${siteUrl}/messages\n\n${appName}`;

  return { subject, ...withOfficialFooter(html, text) };
}

export function buildBookingPaidEmail(params: {
  instantBook: boolean;
  carTitle?: string | null;
  startDate: string;
  endDate: string;
  tripUseLocation?: string | null;
  totalPrice: number;
  bookingId?: string | null;
  paymentReference?: string | null;
  bookedAt?: string | null;
  conversationUrl?: string | null;
}) {
  const carTitle = params.carTitle
    ? escapeHtml(params.carTitle)
    : "your booking";
  const subject = params.instantBook
    ? `${appName}: Booking confirmed`
    : `${appName}: Booking request sent`;
  const statusLine = params.instantBook
    ? "confirmed"
    : "sent to the host for approval";

  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <h2>Payment received</h2>
      <p>Your booking for <strong>${carTitle}</strong> is ${statusLine}.</p>
      <p><strong>Booked at:</strong> ${escapeHtml(formatDateTime(params.bookedAt))}</p>
      <p><strong>Booking ID:</strong> ${escapeHtml(params.bookingId ?? "N/A")}</p>
      <p><strong>Payment reference:</strong> ${escapeHtml(params.paymentReference ?? "N/A")}</p>
      <p><strong>Dates:</strong> ${escapeHtml(params.startDate)} to ${escapeHtml(params.endDate)}</p>
      ${params.tripUseLocation ? `<p><strong>Trip use location:</strong> ${escapeHtml(params.tripUseLocation)}</p>` : ""}
      <p><strong>Total:</strong> ${formatCurrency(params.totalPrice)}</p>
      <p><a href="${params.conversationUrl ?? `${siteUrl}/messages`}" style="color:${BRAND};">Open messages</a></p>
      <p style="color:#6b7280; font-size: 12px;">${appName}</p>
    </div>
  `;
  const text = `Payment received\nYour booking for ${
    params.carTitle ?? "your booking"
  } is ${statusLine}.\nBooked at: ${formatDateTime(params.bookedAt)}\nBooking ID: ${
    params.bookingId ?? "N/A"
  }\nPayment reference: ${params.paymentReference ?? "N/A"}\nDates: ${params.startDate} to ${
    params.endDate
  }${params.tripUseLocation ? `\nTrip use location: ${params.tripUseLocation}` : ""}\nTotal: ${formatCurrency(
    params.totalPrice,
  )}\nOpen messages: ${
    params.conversationUrl ?? `${siteUrl}/messages`
  }\n\n${appName}`;

  return { subject, ...withOfficialFooter(html, text) };
}

export function buildHostBookingNoticeEmail(params: {
  instantBook: boolean;
  renterName?: string | null;
  renterPhone?: string | null;
  carTitle?: string | null;
  startDate: string;
  endDate: string;
  tripUseLocation?: string | null;
  totalPrice: number;
  bookingId?: string | null;
  paymentReference?: string | null;
  bookedAt?: string | null;
  conversationUrl?: string | null;
}) {
  const renterName = escapeHtml(params.renterName || "Guest");
  const carTitle = params.carTitle
    ? escapeHtml(params.carTitle)
    : "your listing";
  const subject = params.instantBook
    ? `${appName}: New booking confirmed`
    : `${appName}: New booking request`;
  const statusLine = params.instantBook
    ? "A new booking was confirmed instantly."
    : "A new booking request needs your approval.";

  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <h2>${statusLine}</h2>
      <p><strong>${renterName}</strong> booked <strong>${carTitle}</strong>.</p>
      <p><strong>Booked at:</strong> ${escapeHtml(formatDateTime(params.bookedAt))}</p>
      <p><strong>Booking ID:</strong> ${escapeHtml(params.bookingId ?? "N/A")}</p>
      <p><strong>Payment reference:</strong> ${escapeHtml(params.paymentReference ?? "N/A")}</p>
      <p><strong>Renter phone:</strong> ${escapeHtml(params.renterPhone ?? "Not provided")}</p>
      <p><strong>Dates:</strong> ${escapeHtml(params.startDate)} to ${escapeHtml(params.endDate)}</p>
      ${params.tripUseLocation ? `<p><strong>Trip use location:</strong> ${escapeHtml(params.tripUseLocation)}</p>` : ""}
      <p><strong>Total paid:</strong> ${formatCurrency(params.totalPrice)}</p>
      <p><a href="${params.conversationUrl ?? `${siteUrl}/messages`}" style="color:${BRAND};">Open messages</a></p>
      <p><a href="${siteUrl}/host/bookings" style="color:${BRAND};">Manage bookings</a></p>
      <p style="color:#6b7280; font-size: 12px;">${appName}</p>
    </div>
  `;
  const text = `${statusLine}\n${renterName} booked ${params.carTitle ?? "your listing"}.\nDates: ${
    params.startDate
  } to ${params.endDate}\nBooked at: ${formatDateTime(params.bookedAt)}\nBooking ID: ${
    params.bookingId ?? "N/A"
  }\nPayment reference: ${params.paymentReference ?? "N/A"}\nRenter phone: ${
    params.renterPhone ?? "Not provided"
  }${params.tripUseLocation ? `\nTrip use location: ${params.tripUseLocation}` : ""}\nTotal paid: ${formatCurrency(
    params.totalPrice,
  )}\nOpen messages: ${
    params.conversationUrl ?? `${siteUrl}/messages`
  }\nManage bookings: ${siteUrl}/host/bookings\n\n${appName}`;

  return { subject, ...withOfficialFooter(html, text) };
}

export function buildBookingInvoiceEmail(params: {
  recipientRole: "renter" | "host";
  recipientName?: string | null;
  counterpartName?: string | null;
  carTitle?: string | null;
  bookingId: string;
  paymentReference?: string | null;
  bookedAt?: string | null;
  startDate: string;
  endDate: string;
  nights: number;
  dailyRate: number;
  subtotal: number;
  platformFee: number;
  insuranceFee: number;
  deliveryFee: number;
  outsideAccraSurcharge: number;
  depositAmount: number;
  totalPrice: number;
  status: string;
  conversationUrl?: string | null;
  tripUseLocation?: string | null;
}) {
  const recipient = escapeHtml(
    params.recipientName ||
      (params.recipientRole === "host" ? "Host" : "Guest"),
  );
  const counterpart = escapeHtml(
    params.counterpartName ||
      (params.recipientRole === "host" ? "Guest" : "Host"),
  );
  const carTitle = escapeHtml(params.carTitle || "Listing");
  const invoiceRef = `INV-${params.bookingId.slice(0, 8).toUpperCase()}`;
  const subject = `${appName}: Booking invoice ${invoiceRef}`;
  const roleNote =
    params.recipientRole === "host"
      ? `Your listing was booked by ${counterpart}.`
      : `Your trip booking with ${counterpart} is recorded.`;

  const nightsLabel = `${params.nights} night${params.nights === 1 ? "" : "s"}`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td>
            <p style="margin: 0 0 6px; font-size: 11px; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; color: ${BRAND};">Booking invoice</p>
            <h1 style="margin: 0; font-size: 26px; font-weight: 700; letter-spacing: -0.5px;">${invoiceRef}</h1>
            <p style="margin: 4px 0 0; font-size: 13px; color: ${MUTED};">${escapeHtml(formatDateTime(params.bookedAt))}</p>
          </td>
          <td align="right" style="vertical-align: top;">${statusPill(params.status)}</td>
        </tr>
      </table>

      <p style="margin: 24px 0 4px; font-size: 15px;">Hello ${recipient},</p>
      <p style="margin: 0 0 20px; font-size: 14px; color: ${MUTED};">${roleNote}</p>

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#fafafa; border:1px solid ${BORDER}; border-radius: 12px; margin: 0 0 24px;">
        <tr><td style="padding: 16px 20px 14px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            ${metaRow("Listing", carTitle)}
            ${metaRow("Trip dates", `${escapeHtml(params.startDate)} &rarr; ${escapeHtml(params.endDate)} <span style="color:${MUTED};">(${nightsLabel})</span>`)}
            ${params.tripUseLocation ? metaRow("Trip location", escapeHtml(params.tripUseLocation)) : ""}
            ${metaRow("Booking ID", escapeHtml(params.bookingId))}
            ${metaRow("Payment reference", escapeHtml(params.paymentReference ?? "N/A"))}
          </table>
        </td></tr>
      </table>

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${amountRow(`Daily rate &times; ${nightsLabel}`, formatCurrency(params.subtotal))}
        ${amountRow("Platform fee", formatCurrency(params.platformFee))}
        ${amountRow("Insurance fee", formatCurrency(params.insuranceFee))}
        ${params.deliveryFee > 0 ? amountRow("Delivery fee", formatCurrency(params.deliveryFee)) : ""}
        ${params.outsideAccraSurcharge > 0 ? amountRow("Outside-region surcharge", formatCurrency(params.outsideAccraSurcharge)) : ""}
        ${amountRow("Security deposit (refundable)", formatCurrency(params.depositAmount))}
        <tr>
          <td style="padding: 14px 0 0; border-top: 2px solid ${INK}; font-size: 16px; font-weight: 700;">Total paid</td>
          <td style="padding: 14px 0 0; border-top: 2px solid ${INK}; font-size: 20px; font-weight: 700; color: ${BRAND}; text-align: right; font-variant-numeric: tabular-nums;">${formatCurrency(params.totalPrice)}</td>
        </tr>
      </table>

      ${ctaButton(params.conversationUrl ?? `${siteUrl}/messages`, "Open messages")}
    </div>
  `;

  const text = `Booking invoice
Invoice: ${invoiceRef}
Booking ID: ${params.bookingId}
Payment reference: ${params.paymentReference ?? "N/A"}
Booked at: ${formatDateTime(params.bookedAt)}
Listing: ${params.carTitle ?? "Listing"}
Trip dates: ${params.startDate} to ${params.endDate} (${params.nights} night(s))
${params.tripUseLocation ? `Trip use location: ${params.tripUseLocation}\n` : ""}Status: ${params.status}

Daily rate: ${formatCurrency(params.dailyRate)}
Subtotal: ${formatCurrency(params.subtotal)}
Platform fee: ${formatCurrency(params.platformFee)}
Insurance fee: ${formatCurrency(params.insuranceFee)}
Delivery fee: ${formatCurrency(params.deliveryFee)}
Outside Accra surcharge: ${formatCurrency(params.outsideAccraSurcharge)}
Deposit: ${formatCurrency(params.depositAmount)}
Total paid: ${formatCurrency(params.totalPrice)}

Open messages: ${params.conversationUrl ?? `${siteUrl}/messages`}

${appName}`;

  return { subject, ...withOfficialFooter(html, text) };
}

export function buildRefundReceiptEmail(params: {
  recipientRole: "renter" | "host";
  recipientName?: string | null;
  carTitle?: string | null;
  bookingId?: string | null;
  paymentReference?: string | null;
  refundReference?: string | null;
  refundAmount: number;
  totalPaid?: number | null;
  reason?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  refundedAt?: string | Date | null;
}) {
  const isHost = params.recipientRole === "host";
  const recipient = escapeHtml(
    params.recipientName || (isHost ? "Host" : "Guest"),
  );
  const carTitle = params.carTitle ? escapeHtml(params.carTitle) : null;
  const receiptSource = params.bookingId ?? params.paymentReference ?? "manual";
  const receiptRef = `RFD-${receiptSource.slice(0, 8).toUpperCase()}`;
  const subject = isHost
    ? `${appName}: Refund issued to guest ${receiptRef}`
    : `${appName}: Refund receipt ${receiptRef}`;
  const intro = isHost
    ? `A refund was issued to the guest for a booking on your listing <strong>${carTitle ?? "your listing"}</strong>. No action is needed from you — this is your official record of the refund.`
    : `Your refund has been initiated. This is your official refund receipt from ${appName}.`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td>
            <p style="margin: 0 0 6px; font-size: 11px; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; color: ${BRAND};">${isHost ? "Refund record" : "Refund receipt"}</p>
            <h1 style="margin: 0; font-size: 26px; font-weight: 700; letter-spacing: -0.5px;">${receiptRef}</h1>
            <p style="margin: 4px 0 0; font-size: 13px; color: ${MUTED};">${escapeHtml(formatDateTime(params.refundedAt ?? new Date()))}</p>
          </td>
          <td align="right" style="vertical-align: top;">${statusPill("refunded")}</td>
        </tr>
      </table>

      <p style="margin: 24px 0 4px; font-size: 15px;">Hello ${recipient},</p>
      <p style="margin: 0 0 20px; font-size: 14px; color: ${MUTED};">${intro}</p>

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#e0f2fe; border-radius: 12px; margin: 0 0 24px;">
        <tr><td align="center" style="padding: 22px 20px;">
          <p style="margin: 0 0 2px; font-size: 12px; font-weight: 600; letter-spacing: 1px; text-transform: uppercase; color: #0a6aa9;">Refund amount</p>
          <p style="margin: 0; font-size: 32px; font-weight: 700; color: ${INK}; font-variant-numeric: tabular-nums;">${formatCurrency(params.refundAmount)}</p>
          ${
            typeof params.totalPaid === "number" &&
            params.totalPaid > 0 &&
            params.totalPaid !== params.refundAmount
              ? `<p style="margin: 4px 0 0; font-size: 13px; color: #0a6aa9;">of ${formatCurrency(params.totalPaid)} originally paid</p>`
              : ""
          }
        </td></tr>
      </table>

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#fafafa; border:1px solid ${BORDER}; border-radius: 12px; margin: 0 0 20px;">
        <tr><td style="padding: 16px 20px 14px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            ${carTitle ? metaRow("Listing", carTitle) : ""}
            ${params.startDate && params.endDate ? metaRow("Trip dates", `${escapeHtml(params.startDate)} &rarr; ${escapeHtml(params.endDate)}`) : ""}
            ${params.reason ? metaRow("Reason", escapeHtml(params.reason)) : ""}
            ${params.bookingId ? metaRow("Booking ID", escapeHtml(params.bookingId)) : ""}
            ${metaRow("Payment reference", escapeHtml(params.paymentReference ?? "N/A"))}
            ${metaRow("Refund reference", escapeHtml(params.refundReference ?? params.paymentReference ?? "N/A"))}
          </table>
        </td></tr>
      </table>

      ${
        isHost
          ? ""
          : `<p style="margin: 0; font-size: 13px; color: ${MUTED};">Refunds are returned by Paystack to the original payment method (card or mobile money). Depending on your bank or provider this can take up to 5&ndash;10 business days.</p>`
      }
    </div>
  `;

  const text = `Refund ${isHost ? "issued" : "receipt"}
Hello ${params.recipientName || (isHost ? "Host" : "Guest")},
${
  isHost
    ? `A refund was issued to the guest for a booking on your listing ${params.carTitle ?? "Listing"}. No action is needed from you — this is your official record of the refund.`
    : `Your refund has been initiated. This is your official refund receipt from ${appName}.`
}
Receipt: ${receiptRef}
${params.bookingId ? `Booking ID: ${params.bookingId}\n` : ""}Payment reference: ${params.paymentReference ?? "N/A"}
Refund reference: ${params.refundReference ?? params.paymentReference ?? "N/A"}
${params.carTitle ? `Listing: ${params.carTitle}\n` : ""}${params.startDate && params.endDate ? `Trip dates: ${params.startDate} to ${params.endDate}\n` : ""}${params.reason ? `Reason: ${params.reason}\n` : ""}Refunded at: ${formatDateTime(params.refundedAt ?? new Date())}

${typeof params.totalPaid === "number" && params.totalPaid > 0 ? `Original amount paid: ${formatCurrency(params.totalPaid)}\n` : ""}Refund amount: ${formatCurrency(params.refundAmount)}
${isHost ? "" : "Refunds are returned by Paystack to the original payment method (card or mobile money). Depending on your bank or provider this can take up to 5-10 business days.\n"}
${appName}`;

  return { subject, ...withOfficialFooter(html, text) };
}

export function buildConversationStartedEmail(params: {
  starterName: string;
  conversationUrl: string;
  carTitle?: string | null;
}) {
  const starterName = escapeHtml(params.starterName || "Someone");
  const carTitle = params.carTitle ? escapeHtml(params.carTitle) : null;
  const subject = `${appName}: New chat started`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <h2>New conversation</h2>
      <p><strong>${starterName}</strong> started a conversation with you.</p>
      ${carTitle ? `<p><strong>Listing:</strong> ${carTitle}</p>` : ""}
      <p><a href="${params.conversationUrl}" style="color:${BRAND};">Open conversation</a></p>
      <p style="color:#6b7280; font-size: 12px;">${appName}</p>
    </div>
  `;
  const text = `${starterName} started a conversation with you.${
    carTitle ? `\nListing: ${params.carTitle}` : ""
  }\nOpen conversation: ${params.conversationUrl}\n\n${appName}`;
  return { subject, ...withOfficialFooter(html, text) };
}

export function buildHostApplicationDecisionEmail(params: {
  approved: boolean;
  hostName?: string | null;
  reason?: string | null;
}) {
  const hostName = escapeHtml(params.hostName?.trim() || "there");
  const reason = params.reason?.trim() || "No reason provided.";

  if (params.approved) {
    const hostVideos = howToVideoLinks("host");
    const subject = `${appName}: You're approved to host!`;
    const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${BRAND};">Host application</p>
      <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600;">Welcome aboard, you're now a verified host</h2>
      <p style="margin: 0 0 12px;">Hi ${hostName},</p>
      <p style="margin: 0 0 12px;">Congratulations! Your identity has been verified and your host application on ${appName} is approved.</p>
      <p style="margin: 0 0 16px;">You can now list your vehicles, set your prices and start receiving booking requests. Every listing goes through a quick review before it appears on the marketplace.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top: 1px solid ${BORDER};">
        ${metaRow("Status", statusPill("confirmed").replace("Confirmed", "Approved"))}
        ${metaRow("Host level", "Verified host")}
      </table>
      ${ctaButton(`${siteUrl}/host/cars/new`, "List your first car")}
      <p style="margin: 24px 0 4px; font-weight: 600;">New to hosting? Watch how it works</p>
      <p style="margin: 0 0 4px;">Two short videos take you from adding your car to getting paid.</p>
      ${hostVideos.html}
      <p style="margin: 12px 0 0; font-size: 13px;">
        <a href="${siteUrl}/host" style="color:${BRAND}; text-decoration:none; font-weight:600;">Host dashboard</a>
        <span style="color:${MUTED};">&middot;</span>
        <a href="${siteUrl}/protection" style="color:${BRAND}; text-decoration:none; font-weight:600;">Host protection</a>
      </p>
    </div>
  `;
    const text = `Welcome aboard, you're now a verified host

Hi ${params.hostName?.trim() || "there"},

Congratulations! Your identity has been verified and your host application on ${appName} is approved.

You can now list your vehicles, set your prices and start receiving booking requests. Every listing goes through a quick review before it appears on the marketplace.

Status: Approved
Host level: Verified host

List your first car: ${siteUrl}/host/cars/new

New to hosting? Watch how it works:
${hostVideos.text}

Host dashboard: ${siteUrl}/host
Host protection: ${siteUrl}/protection`;
    return { subject, ...withOfficialFooter(html, text) };
  }

  const subject = `${appName}: Update on your host application`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #b91c1c;">Host application</p>
      <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600;">We could not approve your application yet</h2>
      <p style="margin: 0 0 12px;">Hi ${hostName},</p>
      <p style="margin: 0 0 12px;">Thank you for your interest in hosting on ${appName}. After reviewing your application, we are unable to approve it at this time.</p>
      <p style="margin: 0 0 16px;">You are welcome to review the reason below, update your details and apply again.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top: 1px solid ${BORDER};">
        ${metaRow("Status", statusPill("rejected").replace("Rejected", "Not approved"))}
        ${metaRow("Reason", escapeHtml(reason))}
      </table>
      ${ctaButton(`${siteUrl}/become-host`, "Update and reapply")}
      <p style="margin: 12px 0 0; font-size: 13px; color: ${MUTED};">If you believe this was a mistake, reply to this email and our team will take another look.</p>
    </div>
  `;
  const text = `We could not approve your application yet

Hi ${params.hostName?.trim() || "there"},

Thank you for your interest in hosting on ${appName}. After reviewing your application, we are unable to approve it at this time.

You are welcome to review the reason below, update your details and apply again.

Status: Not approved
Reason: ${reason}

Update and reapply: ${siteUrl}/become-host

If you believe this was a mistake, reply to this email and our team will take another look.`;

  return { subject, ...withOfficialFooter(html, text) };
}

export function buildHostApplicationSubmittedEmail(params: {
  hostName?: string | null;
}) {
  const hostName = escapeHtml(params.hostName?.trim() || "there");
  const subject = `${appName}: We received your host application`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${BRAND};">Host application</p>
      <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600;">Your application is under review</h2>
      <p style="margin: 0 0 12px;">Hi ${hostName},</p>
      <p style="margin: 0 0 12px;">Thank you for applying to host on ${appName}. Our team is now verifying the details and identity documents you submitted.</p>
      <p style="margin: 0 0 16px;">Most applications are reviewed within 1 to 2 business days. We will email you the moment a decision is made.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top: 1px solid ${BORDER};">
        ${metaRow("Status", statusPill("awaiting_host").replace("Awaiting host approval", "Pending review"))}
      </table>
      ${ctaButton(`${siteUrl}/become-host`, "View my application")}
      <p style="margin: 12px 0 0; font-size: 13px; color: ${MUTED};">While you wait, prepare clear photos of your vehicle and its documents so you can list it right after approval.</p>
    </div>
  `;
  const text = `Your application is under review

Hi ${params.hostName?.trim() || "there"},

Thank you for applying to host on ${appName}. Our team is now verifying the details and identity documents you submitted.

Most applications are reviewed within 1 to 2 business days. We will email you the moment a decision is made.

Status: Pending review

View my application: ${siteUrl}/become-host

While you wait, prepare clear photos of your vehicle and its documents so you can list it right after approval.`;

  return { subject, ...withOfficialFooter(html, text) };
}

export function buildSupportRequestEmail(params: {
  name: string;
  email: string;
  phone?: string | null;
  message: string;
  submittedAt: string;
}) {
  const subject = `${appName}: Support request from ${params.name}`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <h2>New support request</h2>
      <p><strong>Name:</strong> ${escapeHtml(params.name)}</p>
      <p><strong>Email:</strong> ${escapeHtml(params.email)}</p>
      <p><strong>Phone:</strong> ${escapeHtml(params.phone || "Not provided")}</p>
      <p><strong>Submitted at:</strong> ${escapeHtml(formatDateTime(params.submittedAt))}</p>
      <p><strong>Message:</strong></p>
      <blockquote style="border-left: 3px solid #e5e7eb; margin: 16px 0; padding-left: 12px; white-space: pre-wrap;">
        ${escapeHtml(params.message)}
      </blockquote>
    </div>
  `;
  const text = `New support request\nName: ${params.name}\nEmail: ${params.email}\nPhone: ${
    params.phone || "Not provided"
  }\nSubmitted at: ${formatDateTime(params.submittedAt)}\n\n${params.message}`;
  return { subject, ...withOfficialFooter(html, text) };
}

export function buildSupportAcknowledgementEmail(params: {
  name: string;
  supportEmail: string;
}) {
  const subject = `${appName}: We received your message`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <h2>We received your message</h2>
      <p>Hi ${escapeHtml(params.name)},</p>
      <p>Thanks for contacting ${appName}. Our support team has your message and will reply within one business day.</p>
      <p>If your issue is urgent, you can also reach us at <a href="mailto:${escapeHtml(params.supportEmail)}">${escapeHtml(params.supportEmail)}</a>.</p>
    </div>
  `;
  const text = `Hi ${params.name},\n\nThanks for contacting ${appName}. Our support team has your message and will reply within one business day.\n\nIf your issue is urgent, you can also reach us at ${params.supportEmail}.`;
  return { subject, ...withOfficialFooter(html, text) };
}

export function buildListingDecisionEmail(params: {
  approved: boolean;
  hostName?: string | null;
  carTitle?: string | null;
  carId?: string | null;
  reason?: string | null;
}) {
  const hostName = escapeHtml(params.hostName?.trim() || "there");
  const rawTitle = params.carTitle?.trim() || "your vehicle";
  const carTitle = escapeHtml(rawTitle);
  const carId = params.carId?.trim() || "";
  const viewUrl = carId ? `${siteUrl}/cars/${carId}` : `${siteUrl}/host/cars`;
  const editUrl = carId
    ? `${siteUrl}/host/cars/${carId}/edit`
    : `${siteUrl}/host/cars`;

  if (params.approved) {
    const subject = `${appName}: ${rawTitle} is now live`;
    const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #15803d;">Vehicle approved</p>
      <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600;">${carTitle} is live on ${appName}</h2>
      <p style="margin: 0 0 12px;">Hi ${hostName},</p>
      <p style="margin: 0 0 12px;">Your vehicle passed our review and is now visible to guests searching on ${appName}.</p>
      <p style="margin: 0 0 16px;">Keep your calendar up to date and respond quickly to requests to earn more bookings and better reviews.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top: 1px solid ${BORDER};">
        ${metaRow("Vehicle", carTitle)}
        ${metaRow("Status", statusPill("confirmed").replace("Confirmed", "Approved and published"))}
      </table>
      ${ctaButton(viewUrl, "View your listing")}
      <p style="margin: 12px 0 0; font-size: 13px;">
        <a href="${siteUrl}/host/cars" style="color:${BRAND}; text-decoration:none; font-weight:600;">Manage my cars</a>
        <span style="color:${MUTED};">&middot;</span>
        <a href="${siteUrl}/host" style="color:${BRAND}; text-decoration:none; font-weight:600;">Host dashboard</a>
      </p>
    </div>
  `;
    const text = `${rawTitle} is live on ${appName}

Hi ${params.hostName?.trim() || "there"},

Your vehicle passed our review and is now visible to guests searching on ${appName}.

Keep your calendar up to date and respond quickly to requests to earn more bookings and better reviews.

Vehicle: ${rawTitle}
Status: Approved and published

View your listing: ${viewUrl}
Manage my cars: ${siteUrl}/host/cars
Host dashboard: ${siteUrl}/host`;
    return { subject, ...withOfficialFooter(html, text) };
  }

  const reason = params.reason?.trim() || "No reason provided.";
  const subject = `${appName}: Changes needed for ${rawTitle}`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #b91c1c;">Vehicle review</p>
      <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600;">${carTitle} needs a few changes</h2>
      <p style="margin: 0 0 12px;">Hi ${hostName},</p>
      <p style="margin: 0 0 16px;">We reviewed your vehicle listing and could not approve it as submitted. Please read the note below, update the listing and resubmit it for review.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top: 1px solid ${BORDER};">
        ${metaRow("Vehicle", carTitle)}
        ${metaRow("Status", statusPill("rejected").replace("Rejected", "Not approved"))}
        ${metaRow("Reason", escapeHtml(reason))}
      </table>
      ${ctaButton(editUrl, "Update listing")}
      <p style="margin: 12px 0 0; font-size: 13px; color: ${MUTED};">Listings with clear photos, accurate details and valid documents are approved fastest.</p>
    </div>
  `;
  const text = `${rawTitle} needs a few changes

Hi ${params.hostName?.trim() || "there"},

We reviewed your vehicle listing and could not approve it as submitted. Please read the note below, update the listing and resubmit it for review.

Vehicle: ${rawTitle}
Status: Not approved
Reason: ${reason}

Update listing: ${editUrl}

Listings with clear photos, accurate details and valid documents are approved fastest.`;

  return { subject, ...withOfficialFooter(html, text) };
}

// Sends the official refund receipt to the renter and (when provided) the
// refund record to the host. Used by every path that issues a Paystack refund
// — renter cancellation, host rejection, and the automatic safety refunds —
// so all platforms (web, iOS, Android) get identical official emails.
export async function sendRefundReceiptEmails(params: {
  renterEmail?: string | null;
  hostEmail?: string | null;
  renterName?: string | null;
  hostName?: string | null;
  carTitle?: string | null;
  bookingId?: string | null;
  paymentReference?: string | null;
  refundReference?: string | null;
  refundAmount: number;
  totalPaid?: number | null;
  reason?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  refundedAt?: string | Date | null;
}) {
  const idSource = params.bookingId ?? params.paymentReference ?? "unknown";
  if (params.renterEmail) {
    const receipt = buildRefundReceiptEmail({
      recipientRole: "renter",
      recipientName: params.renterName,
      carTitle: params.carTitle,
      bookingId: params.bookingId,
      paymentReference: params.paymentReference,
      refundReference: params.refundReference,
      refundAmount: params.refundAmount,
      totalPaid: params.totalPaid,
      reason: params.reason,
      startDate: params.startDate,
      endDate: params.endDate,
      refundedAt: params.refundedAt,
    });
    await sendEmailSafe({
      to: params.renterEmail,
      ...receipt,
      idempotencyKey: `refund:${idSource}:receipt:renter`,
    });
  }
  if (params.hostEmail) {
    const record = buildRefundReceiptEmail({
      recipientRole: "host",
      recipientName: params.hostName,
      carTitle: params.carTitle,
      bookingId: params.bookingId,
      paymentReference: params.paymentReference,
      refundReference: params.refundReference,
      refundAmount: params.refundAmount,
      totalPaid: params.totalPaid,
      reason: params.reason,
      startDate: params.startDate,
      endDate: params.endDate,
      refundedAt: params.refundedAt,
    });
    await sendEmailSafe({
      to: params.hostEmail,
      ...record,
      idempotencyKey: `refund:${idSource}:receipt:host`,
    });
  }
}

export function buildBookingCancelledEmail(params: {
  recipientRole: "host" | "renter";
  carTitle?: string | null;
  startDate: string;
  endDate: string;
  totalPrice: number;
  refundAmount: number;
  policyLabel?: string | null;
  bookingId?: string | null;
}) {
  const carTitle = params.carTitle
    ? escapeHtml(params.carTitle)
    : "the booking";
  const isHost = params.recipientRole === "host";
  const subject = isHost
    ? `${appName}: A booking was cancelled`
    : `${appName}: Your booking was cancelled`;
  const heading = isHost ? "Booking cancelled by guest" : "Booking cancelled";
  const intro = isHost
    ? `The guest cancelled their booking for <strong>${carTitle}</strong>. These dates are now open again.`
    : `Your booking for <strong>${carTitle}</strong> has been cancelled.`;
  const refundLine = isHost
    ? ""
    : `<p><strong>Refund:</strong> ${formatCurrency(params.refundAmount)} of ${formatCurrency(params.totalPrice)}${
        params.policyLabel
          ? ` (per the ${escapeHtml(params.policyLabel)} cancellation policy)`
          : ""
      }. Refunds are returned to your original payment method by Paystack.</p>`;

  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <h2>${heading}</h2>
      <p>${intro}</p>
      <p><strong>Dates:</strong> ${escapeHtml(params.startDate)} to ${escapeHtml(params.endDate)}</p>
      ${refundLine}
      ${params.bookingId ? `<p><strong>Booking ID:</strong> ${escapeHtml(params.bookingId)}</p>` : ""}
      <p><a href="${siteUrl}/${isHost ? "host/bookings" : "dashboard/bookings"}" style="color:${BRAND};">View bookings</a></p>
      <p style="color:#6b7280; font-size: 12px;">${appName}</p>
    </div>
  `;
  const text = `${heading}\n${
    isHost
      ? `The guest cancelled their booking for ${params.carTitle ?? "the booking"}. These dates are now open again.`
      : `Your booking for ${params.carTitle ?? "the booking"} has been cancelled.`
  }\nDates: ${params.startDate} to ${params.endDate}${
    isHost
      ? ""
      : `\nRefund: ${formatCurrency(params.refundAmount)} of ${formatCurrency(params.totalPrice)}${
          params.policyLabel
            ? ` (per the ${params.policyLabel} cancellation policy)`
            : ""
        }.`
  }\nView bookings: ${siteUrl}/${isHost ? "host/bookings" : "dashboard/bookings"}\n\n${appName}`;

  return { subject, ...withOfficialFooter(html, text) };
}

/* -------------------------------------------------------------------------
 * Authentication emails.
 *
 * These used to be sent by Supabase itself, which meant Supabase's own
 * templates ("Confirm your signup" over a bare Supabase layout) and Supabase's
 * shared, heavily rate-limited SMTP. Both were user-visible problems: the
 * letters didn't look like Hayame, and the rate limiter silently dropped
 * verification mail so accounts were stranded unconfirmed.
 *
 * We now generate the action link with the admin API and deliver it ourselves
 * through Resend, so auth mail uses the same branded shell as every other
 * Hayame notification.
 * ---------------------------------------------------------------------- */

function firstNameOf(name?: string | null) {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return null;
  return escapeHtml(trimmed.split(/\s+/)[0]);
}

export function buildVerifyEmail(params: {
  verifyUrl: string;
  fullName?: string | null;
}) {
  const greetingName = firstNameOf(params.fullName);
  const greeting = greetingName ? `Hi ${greetingName},` : "Hi there,";
  const subject = `${appName}: Verify your email address`;

  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <h2 style="margin: 0 0 16px; font-size: 20px; font-weight: 600;">Verify your email address</h2>
      <p style="margin: 0 0 12px;">${greeting}</p>
      <p style="margin: 0 0 12px;">
        Welcome to ${appName}. Confirm this email address to activate your
        account &mdash; you won't be able to log in until you do.
      </p>
      ${ctaButton(params.verifyUrl, "Verify my email")}
      <p style="margin: 24px 0 8px; font-size: 13px; color: ${MUTED};">
        This link expires in 24 hours. If the button doesn't work, copy this
        address into your browser:
      </p>
      <p style="margin: 0 0 20px; font-size: 12px; word-break: break-all;">
        <a href="${params.verifyUrl}" style="color:${BRAND}; text-decoration:none;">${escapeHtml(params.verifyUrl)}</a>
      </p>
      <p style="margin: 0; font-size: 13px; color: ${MUTED};">
        If you didn't create a ${appName} account, you can ignore this email and
        nothing will happen.
      </p>
    </div>
  `;
  const text = `Verify your email address\n\nWelcome to ${appName}. Confirm this email address to activate your account — you won't be able to log in until you do.\n\nVerify my email: ${params.verifyUrl}\n\nThis link expires in 24 hours.\n\nIf you didn't create a ${appName} account, you can ignore this email.`;

  return { subject, ...withOfficialFooter(html, text) };
}

export function buildPasswordResetEmail(params: {
  resetUrl: string;
  fullName?: string | null;
}) {
  const greetingName = firstNameOf(params.fullName);
  const greeting = greetingName ? `Hi ${greetingName},` : "Hi there,";
  const subject = `${appName}: Reset your password`;

  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <h2 style="margin: 0 0 16px; font-size: 20px; font-weight: 600;">Reset your password</h2>
      <p style="margin: 0 0 12px;">${greeting}</p>
      <p style="margin: 0 0 12px;">
        We received a request to reset the password for your ${appName} account.
        Choose a new one using the button below.
      </p>
      ${ctaButton(params.resetUrl, "Choose a new password")}
      <p style="margin: 24px 0 8px; font-size: 13px; color: ${MUTED};">
        This link expires in 1 hour and can only be used once. If the button
        doesn't work, copy this address into your browser:
      </p>
      <p style="margin: 0 0 20px; font-size: 12px; word-break: break-all;">
        <a href="${params.resetUrl}" style="color:${BRAND}; text-decoration:none;">${escapeHtml(params.resetUrl)}</a>
      </p>
      <p style="margin: 0; font-size: 13px; color: ${MUTED};">
        If you didn't ask to reset your password, ignore this email &mdash; your
        current password stays active and unchanged.
      </p>
    </div>
  `;
  const text = `Reset your password\n\nWe received a request to reset the password for your ${appName} account.\n\nChoose a new password: ${params.resetUrl}\n\nThis link expires in 1 hour and can only be used once.\n\nIf you didn't ask to reset your password, ignore this email — your current password stays active.`;

  return { subject, ...withOfficialFooter(html, text) };
}

/**
 * Free-form message composed by an admin in the dashboard. The body is plain
 * text typed by a human; we escape it and turn blank lines into paragraphs so
 * an admin never has to write HTML (and can't accidentally inject any).
 */
export function buildAdminBroadcastEmail(params: {
  subject: string;
  body: string;
  fullName?: string | null;
  ctaUrl?: string | null;
  ctaLabel?: string | null;
}) {
  const greetingName = firstNameOf(params.fullName);
  const greeting = greetingName ? `Hi ${greetingName},` : "Hi there,";
  const paragraphs = params.body
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map(
      (block) =>
        `<p style="margin: 0 0 12px;">${escapeHtml(block).replace(/\n/g, "<br />")}</p>`,
    )
    .join("\n      ");

  const cta =
    params.ctaUrl && params.ctaLabel
      ? ctaButton(params.ctaUrl, params.ctaLabel)
      : "";

  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <h2 style="margin: 0 0 16px; font-size: 20px; font-weight: 600;">${escapeHtml(params.subject)}</h2>
      <p style="margin: 0 0 12px;">${greeting}</p>
      ${paragraphs}
      ${cta}
    </div>
  `;
  const text = `${params.subject}\n\n${params.body.trim()}${
    params.ctaUrl && params.ctaLabel
      ? `\n\n${params.ctaLabel}: ${params.ctaUrl}`
      : ""
  }`;

  return {
    subject: `${appName}: ${params.subject}`,
    ...withOfficialFooter(html, text),
  };
}

/**
 * The two how-to videos for an audience (one for the app, one for the website),
 * as a block that drops into any email.
 */
/** The picture YouTube shows for a video (works for /watch?v= and /shorts/ links). */
function youTubeThumbnail(url: string) {
  const id = url.match(/(?:v=|shorts\/|youtu\.be\/)([A-Za-z0-9_-]{6,})/)?.[1];
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
}

/**
 * The how-to videos as two picture cards side by side (each the video's own
 * thumbnail, linked to the video). Email clients that block images still get
 * the label and the link under each picture.
 */
function howToVideoLinks(audience: "renter" | "host") {
  const links = HOW_TO_VIDEOS[audience];
  const verb = audience === "host" ? "Hosting" : "Booking";
  const rows = [
    { label: `${verb} on the app`, note: "about 1 minute", url: links.app },
    { label: `${verb} on the website`, note: "about 1 minute", url: links.web },
  ];
  const card = (row: (typeof rows)[number]) => {
    const thumb = youTubeThumbnail(row.url);
    const picture = thumb
      ? `<img src="${thumb}" width="250" alt="${escapeHtml(row.label)} (video)" style="display:block; width:100%; max-width:250px; height:auto; border:1px solid ${BORDER}; border-radius:10px;" />`
      : "";
    return `<td width="50%" style="padding: 0 6px; vertical-align: top;">
            <a href="${row.url}" style="text-decoration:none; color:${INK};">
              ${picture}
              <div style="padding-top: 8px; font-size: 14px; font-weight: 600; color:${INK};">&#9654; ${escapeHtml(row.label)}</div>
              <div style="font-size: 12px; color: ${MUTED};">Video, ${escapeHtml(row.note)}</div>
            </a>
          </td>`;
  };
  const html = `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 8px 0 12px;">
        <tr>
          ${rows.map(card).join("\n          ")}
        </tr>
      </table>`;
  const text = rows.map((row) => `${row.label}: ${row.url}`).join("\n");
  return { html, text };
}

/**
 * How to use Hayame, with the how-to videos for the app and the website.
 *
 * - `welcome: true` is the greeting a new user gets once their email is confirmed.
 * - Without it, this is the guide sent to people who already have an account.
 * - `askToVerify` adds the request to verify their identity, for renters who
 *   have not done it yet (nobody can book without it).
 *
 * Hosts get their welcome in the approval email instead (see
 * buildHostApplicationDecisionEmail), so `welcome` is only used for renters.
 */
export function buildHowToVideoEmail(params: {
  audience: "renter" | "host";
  fullName?: string | null;
  welcome?: boolean;
  askToVerify?: boolean;
}) {
  const host = params.audience === "host";
  const greetingName = firstNameOf(params.fullName);
  const greeting = greetingName ? `Hi ${greetingName},` : "Hi there,";
  const heading = params.welcome
    ? `Welcome to ${appName}${greetingName ? `, ${greetingName}` : ""}`
    : host
      ? `How to host your car on ${appName}`
      : `How to book a car on ${appName}`;
  const subject = params.welcome
    ? `Welcome to ${appName}. Here is how to book your first car`
    : host
      ? "How to host your car, on the app and on the website"
      : "How to book a car, on the app and on the website";
  const intro = params.welcome
    ? `Thank you for joining ${appName}. You can now rent a car from verified local owners anywhere we operate in Ghana. These two short videos show you how, step by step.`
    : host
      ? `Thank you for hosting on ${appName}. We made two short videos that show how hosting works, from adding your car to getting paid: one for the app and one for the website.`
      : `We made two short videos that show how to book a car on ${appName}, from search to payment: one for the app and one for the website.`;
  const videos = howToVideoLinks(params.audience);
  const steps = host
    ? [
        "Add your car: photos, details and where it is.",
        "Set your own daily price, your rules and a one-time security deposit if you want one.",
        "Our team reviews the listing, then it goes live.",
        "Approve or decline each request. Every renter is verified with a face photo and a driving licence.",
        "Add where you want to be paid, Mobile Money or your bank. Your earnings are sent the day after each trip ends.",
      ]
    : [
        "Search by region, city and date, then filter to the car you want.",
        "Verify once with a photo of your face and your driving licence.",
        "Pick your dates and see every charge before you pay. A security deposit, if the host asks for one, is charged once and returned after the trip.",
        "Pay with Mobile Money, card or bank transfer.",
        "Find your trip under My Trips and message your host any time.",
      ];

  const verifyUrl = `${siteUrl}/verify`;
  const verifyHtml = params.askToVerify
    ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 20px 0 4px;">
        <tr>
          <td style="padding: 18px 20px; background-color: #eff8ff; border: 1px solid #cfe8fb; border-radius: 12px; line-height: 1.6;">
            <p style="margin: 0 0 6px; font-weight: 600;">One thing before you can book: verify your identity</p>
            <p style="margin: 0 0 4px;">It takes about two minutes. We need a photo of your face and your driving licence, front and back. Our team reviews it and emails you as soon as you are approved. You only do this once.</p>
            ${ctaButton(verifyUrl, "Verify my identity").replace("margin: 28px 0 4px;", "margin: 14px 0 2px;")}
          </td>
        </tr>
      </table>`
    : "";
  const verifyText = params.askToVerify
    ? `\nOne thing before you can book: verify your identity.\nIt takes about two minutes: a photo of your face and your driving licence, front and back. Our team reviews it and emails you as soon as you are approved. You only do this once.\nVerify my identity: ${verifyUrl}\n`
    : "";

  const payoutUrl = `${siteUrl}/host/earnings`;
  const payoutHtml = host
    ? `<p style="margin: 0 0 12px;">Have you told us where to pay you? If not, add your Mobile Money number or bank account on your <a href="${payoutUrl}" style="color:${BRAND}; font-weight:600; text-decoration:none;">Earnings page</a>, so your money is not kept waiting.</p>`
    : "";
  const payoutText = host
    ? `\nHave you told us where to pay you? If not, add your Mobile Money number or bank account here: ${payoutUrl}\n`
    : "";

  const other = HOW_TO_VIDEOS[host ? "renter" : "host"];
  const otherLine = host
    ? "Need a car yourself? Here is how renting works:"
    : "Own a car that sits parked most of the week? See how it can earn for you:";

  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <h2 style="margin: 0 0 16px; font-size: 20px; font-weight: 600;">${escapeHtml(heading)}</h2>
      <p style="margin: 0 0 12px;">${greeting}</p>
      <p style="margin: 0 0 12px;">${escapeHtml(intro)}</p>
      ${videos.html}
      ${verifyHtml}
      <p style="margin: 20px 0 8px; font-weight: 600;">The short version</p>
      <ol style="margin: 0 0 16px; padding-left: 20px;">
        ${steps.map((step) => `<li style="margin: 0 0 6px;">${escapeHtml(step)}</li>`).join("\n        ")}
      </ol>
      ${payoutHtml}
      <p style="margin: 0 0 12px;">${escapeHtml(otherLine)} <a href="${other.app}" style="color:${BRAND}; font-weight:600; text-decoration:none;">on the app</a> or <a href="${other.web}" style="color:${BRAND}; font-weight:600; text-decoration:none;">on the website</a>.</p>
      <p style="margin: 0 0 12px;">All our videos are on <a href="${YOUTUBE_VIDEOS_URL}" style="color:${BRAND}; font-weight:600; text-decoration:none;">the ${appName} YouTube channel</a>.</p>
    </div>
  `;
  const text = `${heading}

${greeting}

${intro}

${videos.text}
${verifyText}
The short version:
${steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}
${payoutText}
${otherLine}
On the app: ${other.app}
On the website: ${other.web}

All our videos: ${YOUTUBE_VIDEOS_URL}`;

  return {
    subject: `${appName}: ${subject}`,
    ...withOfficialFooter(html, text),
  };
}

/* -------------------------------------------------------------------------- */
/*  Internal (admin) notifications                                            */
/* -------------------------------------------------------------------------- */

/**
 * Sends an internal notice to the configured admin inbox(es). Never throws;
 * failures are logged so they cannot break the user-facing request.
 */
/**
 * Sends the same email to each address separately. One message addressed to
 * several people is dropped as a whole when a single address is on the mail
 * provider's suppression list (a mailbox that bounced once), which silently
 * hid admin alerts from everyone. Sent one by one, a bad address only loses
 * its own copy.
 */
export async function sendToEachSafe(
  recipients: string[],
  input: Omit<SendEmailInput, "to">,
) {
  const unique = Array.from(
    new Set(recipients.map((value) => value.trim().toLowerCase()).filter((value) => value.includes("@"))),
  );
  if (unique.length === 0) return { skipped: true };
  const results = await Promise.all(
    unique.map((to) =>
      sendEmailSafe({
        ...input,
        to,
        idempotencyKey: input.idempotencyKey
          ? `${input.idempotencyKey}:${to}`
          : undefined,
      }),
    ),
  );
  const failed = (result: any) => !result || result.skipped || result.error;
  const delivered = results.filter((result) => !failed(result)).length;
  if (delivered === 0) {
    return (results.find((result: any) => result?.skipped) ?? {
      error: (results[0] as any)?.error ?? true,
    }) as { skipped?: boolean; error?: unknown };
  }
  return { delivered, attempted: unique.length };
}

/**
 * Everyone who should receive office alerts: the configured inboxes plus every
 * active admin account, so an alert still reaches a person if the shared
 * inbox is not working.
 */
/** The team inbox that receives every office alert. */
const ADMIN_ALERT_INBOX = "hayameofficial@gmail.com";

export async function getAdminAlertRecipients(): Promise<string[]> {
  const emails = new Set(
    getAdminNotificationRecipients().map((value) => value.toLowerCase()),
  );
  emails.add(ADMIN_ALERT_INBOX);
  try {
    const db = createSupabaseAdminClient() as any;
    const { data } = await db
      .from("admin_users")
      .select("email")
      .eq("active", true);
    for (const row of data ?? []) {
      if (row.email) emails.add(String(row.email).toLowerCase());
    }
  } catch {
    // No admin table or no service role: configured inboxes only.
  }
  return Array.from(emails).filter((value) => value.includes("@"));
}

export async function sendAdminNotificationSafe(params: {
  template: { subject: string; html: string; text: string };
  idempotencyKey?: string;
  replyTo?: string | string[];
}) {
  const recipients = await getAdminAlertRecipients();
  if (recipients.length === 0) {
    console.warn("[email] No admin notification recipients configured.", {
      subject: params.template.subject,
    });
    return { skipped: true };
  }
  return sendToEachSafe(recipients, {
    replyTo: params.replyTo,
    subject: params.template.subject,
    html: params.template.html,
    text: params.template.text,
    idempotencyKey: params.idempotencyKey,
  });
}

function maskIdentifier(value?: string | null) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "Not provided";
  if (trimmed.length <= 4) return trimmed;
  return `${"•".repeat(Math.max(trimmed.length - 4, 2))}${trimmed.slice(-4)}`;
}

function shortId(value?: string | null) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "N/A";
  return trimmed.slice(0, 8).toUpperCase();
}

type AdminNoticeInput = {
  subject: string;
  /** Small uppercase label, e.g. "Host verification". */
  eyebrow: string;
  heading: string;
  intro: string;
  /** Free text written by a user (rendered as a quote, escaped). */
  quote?: string | null;
  rows: Array<{ label: string; value: string }>;
  cta: { label: string; url: string };
  links?: Array<{ label: string; url: string }>;
};

function renderAdminNotice(input: AdminNoticeInput) {
  const rows = input.rows.filter((row) => row.value && row.value.trim());
  const quote = input.quote?.trim() || "";
  const links = input.links ?? [];
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${BRAND};">${escapeHtml(input.eyebrow)} <span style="display:inline-block; margin-left: 8px; padding: 2px 8px; border-radius: 999px; background:#fef3c7; color:#92400e; font-size: 11px; letter-spacing: .04em; vertical-align: middle;">Internal notification</span></p>
      <h2 style="margin: 0 0 12px; font-size: 20px; font-weight: 600;">${escapeHtml(input.heading)}</h2>
      <p style="margin: 0 0 16px;">${escapeHtml(input.intro)}</p>
      ${
        quote
          ? `<blockquote style="margin: 0 0 16px; padding: 12px 16px; border-left: 4px solid ${BRAND}; background: #f8fafc; border-radius: 0 8px 8px 0; white-space: pre-wrap; word-break: break-word;">${escapeHtml(quote)}</blockquote>`
          : ""
      }
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top: 1px solid ${BORDER};">
        ${rows.map((row) => metaRow(escapeHtml(row.label), escapeHtml(row.value))).join("")}
      </table>
      ${ctaButton(input.cta.url, escapeHtml(input.cta.label))}
      ${
        links.length > 0
          ? `<p style="margin: 12px 0 0; font-size: 13px;">${links
              .map(
                (link) =>
                  `<a href="${escapeHtml(link.url)}" style="color:${BRAND}; text-decoration:none; font-weight:600;">${escapeHtml(link.label)}</a>`,
              )
              .join(` <span style="color:${MUTED};">&middot;</span> `)}</p>`
          : ""
      }
    </div>
  `;
  const textLines = [
    `[INTERNAL NOTIFICATION] ${input.eyebrow.toUpperCase()}`,
    input.heading,
    "",
    input.intro,
    "",
  ];
  if (quote)
    textLines.push(...quote.split("\n").map((line) => `> ${line}`), "");
  textLines.push(...rows.map((row) => `${row.label}: ${row.value}`), "");
  textLines.push(`${input.cta.label}: ${input.cta.url}`);
  textLines.push(...links.map((link) => `${link.label}: ${link.url}`));
  return {
    subject: input.subject,
    ...withOfficialFooter(html, textLines.join("\n")),
  };
}

export function buildAdminHostApplicationEmail(params: {
  applicationId: string;
  applicantName: string;
  applicantEmail?: string | null;
  phone?: string | null;
  region?: string | null;
  city?: string | null;
  idType?: string | null;
  idNumber?: string | null;
  experience?: string | null;
  fleetSize?: number | null;
  note?: string | null;
  hasIdDocuments: boolean;
  submittedAt?: string | null;
}) {
  return renderAdminNotice({
    subject: `[${appName} Admin] New host verification request: ${params.applicantName}`,
    eyebrow: "Host verification",
    heading: `${params.applicantName} applied to become a host`,
    intro:
      "A new host application is waiting for identity verification and approval. Review the submitted ID documents and approve or reject the request from the admin dashboard.",
    quote: params.note,
    rows: [
      { label: "Application ID", value: params.applicationId },
      { label: "Applicant", value: params.applicantName },
      { label: "Email", value: params.applicantEmail ?? "Not available" },
      { label: "Phone", value: params.phone ?? "Not provided" },
      {
        label: "Location",
        value:
          [params.city, params.region].filter(Boolean).join(", ") ||
          "Not provided",
      },
      { label: "ID type", value: params.idType ?? "Not provided" },
      { label: "ID number", value: maskIdentifier(params.idNumber) },
      {
        label: "ID documents",
        value: params.hasIdDocuments ? "Uploaded" : "Missing",
      },
      { label: "Experience", value: params.experience ?? "Not provided" },
      {
        label: "Fleet size",
        value:
          typeof params.fleetSize === "number"
            ? String(params.fleetSize)
            : "Not provided",
      },
      {
        label: "Submitted at",
        value: formatDateTime(params.submittedAt ?? new Date()),
      },
    ],
    cta: {
      label: "Review application",
      url: `${siteUrl}/admin?status=pending`,
    },
  });
}

export function buildAdminListingSubmittedEmail(params: {
  carId: string;
  carTitle?: string | null;
  hostName?: string | null;
  hostEmail?: string | null;
  city?: string | null;
  region?: string | null;
  dailyPrice?: number | null;
  resubmitted?: boolean;
  submittedAt?: string | null;
}) {
  const carTitle = params.carTitle?.trim() || "New listing";
  const hostName = params.hostName?.trim() || "A host";
  return renderAdminNotice({
    subject: `[${appName} Admin] ${params.resubmitted ? "Listing updated" : "New listing"} pending review: ${carTitle}`,
    eyebrow: "Vehicle approval",
    heading: params.resubmitted
      ? `${hostName} updated ${carTitle}`
      : `${hostName} submitted ${carTitle}`,
    intro: params.resubmitted
      ? "The host edited this listing, so it has returned to the review queue and is hidden from guests until approved."
      : "A new vehicle is waiting for review. It stays hidden from guests until it is approved.",
    rows: [
      { label: "Listing ID", value: params.carId },
      { label: "Vehicle", value: carTitle },
      { label: "Host", value: hostName },
      { label: "Host email", value: params.hostEmail ?? "Not available" },
      {
        label: "Location",
        value:
          [params.city, params.region].filter(Boolean).join(", ") ||
          "Not provided",
      },
      {
        label: "Daily price",
        value:
          typeof params.dailyPrice === "number"
            ? formatCurrency(params.dailyPrice)
            : "Not set",
      },
      {
        label: "Submitted at",
        value: formatDateTime(params.submittedAt ?? new Date()),
      },
    ],
    cta: { label: "Review listing", url: `${siteUrl}/admin/platform` },
    links: [
      {
        label: "Preview listing",
        url: `${siteUrl}/admin/cars/${params.carId}/preview`,
      },
    ],
  });
}

/**
 * A host changed a listing that is already approved. The edit is live right
 * away (no re-review), so this is an activity notice, not a review request.
 */
export function buildAdminListingEditedEmail(params: {
  carId: string;
  carTitle?: string | null;
  hostName?: string | null;
  hostEmail?: string | null;
  changes: Array<{ label: string; from: string; to: string }>;
  editedAt?: string | null;
}) {
  const carTitle = params.carTitle?.trim() || "Listing";
  const hostName = params.hostName?.trim() || "A host";
  const changeRows = params.changes.slice(0, 12).map((change) => ({
    label: change.label,
    value: `${change.from} to ${change.to}`,
  }));
  const hiddenCount = Math.max(params.changes.length - changeRows.length, 0);
  return renderAdminNotice({
    subject: `[${appName} Admin] Live listing edited: ${carTitle}`,
    eyebrow: "Listing activity",
    heading: `${hostName} edited ${carTitle}`,
    intro:
      "This listing is already approved, so the changes are live for guests now. Nothing to approve; open the listing if anything looks off.",
    rows: [
      { label: "Listing ID", value: params.carId },
      { label: "Vehicle", value: carTitle },
      { label: "Host", value: hostName },
      { label: "Host email", value: params.hostEmail ?? "Not available" },
      ...(changeRows.length > 0
        ? changeRows
        : [{ label: "Changes", value: "Saved without any field changes" }]),
      ...(hiddenCount > 0
        ? [{ label: "More", value: `${hiddenCount} other field(s) changed` }]
        : []),
      { label: "Edited at", value: formatDateTime(params.editedAt ?? new Date()) },
    ],
    cta: {
      label: "Open listing",
      url: `${siteUrl}/admin/cars/${params.carId}/preview`,
    },
    links: [{ label: "Audit log", url: `${siteUrl}/admin/audit` }],
  });
}

export function buildAdminBookingNoticeEmail(params: {
  bookingId: string;
  status: string;
  instantBook: boolean;
  carTitle?: string | null;
  carId?: string | null;
  renterName?: string | null;
  renterEmail?: string | null;
  renterPhone?: string | null;
  hostName?: string | null;
  hostEmail?: string | null;
  startDate: string;
  endDate: string;
  nights: number;
  subtotal: number;
  platformFee: number;
  totalPrice: number;
  paymentReference?: string | null;
  paidAt?: string | null;
  tripUseLocation?: string | null;
  /** What the host is owed once the renter confirms they have the car. */
  hostEarnings?: number | null;
  depositAmount?: number | null;
}) {
  const carTitle = params.carTitle?.trim() || "Listing";
  return renderAdminNotice({
    subject: `[${appName} Admin] ${params.instantBook ? "Booking confirmed" : "Booking request"}: ${carTitle} (${formatCurrency(params.totalPrice)})`,
    eyebrow: "Paid booking",
    heading: params.instantBook
      ? `New confirmed booking for ${carTitle}`
      : `New booking request for ${carTitle}`,
    intro: params.instantBook
      ? "Payment was captured and the booking auto-confirmed (instant book)."
      : "Payment was captured and the host has been asked to approve the request.",
    rows: [
      { label: "Booking ID", value: params.bookingId },
      { label: "Status", value: params.status.replace(/_/g, " ") },
      { label: "Guest", value: params.renterName?.trim() || "Guest" },
      { label: "Guest email", value: params.renterEmail ?? "Not available" },
      { label: "Guest phone", value: params.renterPhone ?? "Not provided" },
      { label: "Host", value: params.hostName?.trim() || "Host" },
      { label: "Host email", value: params.hostEmail ?? "Not available" },
      {
        label: "Trip dates",
        value: `${params.startDate} to ${params.endDate}`,
      },
      { label: "Nights", value: String(params.nights) },
      ...(params.tripUseLocation
        ? [{ label: "Trip use location", value: params.tripUseLocation }]
        : []),
      { label: "Subtotal", value: formatCurrency(params.subtotal) },
      {
        label: "Platform fee earned",
        value: formatCurrency(params.platformFee),
      },
      { label: "Total paid", value: formatCurrency(params.totalPrice) },
      ...(params.hostEarnings != null
        ? [{ label: "Pay the host", value: `${formatCurrency(params.hostEarnings)} once the renter confirms they have the car` }]
        : []),
      ...(Number(params.depositAmount ?? 0) > 0
        ? [{ label: "Deposit held", value: `${formatCurrency(Number(params.depositAmount))}: refund the renter after the return, unless the host reports damage` }]
        : []),
      { label: "Payment reference", value: params.paymentReference ?? "N/A" },
      { label: "Paid at", value: formatDateTime(params.paidAt) },
    ],
    cta: { label: "Open platform controls", url: `${siteUrl}/admin/platform` },
    links: params.carId
      ? [{ label: "View listing", url: `${siteUrl}/cars/${params.carId}` }]
      : undefined,
  });
}

export function buildAdminDisputeOpenedEmail(params: {
  disputeId: string;
  bookingId: string;
  carTitle?: string | null;
  openedByName?: string | null;
  openedByEmail?: string | null;
  openedByRole: "renter" | "host";
  reason: string;
  openedAt?: string | null;
}) {
  const carTitle = params.carTitle?.trim() || "Listing";
  return renderAdminNotice({
    subject: `[${appName} Admin] Dispute opened on ${carTitle}`,
    eyebrow: "Dispute",
    heading: `A ${params.openedByRole} opened a dispute`,
    intro: `${params.openedByName?.trim() || "A user"} opened a dispute on booking ${shortId(params.bookingId)} for ${carTitle}. Please review and respond from the platform controls.`,
    quote: params.reason,
    rows: [
      { label: "Dispute ID", value: params.disputeId },
      { label: "Booking ID", value: params.bookingId },
      { label: "Listing", value: carTitle },
      { label: "Opened by", value: params.openedByName?.trim() || "Unknown" },
      { label: "Contact", value: params.openedByEmail ?? "Not available" },
      { label: "Role", value: params.openedByRole },
      {
        label: "Opened at",
        value: formatDateTime(params.openedAt ?? new Date()),
      },
    ],
    cta: { label: "Review dispute", url: `${siteUrl}/admin/platform` },
  });
}

export function buildAdminPlatformSettingsChangedEmail(params: {
  changedBy: string;
  previousFeePercent: number | null;
  nextFeePercent: number;
  changedAt?: string | null;
}) {
  return renderAdminNotice({
    subject: `[${appName} Admin] Platform fee changed to ${params.nextFeePercent}%`,
    eyebrow: "Platform settings",
    heading: "The platform fee was updated",
    intro:
      "The platform fee applied to new bookings has been changed. Existing bookings keep the fee they were charged at the time of payment.",
    rows: [
      {
        label: "Previous fee",
        value:
          params.previousFeePercent === null
            ? "Not set"
            : `${params.previousFeePercent}%`,
      },
      { label: "New fee", value: `${params.nextFeePercent}%` },
      { label: "Changed by", value: params.changedBy },
      {
        label: "Changed at",
        value: formatDateTime(params.changedAt ?? new Date()),
      },
    ],
    cta: { label: "Open platform controls", url: `${siteUrl}/admin/platform` },
  });
}

export function buildAdminActivityEmail(params: {
  severity: "important" | "critical";
  actionLabel: string;
  summary: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  ip?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  details?: Record<string, unknown> | null;
}) {
  const detailRows = Object.entries(params.details ?? {})
    .filter(([, value]) => ["string", "number", "boolean"].includes(typeof value))
    .slice(0, 6)
    .map(([key, value]) => ({
      label: key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()),
      value: String(value).slice(0, 200),
    }));
  return renderAdminNotice({
    subject: `[${appName} Admin${params.severity === "critical" ? " · CRITICAL" : ""}] ${params.actionLabel}`,
    eyebrow: params.severity === "critical" ? "Critical admin action" : "Admin activity",
    heading: params.summary,
    intro:
      "This was done in the admin portal. If it wasn't expected, open the audit log and contact a super admin right away.",
    rows: [
      { label: "Action", value: params.actionLabel },
      {
        label: "Done by",
        value: params.actorEmail
          ? `${params.actorName} (${params.actorEmail})${params.actorRole ? `, ${params.actorRole}` : ""}`
          : params.actorName,
      },
      {
        label: "Target",
        value: params.targetType
          ? `${params.targetType}${params.targetId ? ` ${shortId(params.targetId)}` : ""}`
          : "",
      },
      ...detailRows,
      { label: "IP address", value: params.ip ?? "" },
      { label: "When", value: formatDateTime(new Date()) },
    ],
    cta: { label: "Open the audit log", url: `${siteUrl}/admin/audit` },
  });
}

export function buildAdminWelcomeEmail(params: {
  name: string;
  email: string;
  roleLabel: string;
  roleDescription: string;
  createdBy: string;
}) {
  return renderAdminNotice({
    subject: `[${appName} Admin] Your admin account is ready`,
    eyebrow: "Admin access",
    heading: `Welcome, ${params.name}`,
    intro: `${params.createdBy} gave you access to the ${appName} admin portal. Your temporary password was shared with you separately. You will be asked to choose your own password the first time you sign in. Every action you take is logged.`,
    rows: [
      { label: "Sign in with", value: params.email },
      { label: "Your role", value: params.roleLabel },
      { label: "What it allows", value: params.roleDescription },
    ],
    cta: { label: "Open the admin portal", url: `${siteUrl}/admin` },
  });
}

// ---------------------------------------------------------------------------
// Renter identity verification (face photo + driving licence)
// ---------------------------------------------------------------------------

export function buildRenterVerificationSubmittedEmail(params: {
  renterName?: string | null;
}) {
  const plainName = params.renterName?.trim() || "there";
  const renterName = escapeHtml(plainName);
  const subject = `${appName}: We received your verification photos`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${BRAND};">Identity verification</p>
      <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600;">Your verification is under review</h2>
      <p style="margin: 0 0 12px;">Hi ${renterName},</p>
      <p style="margin: 0 0 12px;">Thank you. We have your face photo and both sides of your driving licence, and our team is checking them now.</p>
      <p style="margin: 0 0 16px;">Most reviews are finished within a few hours. We will email you as soon as you are approved, and you can book straight away after that.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top: 1px solid ${BORDER};">
        ${metaRow("Status", statusPill("awaiting_host").replace("Awaiting host approval", "Pending review"))}
      </table>
      ${ctaButton(`${siteUrl}/verify`, "View my verification")}
      <p style="margin: 12px 0 0; font-size: 13px; color: ${MUTED};">Your photos are only seen by the ${appName} team and are never shown to hosts or other users.</p>
    </div>
  `;
  const text = `Your verification is under review

Hi ${plainName},

Thank you. We have your face photo and both sides of your driving licence, and our team is checking them now.

Most reviews are finished within a few hours. We will email you as soon as you are approved, and you can book straight away after that.

Status: Pending review

View my verification: ${siteUrl}/verify

Your photos are only seen by the ${appName} team and are never shown to hosts or other users.`;
  return { subject, ...withOfficialFooter(html, text) };
}

export function buildRenterVerificationDecisionEmail(params: {
  approved: boolean;
  renterName?: string | null;
  reason?: string | null;
}) {
  const plainName = params.renterName?.trim() || "there";
  const renterName = escapeHtml(plainName);

  if (params.approved) {
    const bookingVideos = howToVideoLinks("renter");
    const subject = `${appName}: You're verified and ready to book`;
    const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${BRAND};">Identity verification</p>
      <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600;">You're verified</h2>
      <p style="margin: 0 0 12px;">Hi ${renterName},</p>
      <p style="margin: 0 0 16px;">Your identity and driving licence have been checked and approved. You can now book any car on ${appName}. If you started a booking earlier, your selections are saved and waiting for you.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top: 1px solid ${BORDER};">
        ${metaRow("Status", statusPill("confirmed").replace("Confirmed", "Verified"))}
      </table>
      ${ctaButton(`${siteUrl}/explore`, "Find a car")}
      <p style="margin: 24px 0 4px; font-weight: 600;">First booking? Watch how it works</p>
      <p style="margin: 0 0 4px;">Two short videos take you from search to payment.</p>
      ${bookingVideos.html}
    </div>
  `;
    const text = `You're verified

Hi ${plainName},

Your identity and driving licence have been checked and approved. You can now book any car on ${appName}. If you started a booking earlier, your selections are saved and waiting for you.

Status: Verified

Find a car: ${siteUrl}/explore

First booking? Watch how it works:
${bookingVideos.text}`;
    return { subject, ...withOfficialFooter(html, text) };
  }

  const reason = params.reason?.trim() || "The photos could not be verified.";
  const subject = `${appName}: Please resend your verification photos`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #b91c1c;">Identity verification</p>
      <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600;">We could not verify you yet</h2>
      <p style="margin: 0 0 12px;">Hi ${renterName},</p>
      <p style="margin: 0 0 16px;">We checked the photos you sent but could not approve them. Please read the note below and send new photos. It only takes a minute.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top: 1px solid ${BORDER};">
        ${metaRow("Status", statusPill("rejected").replace("Rejected", "Not approved"))}
        ${metaRow("What to fix", escapeHtml(reason))}
      </table>
      ${ctaButton(`${siteUrl}/verify`, "Send new photos")}
      <p style="margin: 12px 0 0; font-size: 13px; color: ${MUTED};">Tips: make sure your face is clearly visible, and that the whole licence is in the photo, flat, in focus and readable. If you think this was a mistake, reply to this email.</p>
    </div>
  `;
  const text = `We could not verify you yet

Hi ${plainName},

We checked the photos you sent but could not approve them. Please read the note below and send new photos. It only takes a minute.

Status: Not approved
What to fix: ${reason}

Send new photos: ${siteUrl}/verify

Tips: make sure your face is clearly visible, and that the whole licence is in the photo, flat, in focus and readable. If you think this was a mistake, reply to this email.`;
  return { subject, ...withOfficialFooter(html, text) };
}

export function buildAdminRenterVerificationEmail(params: {
  verificationId: string;
  userId: string;
  renterName: string;
  renterEmail?: string | null;
  phone?: string | null;
  city?: string | null;
  resubmission?: boolean;
  submittedAt?: string | null;
}) {
  return renderAdminNotice({
    subject: `[${appName} Admin] ${params.resubmission ? "Renter resubmitted verification" : "New renter verification"}: ${params.renterName}`,
    eyebrow: "Renter verification",
    heading: `${params.renterName} sent photos for verification`,
    intro:
      "A renter has submitted a face photo and both sides of their driving licence. They cannot book until this is approved, so please review it soon.",
    rows: [
      { label: "Verification ID", value: shortId(params.verificationId) },
      { label: "Renter", value: params.renterName },
      { label: "Email", value: params.renterEmail ?? "Not available" },
      { label: "Phone", value: params.phone ?? "Not provided" },
      { label: "City", value: params.city ?? "Not provided" },
      {
        label: "Type",
        value: params.resubmission ? "Resubmission after rejection" : "First submission",
      },
      {
        label: "Submitted at",
        value: formatDateTime(params.submittedAt ?? new Date()),
      },
    ],
    cta: {
      label: "Review verification",
      url: `${siteUrl}/admin/verifications`,
    },
    links: [
      { label: "Open user", url: `${siteUrl}/admin/users/${params.userId}` },
    ],
  });
}

// ---------------------------------------------------------------------------
// Account deletion requests
// ---------------------------------------------------------------------------

export function buildPayoutMethodChangedEmail(params: {
  hostName?: string | null;
  providerName: string;
  accountLast4: string;
  changed: boolean;
}) {
  const plainName = params.hostName?.trim().split(/\s+/)[0] || "there";
  const where = `${params.providerName}, ending ${params.accountLast4}`;
  const lead = params.changed
    ? `The account your ${appName} earnings are paid to has been changed to ${where}.`
    : `Your ${appName} earnings will now be paid to ${where}.`;
  const subject = params.changed
    ? `${appName}: Your payout account was changed`
    : `${appName}: Your payout account is set`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${BRAND};">Payouts</p>
      <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600;">${params.changed ? "Payout account changed" : "Payout account set"}</h2>
      <p style="margin: 0 0 12px;">Hi ${escapeHtml(plainName)},</p>
      <p style="margin: 0 0 12px;">${escapeHtml(lead)}</p>
      <p style="margin: 0; font-size: 13px; color: ${MUTED};">If you did not do this, reply to this email straight away and change your password. We will stop payouts to this account while we look into it.</p>
    </div>
  `;
  const text = `${params.changed ? "Payout account changed" : "Payout account set"}

Hi ${plainName},

${lead}

If you did not do this, reply to this email straight away and change your password. We will stop payouts to this account while we look into it.`;
  return { subject, ...withOfficialFooter(html, text) };
}

export function buildPayoutSentEmail(params: {
  hostName?: string | null;
  amount: number;
  providerName: string;
  accountLast4: string;
  reference: string;
  tripCount: number;
}) {
  const plainName = params.hostName?.trim().split(/\s+/)[0] || "there";
  const amount = formatCurrency(params.amount);
  const trips = params.tripCount === 1 ? "1 trip" : `${params.tripCount} trips`;
  const subject = `${appName}: ${amount} is on its way to you`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${BRAND};">Payouts</p>
      <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600;">You have been paid ${escapeHtml(amount)}</h2>
      <p style="margin: 0 0 12px;">Hi ${escapeHtml(plainName)},</p>
      <p style="margin: 0 0 12px;">We have sent ${escapeHtml(amount)} for ${escapeHtml(trips)} to ${escapeHtml(params.providerName)}, account ending ${escapeHtml(params.accountLast4)}.</p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin: 0 0 12px;">
        ${metaRow("Reference", params.reference)}
      </table>
      <p style="margin: 0; font-size: 13px; color: ${MUTED};">Mobile money usually arrives within minutes. Bank payments can take up to one working day. If it has not arrived after that, reply to this email with the reference above.</p>
    </div>
  `;
  const text = `You have been paid ${amount}

Hi ${plainName},

We have sent ${amount} for ${trips} to ${params.providerName}, account ending ${params.accountLast4}.

Reference: ${params.reference}

Mobile money usually arrives within minutes. Bank payments can take up to one working day. If it has not arrived after that, reply to this email with the reference above.`;
  return { subject, ...withOfficialFooter(html, text) };
}

export function buildAccountDeletionRequestedEmail(params: {
  userName?: string | null;
  hasOpenTrips: boolean;
}) {
  const plainName = params.userName?.trim() || "there";
  const openTrips = params.hasOpenTrips
    ? "You still have a trip in progress or coming up. We will close your account once it is finished and any money owed is settled."
    : "We will delete your account and personal information within 30 days.";
  const subject = `${appName}: We received your request to delete your account`;
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${BRAND};">Your account</p>
      <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600;">Account deletion requested</h2>
      <p style="margin: 0 0 12px;">Hi ${escapeHtml(plainName)},</p>
      <p style="margin: 0 0 12px;">We have received your request to delete your ${appName} account. ${escapeHtml(openTrips)}</p>
      <p style="margin: 0 0 12px;">Some records, such as past payments, must be kept for as long as the law requires. Everything else is removed.</p>
      <p style="margin: 0; font-size: 13px; color: ${MUTED};">If you did not ask for this, or you have changed your mind, reply to this email straight away and we will cancel the request.</p>
    </div>
  `;
  const text = `Account deletion requested

Hi ${plainName},

We have received your request to delete your ${appName} account. ${openTrips}

Some records, such as past payments, must be kept for as long as the law requires. Everything else is removed.

If you did not ask for this, or you have changed your mind, reply to this email straight away and we will cancel the request.`;
  return { subject, ...withOfficialFooter(html, text) };
}

export function buildAdminAccountDeletionEmail(params: {
  userId: string;
  userName: string;
  userEmail?: string | null;
  platform?: string | null;
  openTrips: number;
  isHost: boolean;
  requestedAt: string;
}) {
  return renderAdminNotice({
    subject: `[${appName} Admin] Account deletion requested: ${params.userName}`,
    eyebrow: "Account deletion",
    heading: `${params.userName} asked to delete their account`,
    intro:
      "A user has asked for their account and personal information to be deleted. This must be completed within 30 days, once any open trips, refunds or disputes are settled.",
    rows: [
      { label: "User", value: params.userName },
      { label: "Email", value: params.userEmail ?? "Not available" },
      { label: "User ID", value: params.userId },
      { label: "Host", value: params.isHost ? "Yes" : "No" },
      { label: "Open trips", value: String(params.openTrips) },
      { label: "Requested from", value: params.platform ?? "Unknown" },
      { label: "Requested at", value: formatDateTime(params.requestedAt) },
    ],
    cta: { label: "Open user", url: `${siteUrl}/admin/users/${params.userId}` },
  });
}

// ---------------------------------------------------------------------------
// Handover: the renter confirms they have the car, which releases the host's
// payout for the office to approve.
// ---------------------------------------------------------------------------

function renderPersonNotice(input: {
  subject: string;
  eyebrow: string;
  heading: string;
  name?: string | null;
  paragraphs: string[];
  rows?: Array<{ label: string; value: string }>;
  cta?: { label: string; url: string };
  small?: string;
}) {
  const plainName = input.name?.trim().split(/\s+/)[0] || "there";
  const rows = (input.rows ?? []).filter((row) => row.value && row.value.trim());
  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK};">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${BRAND};">${escapeHtml(input.eyebrow)}</p>
      <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600;">${escapeHtml(input.heading)}</h2>
      <p style="margin: 0 0 12px;">Hi ${escapeHtml(plainName)},</p>
      ${input.paragraphs.map((line) => `<p style="margin: 0 0 12px;">${escapeHtml(line)}</p>`).join("")}
      ${
        rows.length
          ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top: 1px solid ${BORDER};">${rows
              .map((row) => metaRow(escapeHtml(row.label), escapeHtml(row.value)))
              .join("")}</table>`
          : ""
      }
      ${input.cta ? ctaButton(input.cta.url, escapeHtml(input.cta.label)) : ""}
      ${input.small ? `<p style="margin: 12px 0 0; font-size: 13px; color: ${MUTED};">${escapeHtml(input.small)}</p>` : ""}
    </div>
  `;
  const text = [
    input.heading,
    "",
    `Hi ${plainName},`,
    "",
    ...input.paragraphs.flatMap((line) => [line, ""]),
    ...rows.map((row) => `${row.label}: ${row.value}`),
    ...(rows.length ? [""] : []),
    ...(input.cta ? [`${input.cta.label}: ${input.cta.url}`, ""] : []),
    ...(input.small ? [input.small] : []),
  ]
    .join("\n")
    .trim();
  return { subject: input.subject, ...withOfficialFooter(html, text) };
}

/** To the renter, on pick-up day: tell us when you have the car. */
export function buildHandoverReminderEmail(params: {
  renterName?: string | null;
  carTitle: string;
  startDate: string;
  endDate: string;
}) {
  return renderPersonNotice({
    subject: `${appName}: Tell us when you have the ${params.carTitle}`,
    eyebrow: "Your trip starts today",
    heading: "Got the car? Confirm it",
    name: params.renterName,
    paragraphs: [
      `Your trip in the ${params.carTitle} starts today. When the host hands you the keys, check the car, then confirm in ${appName} that you have received it.`,
      `${appName} holds your payment until you confirm. The host is only paid after that, so please do it as soon as you have the car and are happy with it.`,
    ],
    rows: [
      { label: "Car", value: params.carTitle },
      { label: "Trip", value: `${params.startDate} to ${params.endDate}` },
    ],
    cta: { label: "I have the car", url: `${siteUrl}/dashboard/bookings` },
    small:
      "Something wrong with the car, or the host has not turned up? Do not confirm. Reply to this email or open a dispute on the booking and we will step in.",
  });
}

/** To the host: the renter has the car and the payout is with Hayame for approval. */
export function buildHostHandoverConfirmedEmail(params: {
  hostName?: string | null;
  renterName: string;
  carTitle: string;
  amount: number;
  hasPayoutAccount: boolean;
}) {
  return renderPersonNotice({
    subject: `${appName}: ${params.renterName} has your ${params.carTitle}`,
    eyebrow: "Payouts",
    heading: "The renter has the car",
    name: params.hostName,
    paragraphs: [
      `${params.renterName} has confirmed that they received your ${params.carTitle}.`,
      params.hasPayoutAccount
        ? `Your earnings of ${formatCurrency(params.amount)} for this trip are now being approved by ${appName}. We will email you again when the money has been sent.`
        : `Your earnings of ${formatCurrency(params.amount)} for this trip are ready, but you have not told us where to pay you. Add your mobile money number or bank account under Earnings and we will send it.`,
    ],
    rows: [
      { label: "Car", value: params.carTitle },
      { label: "You earn", value: formatCurrency(params.amount) },
    ],
    cta: { label: params.hasPayoutAccount ? "See your earnings" : "Add payout account", url: `${siteUrl}/host/earnings` },
  });
}

/** To the office: a renter has the car, so a host payout is waiting for approval. */
export function buildAdminHandoverConfirmedEmail(params: {
  bookingId: string;
  renterName: string;
  hostName: string;
  carTitle: string;
  startDate: string;
  endDate: string;
  amount: number;
  confirmedBy: "renter" | "admin";
  payoutAccount: string | null;
  hayameOwned: boolean;
  /** Where the booking's money goes. Optional so older callers still work. */
  money?: {
    collected: number;
    paystackFee: number;
    feeIsExact: boolean;
    deposit: number;
    hayameKeeps: number;
    payer: string | null;
  } | null;
}) {
  const money = params.money;
  const moneyRows = money
    ? [
        { label: "Renter paid", value: `${formatCurrency(money.collected)}${money.payer ? ` from ${money.payer}` : ""}` },
        ...(money.deposit > 0
          ? [{ label: "Deposit held", value: `${formatCurrency(money.deposit)}: not the host's. Refund it to the renter${money.payer ? ` (${money.payer})` : ""} after the return, unless the host reports damage.` }]
          : [{ label: "Deposit held", value: "None on this booking" }]),
        { label: "Paystack fee", value: `${formatCurrency(money.paystackFee)}${money.feeIsExact ? "" : " (estimated)"}` },
        { label: "Hayame keeps", value: formatCurrency(money.hayameKeeps) },
      ]
    : [];
  return renderAdminNotice({
    subject: `[${appName} Admin] Renter has the car: ${params.hayameOwned ? "trip started" : `approve ${formatCurrency(params.amount)} for ${params.hostName}`}`,
    eyebrow: "Host payout",
    heading: `${params.renterName} has received the ${params.carTitle}`,
    intro: params.hayameOwned
      ? "The renter has confirmed that they received the car. This car belongs to Hayame, so there is no host to pay."
      : params.payoutAccount
        ? "The renter has confirmed that they received the car. The host's money is being held. Check that everything is in order, then approve it and it is sent to the host."
        : "The renter has confirmed that they received the car, but the host has not said where they want to be paid. Ask the host to add a payout account, then approve the payment.",
    rows: [
      { label: "Booking", value: shortId(params.bookingId) },
      { label: "Renter", value: params.renterName },
      { label: "Host", value: params.hostName },
      { label: "Car", value: params.carTitle },
      { label: "Trip", value: `${params.startDate} to ${params.endDate}` },
      { label: "Send the host", value: params.hayameOwned ? "Nothing (Hayame's car)" : formatCurrency(params.amount) },
      { label: "Send it to", value: params.hayameOwned ? "" : (params.payoutAccount ?? "No payout account yet") },
      ...moneyRows,
      { label: "Confirmed by", value: params.confirmedBy === "renter" ? "The renter, in the app" : "The office, for the renter" },
    ],
    cta: { label: params.hayameOwned ? "Open booking" : "Approve the payout", url: params.hayameOwned ? `${siteUrl}/admin/bookings/${params.bookingId}` : `${siteUrl}/admin/accounting?tab=hosts` },
    links: params.hayameOwned ? [] : [{ label: "Open booking", url: `${siteUrl}/admin/bookings/${params.bookingId}` }],
  });
}

/** To the office: a trip with a deposit ends today, so the deposit is due back. */
export function buildAdminDepositRefundDueEmail(params: {
  bookingId: string;
  renterName: string;
  renterPhone: string | null;
  hostName: string;
  hostPhone: string | null;
  carTitle: string;
  startDate: string;
  endDate: string;
  deposit: number;
  payer: string | null;
  payerIsMobileMoney: boolean;
}) {
  return renderAdminNotice({
    subject: `[${appName} Admin] Trip ends today: refund ${formatCurrency(params.deposit)} deposit to ${params.renterName}`,
    eyebrow: "Deposit refund",
    heading: `${params.renterName} returns the ${params.carTitle} today`,
    intro:
      "This trip ends today and Hayame is holding the renter's security deposit. Ask the host if the car came back fine. If it did, refund the full deposit to the renter. If the host reports damage within 24 hours, pay the host from the deposit instead and refund what is left.",
    rows: [
      { label: "Booking", value: shortId(params.bookingId) },
      { label: "Car", value: params.carTitle },
      { label: "Trip", value: `${params.startDate} to ${params.endDate}` },
      { label: "Deposit to refund", value: formatCurrency(params.deposit) },
      {
        label: "Refund to",
        value: params.payer
          ? `${params.payer}${params.payerIsMobileMoney ? "" : " (not a MoMo wallet: refund through Paystack or ask the renter for a MoMo number)"}`
          : "Unknown: ask the renter where to send it",
      },
      { label: "Renter", value: `${params.renterName}${params.renterPhone ? `, ${params.renterPhone}` : ""}` },
      { label: "Host", value: `${params.hostName}${params.hostPhone ? `, ${params.hostPhone}` : ""}` },
    ],
    cta: { label: "Open booking", url: `${siteUrl}/admin/bookings/${params.bookingId}` },
  });
}

/** To the office: renters who were due to pick up but have not confirmed. */
export function buildAdminHandoverOverdueEmail(params: {
  trips: Array<{ bookingId: string; renterName: string; renterPhone: string | null; carTitle: string; startDate: string }>;
}) {
  const count = params.trips.length;
  return renderAdminNotice({
    subject: `[${appName} Admin] ${count} renter${count === 1 ? " has" : "s have"} not confirmed pick-up`,
    eyebrow: "Host payout",
    heading: `${count} trip${count === 1 ? "" : "s"} started without a pick-up confirmation`,
    intro:
      "These renters were due to collect their car and have not confirmed it in the app. Call them. If they have the car, mark it as received on the booking and the host's payout moves to approval.",
    rows: params.trips.slice(0, 12).map((trip) => ({
      label: `${trip.carTitle} (${shortId(trip.bookingId)})`,
      value: `${trip.renterName}${trip.renterPhone ? `, ${trip.renterPhone}` : ""}, from ${trip.startDate}`,
    })),
    cta: { label: "Open payouts", url: `${siteUrl}/admin/accounting?tab=hosts` },
  });
}

/** To the office: Paystack could not deliver a payout. */
export function buildAdminPayoutFailedEmail(params: {
  hostName: string;
  amount: number;
  reference: string;
  reason: string;
  outcome: "failed" | "reversed";
}) {
  return renderAdminNotice({
    subject: `[${appName} Admin] Payout ${params.outcome === "failed" ? "did not go through" : "came back"}: ${formatCurrency(params.amount)} for ${params.hostName}`,
    eyebrow: "Host payout",
    heading: `Paystack ${params.outcome === "failed" ? "could not send" : "returned"} ${formatCurrency(params.amount)}`,
    intro:
      "The host has not been paid. The trips in this payout are ready to approve again. Check the host's account details with them before you resend.",
    rows: [
      { label: "Host", value: params.hostName },
      { label: "Amount", value: formatCurrency(params.amount) },
      { label: "Reference", value: params.reference },
      { label: "What Paystack said", value: params.reason },
    ],
    cta: { label: "Open payouts", url: `${siteUrl}/admin/accounting?tab=hosts` },
  });
}

// ---------------------------------------------------------------------------
// A trip is almost over: both sides are told the day before the car is due back.
// ---------------------------------------------------------------------------

/** "Wednesday 9 December 2026" from "2026-12-09". */
function longDay(isoDate: string) {
  const date = new Date(`${String(isoDate).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return String(isoDate);
  return date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function buildTripEndingSoonEmail(params: {
  role: "renter" | "host";
  name?: string | null;
  counterpartName: string;
  carTitle: string;
  startDate: string;
  endDate: string;
}) {
  const returnDay = longDay(params.endDate);
  const rows = [
    { label: "Car", value: params.carTitle },
    { label: params.role === "renter" ? "Host" : "Renter", value: params.counterpartName },
    { label: "Trip started", value: longDay(params.startDate) },
    { label: "Car due back", value: returnDay },
  ];
  if (params.role === "renter") {
    return renderPersonNotice({
      subject: `${appName}: Your trip in the ${params.carTitle} ends tomorrow`,
      eyebrow: "Your trip",
      heading: "Your trip ends tomorrow",
      name: params.name,
      paragraphs: [
        `Your trip in the ${params.carTitle} ends tomorrow, ${returnDay}. Please agree a return time and place with ${params.counterpartName} today, and bring the car back as you received it: same fuel level, clean, and on time.`,
        `Need the car for longer? Message ${params.counterpartName} before the trip ends. Extra days are booked through ${appName} so you stay covered.`,
      ],
      rows,
      cta: { label: "Open your trip", url: `${siteUrl}/dashboard/bookings` },
      small: "A late return can lead to extra charges under the rental terms. If something has happened to the car, tell your host and reply to this email straight away.",
    });
  }
  return renderPersonNotice({
    subject: `${appName}: Your ${params.carTitle} comes back tomorrow`,
    eyebrow: "Your car",
    heading: "Your car comes back tomorrow",
    name: params.name,
    paragraphs: [
      `${params.counterpartName}'s trip in your ${params.carTitle} ends tomorrow, ${returnDay}. Agree a return time and place with them today.`,
      "When the car is back, check it against how it left: fuel, mileage, damage and cleanliness. If anything is wrong, open a dispute on the booking within 24 hours so we can step in.",
    ],
    rows,
    cta: { label: "Open your bookings", url: `${siteUrl}/host/bookings` },
    small: `If the renter asks for more days, the extension is booked through ${appName} so both of you stay covered.`,
  });
}

// ---------------------------------------------------------------------------
// Car location on a map (app release 2.7): the note to hosts before the app
// update, and the "it's here" emails to everyone once it is in the App Store.
// ---------------------------------------------------------------------------

export type CarNeedingPin = { id: string; title: string };

const CAR_LOCATION_IMAGES = {
  renterView: `${publicSiteUrl}/emails/car-location/renter-view.jpg`,
  hostSteps: `${publicSiteUrl}/emails/car-location/host-steps.jpg`,
};

function emailPicture(src: string, alt: string, caption?: string) {
  return `
      <img src="${src}" alt="${escapeHtml(alt)}" width="536" style="display:block; width:100%; max-width:536px; height:auto; border:0; border-radius:12px; margin: 8px 0 ${caption ? "6px" : "20px"};" />
      ${caption ? `<p style="margin: 0 0 20px; font-size: 12px; color: ${MUTED}; text-align:center;">${escapeHtml(caption)}</p>` : ""}`;
}

function emailHeading(text: string) {
  return `<h3 style="margin: 24px 0 8px; font-size: 16px; font-weight: 700; color: ${INK};">${escapeHtml(text)}</h3>`;
}

function emailParagraph(text: string) {
  return `<p style="margin: 0 0 12px;">${escapeHtml(text)}</p>`;
}

/** Numbered steps, each number in a small brand-blue circle. */
function emailSteps(steps: string[]) {
  const rows = steps
    .map(
      (step, index) => `
        <tr>
          <td valign="top" style="padding: 0 12px 10px 0; width: 24px;">
            <div style="width:24px; height:24px; line-height:24px; border-radius:12px; background-color:${BRAND}; color:#ffffff; font-size:12px; font-weight:700; text-align:center;">${index + 1}</div>
          </td>
          <td valign="top" style="padding: 2px 0 10px; font-size: 14px; line-height: 1.55; color: ${INK};">${escapeHtml(step)}</td>
        </tr>`,
    )
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin: 4px 0 12px;">${rows}</table>`;
}

/** The host's cars that have no pin yet, each with a link straight to its location. */
function carsNeedingPinList(cars: CarNeedingPin[]) {
  const rows = cars
    .map((car) => {
      const url = carLocationEditUrl(car.id);
      return `
        <tr>
          <td style="padding: 10px 14px; border-top: 1px solid ${BORDER}; font-size: 14px; color: ${INK};">${escapeHtml(car.title)}</td>
          <td align="right" style="padding: 10px 14px; border-top: 1px solid ${BORDER}; white-space: nowrap;">
            <a href="${url}" style="color:${BRAND}; font-size: 14px; font-weight: 600; text-decoration:none;">Set location</a>
          </td>
        </tr>`;
    })
    .join("");
  return `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 4px 0 16px; border: 1px solid ${BORDER}; border-radius: 12px; border-collapse: separate; overflow: hidden;">
        <tr><td colspan="2" style="padding: 10px 14px; background-color:#f7f9fc; font-size: 12px; font-weight: 700; color: ${MUTED}; text-transform: uppercase; letter-spacing: 0.04em;">Still needs a location</td></tr>
        ${rows}
      </table>`;
}

/** Sign-in first if needed, then the car's edit page on the website. */
function carLocationEditUrl(carId: string) {
  return `${publicSiteUrl}/auth/login?next=${encodeURIComponent(`/host/cars/${carId}/edit`)}`;
}

function appButtons(iosLabel: string, androidLabel: string) {
  const apk = ANDROID_APK_URL.startsWith("/") ? `${publicSiteUrl}${ANDROID_APK_URL}` : ANDROID_APK_URL;
  return {
    html: `${ctaButton(IOS_APP_STORE_URL, iosLabel)}${ctaButton(apk, androidLabel)}`,
    text: `${iosLabel}: ${IOS_APP_STORE_URL}\n${androidLabel}: ${apk}`,
  };
}

function androidButton(label: string) {
  const apk = ANDROID_APK_URL.startsWith("/") ? `${publicSiteUrl}${ANDROID_APK_URL}` : ANDROID_APK_URL;
  return { html: ctaButton(apk, label), text: `${label}: ${apk}` };
}

const PRIVACY_LINE =
  "Your exact spot stays private. Only Hayame's team sees your pin. Renters see a circle about 1.4 km across that contains your car, never the pin or your address, and you still agree the pick-up point with the renter in the Hayame chat after they book.";

const WEBSITE_STEPS = [
  "Tap Set location next to the car above (or go to hayamegh.com, sign in, open Vehicles and tap the pencil next to the car).",
  "Scroll to Location. Under \"Where the car is kept\", tap Use my current location if you are standing by the car, or move the map and tap the spot where it is parked.",
  "Drag the pin until it sits on the gate or parking spot.",
  "Tap Save car at the bottom. Your car stays live while you do this.",
];

const APP_STEPS = [
  "Open the Hayame app, switch to the Host App and open Cars.",
  "Tap the car to open its listing, then go to step 4, Location.",
  "Under \"Where the car is kept\", tap Mark the spot on the map. Search for a place, use your location, or switch to satellite view to find the exact gate.",
  "Tap Set location, then save the listing.",
];

/**
 * To hosts, BEFORE the app update is out: please mark where each car is kept
 * now (on the website, or in the Android app 2.6), so the map is ready on day one.
 */
export function buildCarLocationHostEmail(params: {
  fullName?: string | null;
  carsNeedingPin: CarNeedingPin[];
  /** Has at least one listing (pinned or not). */
  hasListings: boolean;
  stage: "before-launch" | "app-live";
}) {
  const greetingName = firstNameOf(params.fullName);
  const greeting = greetingName ? `Hi ${greetingName},` : "Hi there,";
  const live = params.stage === "app-live";
  const hasCars = params.carsNeedingPin.length > 0;
  const subject = live
    ? "The new Hayame app is here: your car on the map"
    : "Mark where your car is kept, before the new app arrives";
  // Before the release only Android has the map, so the iPhone button waits for the live email.
  const buttons = live
    ? appButtons("Update on iPhone", "Update on Android")
    : androidButton("Get Android 2.6");

  const intro = live
    ? "The new Hayame app is now in the App Store and on our website. Every car page now has a map of the general area where the car is kept, so renters can tell how close a car is before they book. This is what they see:"
    : "The next Hayame app update adds a map to every car page. Renters will see the general area where each car is kept, so they can tell how close it is before they book. This is what they will see:";
  const why = live
    ? "Cars without a location show no map. Renters are more likely to book a car they can place, so please take a minute to mark yours."
    : "Please do this before the new app goes live. Cars that have a location show their map from the first day; cars without one show no map, and renters are more likely to book a car they can place. It takes about a minute per car.";
  const noCars = params.hasListings
    ? "Thank you: every one of your cars already has a location, so renters will see its area on the car page. If you move a car, update the pin the same way."
    : "When you list your first car, you will mark the spot in the Location step. It takes about a minute.";

  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK}; font-size: 14px;">
      <h2 style="margin: 0 0 16px; font-size: 20px; font-weight: 600;">${escapeHtml(live ? "Your car on the map" : "Show renters where your car is")}</h2>
      <p style="margin: 0 0 12px;">${greeting}</p>
      ${emailParagraph(intro)}
      ${emailPicture(CAR_LOCATION_IMAGES.renterView, "A car page in the Hayame app with a map circle showing the general area where the car is kept", "What renters see on a car page")}
      ${emailParagraph(PRIVACY_LINE)}
      ${hasCars ? `${emailHeading(live ? "Mark your cars" : "What to do before the app goes live")}${emailParagraph(why)}${carsNeedingPinList(params.carsNeedingPin)}` : emailParagraph(noCars)}
      ${hasCars && !live ? `${emailHeading("On the website (any phone or computer)")}${emailSteps(WEBSITE_STEPS)}` : ""}
      ${emailHeading(live ? "In the app" : "In the Android app")}
      ${live ? "" : emailParagraph("Hayame for Android 2.6 already has it: update with the Android button below. The iPhone app gets it in the coming update; until then, iPhone hosts can use the website.")}
      ${emailSteps(APP_STEPS)}
      ${emailPicture(CAR_LOCATION_IMAGES.hostSteps, "The Location step of the listing form and the map where the host marks the exact spot", "Left: the Location step. Right: move the map until the pin sits on the spot.")}
      ${live && hasCars ? emailParagraph("Prefer a computer? Each Set location link above opens the car on the website.") : ""}
      ${emailParagraph("Questions? Reply to this email or write to us in the app. We are happy to help you place the pin.")}
      ${hasCars && !live ? ctaButton(`${publicSiteUrl}/auth/login?next=${encodeURIComponent("/host/cars")}`, "Open my cars") : ""}
      ${buttons.html}
    </div>`;

  const carLines = params.carsNeedingPin.map((car) => `- ${car.title}: ${carLocationEditUrl(car.id)}`).join("\n");
  const text = [
    live ? "Your car on the map" : "Show renters where your car is",
    "",
    greeting,
    "",
    intro,
    "",
    PRIVACY_LINE,
    "",
    hasCars ? `${why}\n\nStill needs a location:\n${carLines}` : noCars,
    ...(hasCars && !live ? ["", "On the website:", ...WEBSITE_STEPS.map((step, i) => `${i + 1}. ${step}`)] : []),
    "",
    live ? "In the app:" : "In the Android app (Hayame 2.6; the iPhone app gets it in the coming update):",
    ...APP_STEPS.map((step, i) => `${i + 1}. ${step}`),
    "",
    "Questions? Reply to this email or write to us in the app.",
    "",
    buttons.text,
  ].join("\n");

  return { subject: `${appName}: ${subject}`, ...withOfficialFooter(html, text) };
}

/** To renters once the app update is in the App Store: see where a car is kept. */
export function buildCarLocationRenterEmail(params: { fullName?: string | null }) {
  const greetingName = firstNameOf(params.fullName);
  const greeting = greetingName ? `Hi ${greetingName},` : "Hi there,";
  const buttons = appButtons("Update on iPhone", "Update on Android");
  const intro =
    "The new Hayame app is here. Car pages now show a map of the general area where each car is kept, so you can tell how far it is before you book.";
  const steps = [
    "Update the Hayame app with the button for your phone below.",
    "Open any car and scroll down to General area.",
    "The car is kept somewhere inside the circle. Pick a car that is close to you, then book as usual.",
    "Once you have booked, agree the exact pick-up point with the host in the Hayame chat.",
  ];
  const privacy =
    "For the host's safety the map shows an area, never the exact spot or the host's address. Hosts are adding their cars now, so more maps appear every day.";

  const html = `
    <div style="font-family: ${FONT_STACK}; line-height: 1.6; color: ${INK}; font-size: 14px;">
      <h2 style="margin: 0 0 16px; font-size: 20px; font-weight: 600;">See where a car is kept before you book</h2>
      <p style="margin: 0 0 12px;">${greeting}</p>
      ${emailParagraph(intro)}
      ${emailPicture(CAR_LOCATION_IMAGES.renterView, "A car page in the Hayame app with a map circle showing the general area where the car is kept", "The new General area map on a car page")}
      ${emailHeading("How to use it")}
      ${emailSteps(steps)}
      ${emailParagraph(privacy)}
      ${emailParagraph("Using the website? Car pages at hayamegh.com show the same map.")}
      ${buttons.html}
    </div>`;
  const text = [
    "See where a car is kept before you book",
    "",
    greeting,
    "",
    intro,
    "",
    "How to use it:",
    ...steps.map((step, i) => `${i + 1}. ${step}`),
    "",
    privacy,
    "",
    "Using the website? Car pages at hayamegh.com show the same map.",
    "",
    buttons.text,
  ].join("\n");
  return { subject: `${appName}: See where a car is kept before you book`, ...withOfficialFooter(html, text) };
}
