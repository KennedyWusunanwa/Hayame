import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AdminShell, type ShellNavGroup } from "@/components/admin/admin-shell";
import { getCurrentAdmin } from "@/lib/admin-identity";
import { can, type Permission } from "@/lib/admin-permissions";
import { getMaintenanceSettings } from "@/lib/maintenance";
import { isMaintenanceActive } from "@/lib/maintenance-core";
import { getSeasonalThemeSettings } from "@/lib/seasonal-themes";
import { seasonalThemeStatus } from "@/lib/seasonal-themes-core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { signOutAction } from "@/app/admin/shell-actions";

export const dynamic = "force-dynamic";

// Makes the admin console installable on a phone as its own app.
export const metadata: Metadata = {
  title: "Hayame Admin",
  manifest: "/admin/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Hayame Admin",
    statusBarStyle: "black-translucent",
  },
  icons: { apple: "/apple-touch-icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0A2B54",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

async function pendingApplications() {
  try {
    const db = createSupabaseAdminClient() as any;
    const { count } = await db
      .from("host_applications")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    return count ?? 0;
  } catch {
    return 0;
  }
}

/** Renters waiting for their face photo and licence to be checked. */
async function pendingRenterVerifications() {
  try {
    const db = createSupabaseAdminClient() as any;
    const { count, error } = await db
      .from("renter_verifications")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    if (error) return 0;
    return count ?? 0;
  } catch {
    return 0;
  }
}

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await getCurrentAdmin();
  // Signed out (sign-in screen) or forced to change a temporary password: no navigation.
  if (!admin || admin.mustChangePassword) return <>{children}</>;

  const [pending, pendingVerifications] = can(admin.role, "applications.review")
    ? await Promise.all([pendingApplications(), pendingRenterVerifications()])
    : [0, 0];
  const maintenanceSettings = await getMaintenanceSettings();
  const maintenanceOn = isMaintenanceActive(maintenanceSettings);
  const maintenanceUntil =
    maintenanceOn && maintenanceSettings?.mode === "timed" && maintenanceSettings.endsAt
      ? new Date(maintenanceSettings.endsAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " GMT"
      : null;
  const themeLive = Object.values(await getSeasonalThemeSettings()).some(
    (setting) => seasonalThemeStatus(setting) === "live",
  );
  const allow = (permission: Permission) => can(admin.role, permission);
  const anyOf = (...permissions: Permission[]) => permissions.some(allow);

  const raw: { title: string; items: (ShellNavGroup["items"][number] & { show: boolean })[] }[] = [
    {
      title: "Overview",
      items: [
        { label: "Dashboard", href: "/admin?tab=overview", icon: "overview", show: allow("overview.view") },
        { label: "Bookings", href: "/admin/bookings", icon: "bookings", show: allow("bookings.view") },
      ],
    },
    {
      title: "Operations",
      items: [
        { label: "Renter verification", href: "/admin/verifications", icon: "verifications", badge: pendingVerifications, show: allow("applications.review") },
        { label: "Host applications", href: "/admin?tab=applications", icon: "applications", badge: pending, show: allow("applications.review") },
        { label: "Hosts", href: "/admin?tab=hosts", icon: "hosts", show: allow("hosts.view") },
        { label: "Vehicles", href: "/admin?tab=vehicles", icon: "vehicles", show: allow("vehicles.review") },
        { label: "Users", href: "/admin?tab=users", icon: "users", show: allow("users.view") },
        { label: "Messages", href: "/admin/messages", icon: "messages", show: allow("messages.reply") },
      ],
    },
    {
      title: "Trust & money",
      items: [
        {
          label: "Moderation & finance",
          href: "/admin/platform",
          icon: "controls",
          show: anyOf("vehicles.review", "bookings.refund", "disputes.resolve", "reviews.moderate", "announcements.send", "platform.fee"),
        },
        { label: "Payments", href: "/admin/payments", icon: "payments", show: allow("payments.view") },
        { label: "Accounts & payouts", href: "/admin/accounting", icon: "accounting", show: allow("accounting.view") },
        { label: "Analytics", href: "/admin/analytics", icon: "analytics", show: allow("analytics.view") },
      ],
    },
    {
      title: "Site",
      items: [
        { label: "Maintenance mode", href: "/admin/maintenance", icon: "maintenance", flag: maintenanceOn ? "ON" : undefined, show: allow("maintenance.manage") },
        { label: "Blog", href: "/admin/blog", icon: "blog", show: allow("content.manage") },
        { label: "Seasonal themes", href: "/admin/themes", icon: "themes", flag: themeLive ? "ON" : undefined, show: allow("maintenance.manage") },
        { label: "Car makes & models", href: "/admin/filters", icon: "filters", show: allow("filters.manage") },
        { label: "Error reports", href: "/admin/errors", icon: "errors", show: allow("errors.view") },
      ],
    },
    {
      title: "Admin",
      items: [
        { label: "Team & roles", href: "/admin/team", icon: "team", show: allow("team.manage") },
        { label: "Audit log", href: "/admin/audit", icon: "audit", show: allow("audit.view") },
        { label: "My account", href: "/admin/account", icon: "account", show: true },
      ],
    },
  ];
  const groups: ShellNavGroup[] = raw
    .map((group) => ({
      title: group.title,
      items: group.items
        .filter((item) => item.show)
        .map((item) => ({ label: item.label, href: item.href, icon: item.icon, badge: item.badge, flag: item.flag })),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <AdminShell
      groups={groups}
      user={{ name: admin.name, email: admin.email, role: admin.role }}
      signOutAction={signOutAction}
      maintenance={maintenanceOn ? { until: maintenanceUntil } : null}
    >
      {children}
    </AdminShell>
  );
}
