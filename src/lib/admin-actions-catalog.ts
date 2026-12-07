// Human labels and severity for every audited admin action. Severity decides
// the email: only "critical" (money, security, deletions) goes to every admin.
// "important" is highlighted in the audit log; "info" is plain log.
export type AdminSeverity = "info" | "important" | "critical";

export const ACTION_CATALOG: Record<string, { label: string; severity: AdminSeverity }> = {
  "admin.login": { label: "Signed in", severity: "info" },
  "admin.login_failed": { label: "Failed sign-in", severity: "info" },
  "admin.login_blocked": { label: "Sign-in blocked (too many tries)", severity: "critical" },
  "admin.logout": { label: "Signed out", severity: "info" },
  "admin.account_locked": { label: "Admin account locked", severity: "critical" },
  "admin.password_changed": { label: "Changed own password", severity: "important" },
  "admin.password_reset": { label: "Reset an admin's password", severity: "critical" },
  "admin.created": { label: "Created an admin account", severity: "critical" },
  "admin.role_changed": { label: "Changed an admin's role", severity: "critical" },
  "admin.deactivated": { label: "Deactivated an admin", severity: "critical" },
  "admin.reactivated": { label: "Reactivated an admin", severity: "critical" },
  host_id_viewed: { label: "Opened a host ID document", severity: "info" },
  renter_id_viewed: { label: "Opened a renter's verification photo", severity: "info" },
  booking_chat_viewed: { label: "Read the chat on a booking", severity: "info" },
  renter_verification_approved: { label: "Approved a renter verification", severity: "important" },
  renter_verification_rejected: { label: "Rejected a renter verification", severity: "important" },
  listing_edited_by_admin: { label: "Edited a listing as admin", severity: "important" },
  listing_cover_changed: { label: "Chose a listing's cover photo", severity: "info" },
  listing_edited_by_host: { label: "Host edited a live listing", severity: "important" },
  listing_location_set_by_host: { label: "Host set a car's location pin", severity: "info" },
  listing_location_set_by_admin: { label: "Set a car's location pin", severity: "important" },
  "errors.cleared": { label: "Cleared resolved error reports", severity: "important" },
  "audit.exported": { label: "Exported the audit log", severity: "important" },
  "maintenance.enabled": { label: "Turned maintenance mode on", severity: "critical" },
  "maintenance.disabled": { label: "Turned maintenance mode off", severity: "critical" },
  "maintenance.updated": { label: "Edited the maintenance page", severity: "important" },
  "theme.enabled": { label: "Turned a seasonal theme on", severity: "important" },
  "theme.scheduled": { label: "Scheduled a seasonal theme", severity: "important" },
  "theme.disabled": { label: "Turned a seasonal theme off", severity: "important" },
  "theme.updated": { label: "Edited a seasonal theme's wording", severity: "info" },
  platform_settings_updated: { label: "Changed the platform fee", severity: "critical" },
  booking_refunded: { label: "Refunded a booking", severity: "critical" },
  host_payout_recorded: { label: "Paid a host", severity: "critical" },
  host_payout_sent: { label: "Sent a host payout through Paystack", severity: "critical" },
  host_payout_failed: { label: "Marked a host payout as not received", severity: "critical" },
  host_payout_reversed: { label: "Reversed a host payout", severity: "critical" },
  host_payout_confirmed: { label: "Confirmed a host payout as received", severity: "important" },
  host_payout_code_entered: { label: "Entered the Paystack code for a host payout", severity: "critical" },
  host_payout_checked: { label: "Checked a host payout with Paystack", severity: "info" },
  handover_marked_received: { label: "Confirmed for a renter that they have the car", severity: "critical" },
  "accounting.exported": { label: "Exported the accounts", severity: "important" },
  host_payout_account_viewed: { label: "Opened a host's full payout account number", severity: "info" },
  listing_deleted: { label: "Deleted a listing", severity: "critical" },
  listing_bulk_deleted: { label: "Bulk-deleted listings", severity: "critical" },
  listing_approved: { label: "Approved a listing", severity: "important" },
  listing_rejected: { label: "Rejected a listing", severity: "important" },
  host_application_approved: { label: "Approved a host application", severity: "important" },
  host_application_rejected: { label: "Rejected a host application", severity: "important" },
  dispute_status_updated: { label: "Updated a dispute", severity: "important" },
  review_hidden: { label: "Hid a review", severity: "important" },
  review_restored: { label: "Restored a review", severity: "important" },
  announcement_created: { label: "Published an announcement", severity: "important" },
  announcement_archived: { label: "Archived an announcement", severity: "info" },
  push_message_sent: { label: "Sent a push message", severity: "important" },
  user_profile_updated: { label: "Edited a user profile", severity: "important" },
  user_email_confirmed_manually: { label: "Confirmed a user's email by hand", severity: "important" },
  user_email_sent: { label: "Emailed a user", severity: "info" },
};

export function describeAction(action: string) {
  return (
    ACTION_CATALOG[action] ?? {
      label: action.replace(/[._]/g, " ").replace(/^./, (c) => c.toUpperCase()),
      severity: "info" as AdminSeverity,
    }
  );
}
