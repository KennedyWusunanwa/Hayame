import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminNotice } from "@/components/admin/admin-notice";
import { PendingSubmitButton } from "@/components/admin/pending-submit-button";
import {
  PageHeader,
  Panel,
  dangerButtonClass,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/admin/admin-ui";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAction } from "@/lib/admin-audit";
import {
  GREETING_MAX,
  MESSAGE_MAX,
  SEASONAL_THEMES,
  defaultSeasonalSetting,
  findSeasonalTheme,
  parseSeasonalThemeForm,
  seasonalThemeStatus,
  toGmtInput,
  type SeasonalThemeSetting,
  type SeasonalThemeStatus,
} from "@/lib/seasonal-themes-core";
import {
  getSeasonalThemeSettings,
  saveSeasonalThemeSettings,
} from "@/lib/seasonal-themes";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

function formatGmt(iso: string) {
  return (
    new Date(iso).toLocaleString("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }) + " GMT"
  );
}

async function saveThemeAction(formData: FormData) {
  "use server";
  const actor = await requireAdmin("maintenance.manage");
  const key = String(formData.get("theme") ?? "");
  const definition = findSeasonalTheme(key);
  if (!definition) redirect("/admin/themes?error=Unknown%20theme");

  const fail = (message: string) =>
    redirect(`/admin/themes?error=${encodeURIComponent(message)}`);

  const settings = await getSeasonalThemeSettings({ fresh: true });
  const current = settings[key] ?? defaultSeasonalSetting(definition);
  const parsed = parseSeasonalThemeForm(formData, definition, current);
  if (!parsed.ok) return fail(parsed.error);

  const setting: SeasonalThemeSetting = {
    ...parsed.setting,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.email,
  };
  try {
    await saveSeasonalThemeSettings({ ...settings, [key]: setting });
  } catch (error) {
    return fail(
      error instanceof Error ? error.message : "Could not save the theme.",
    );
  }

  const window =
    parsed.intent === "schedule" && setting.startsAt && setting.endsAt
      ? ` from ${formatGmt(setting.startsAt)} to ${formatGmt(setting.endsAt)}`
      : parsed.intent === "on"
        ? setting.endsAt
          ? ` until ${formatGmt(setting.endsAt)}`
          : " with no end time"
        : "";
  await logAdminAction({
    action:
      parsed.intent === "on"
        ? "theme.enabled"
        : parsed.intent === "schedule"
          ? "theme.scheduled"
          : parsed.intent === "off"
            ? "theme.disabled"
            : "theme.updated",
    summary:
      parsed.intent === "on"
        ? `${actor.name} turned the ${definition.name} theme ON${window}`
        : parsed.intent === "schedule"
          ? `${actor.name} scheduled the ${definition.name} theme${window}`
          : parsed.intent === "off"
            ? `${actor.name} turned the ${definition.name} theme OFF`
            : `${actor.name} edited the ${definition.name} theme wording`,
    targetType: "site",
    metadata: {
      theme: key,
      starts_at: setting.startsAt ?? "none",
      ends_at: setting.endsAt ?? "none",
    },
    actor,
  });
  redirect(`/admin/themes?notice=${parsed.intent}&theme=${key}`);
}

const NOTICES: Record<
  string,
  (name: string) => { title: string; description: string }
> = {
  on: (name) => ({
    title: `${name} theme is on`,
    description:
      "The website and the apps pick it up within a few minutes. Apps show the themed splash screen from their next launch.",
  }),
  schedule: (name) => ({
    title: `${name} theme is scheduled`,
    description:
      "It switches itself on and off at the times you set. Nothing changes until then.",
  }),
  off: (name) => ({
    title: `${name} theme is off`,
    description:
      "The website and the apps go back to the normal look within a few minutes.",
  }),
  save: (name) => ({
    title: `${name} wording saved`,
    description: "Status unchanged.",
  }),
};

const STATUS_META: Record<
  SeasonalThemeStatus,
  { label: string; className: string }
> = {
  off: { label: "Off", className: "bg-gray-100 text-gray-700" },
  live: { label: "Live now", className: "bg-emerald-100 text-emerald-800" },
  scheduled: { label: "Scheduled", className: "bg-amber-100 text-amber-900" },
  ended: { label: "Ended", className: "bg-gray-100 text-gray-700" },
};

function statusLine(
  status: SeasonalThemeStatus,
  setting: SeasonalThemeSetting,
) {
  if (status === "live") {
    return setting.endsAt
      ? `Showing now. Turns itself off on ${formatGmt(setting.endsAt)}.`
      : "Showing now. Stays on until you turn it off here.";
  }
  if (status === "scheduled" && setting.startsAt) {
    return `Turns on by itself on ${formatGmt(setting.startsAt)}${
      setting.endsAt ? ` and off on ${formatGmt(setting.endsAt)}` : ""
    }.`;
  }
  if (status === "ended" && setting.endsAt) {
    return `Finished on ${formatGmt(setting.endsAt)}. Nobody sees it now.`;
  }
  return "Nobody sees it. Turn it on now, or give it a start and end time.";
}

export default async function AdminThemesPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; theme?: string; error?: string }>;
}) {
  await requireAdmin("maintenance.manage");
  const params = await searchParams;
  const settings = await getSeasonalThemeSettings({ fresh: true });
  const now = new Date();
  const noticeTheme = params.theme ? findSeasonalTheme(params.theme) : null;
  const notice =
    params.notice && noticeTheme && NOTICES[params.notice]
      ? NOTICES[params.notice](noticeTheme.name)
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin · Site"
        title="Seasonal themes"
        description="Dress the website and both apps for a season. Every theme is off until you turn it on here or give it a timer. Buttons, prices and bookings are never affected."
      />

      <div className="space-y-3">
        {notice ? (
          <AdminNotice
            tone="success"
            title={notice.title}
            description={notice.description}
          />
        ) : null}
        {params.error ? (
          <AdminNotice
            tone="error"
            title="Couldn't save"
            description={params.error}
          />
        ) : null}
      </div>

      {SEASONAL_THEMES.map((definition) => {
        const setting =
          settings[definition.key] ?? defaultSeasonalSetting(definition);
        const status = seasonalThemeStatus(setting, now);
        const meta = STATUS_META[status];
        const suggested = definition.suggestedWindow(now);
        const running = status === "live" || status === "scheduled";
        return (
          <Panel
            key={definition.key}
            title={definition.name}
            description={definition.description}
            actions={
              <span
                className={cn(
                  "inline-flex rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide",
                  meta.className,
                )}
              >
                {meta.label}
              </span>
            }
          >
            <p className="text-sm font-semibold text-[#0A2B54]">
              {statusLine(status, setting)}
            </p>

            <form action={saveThemeAction} className="mt-5 space-y-5">
              <input type="hidden" name="theme" value={definition.key} />

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-sm font-semibold text-gray-700">
                    Starts (Ghana time)
                  </span>
                  <input
                    type="datetime-local"
                    name="starts_at"
                    defaultValue={toGmtInput(
                      setting.startsAt ?? suggested.startsAt,
                    )}
                    className={inputClass}
                  />
                  <span className="block text-xs text-gray-500">
                    Used by Schedule. Turn on now ignores it.
                  </span>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-semibold text-gray-700">
                    Ends (Ghana time)
                  </span>
                  <input
                    type="datetime-local"
                    name="ends_at"
                    defaultValue={toGmtInput(
                      setting.endsAt &&
                        Date.parse(setting.endsAt) > now.getTime()
                        ? setting.endsAt
                        : suggested.endsAt,
                    )}
                    className={inputClass}
                  />
                  <span className="block text-xs text-gray-500">
                    The timer: the theme turns itself off at this time. Clear it
                    to keep the theme on until you turn it off.
                  </span>
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-sm font-semibold text-gray-700">
                    {definition.specialDay
                      ? "Greeting for the season"
                      : "Greeting"}
                  </span>
                  <input
                    name="greeting"
                    defaultValue={setting.greeting}
                    maxLength={GREETING_MAX}
                    className={inputClass}
                  />
                  <span className="block text-xs text-gray-500">
                    On the app splash screen, the greeting card and the website
                    strip.
                  </span>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-semibold text-gray-700">
                    Message
                  </span>
                  <input
                    name="message"
                    defaultValue={setting.message}
                    maxLength={MESSAGE_MAX}
                    className={inputClass}
                  />
                  <span className="block text-xs text-gray-500">
                    The line under the greeting.
                  </span>
                </label>
              </div>

              {definition.specialDay ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1.5">
                    <span className="text-sm font-semibold text-gray-700">
                      Greeting on {definition.specialDay.label}
                    </span>
                    <input
                      name="day_greeting"
                      defaultValue={setting.dayGreeting}
                      maxLength={GREETING_MAX}
                      className={inputClass}
                    />
                    <span className="block text-xs text-gray-500">
                      Replaces the greeting above on that day only, Ghana time.
                    </span>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-sm font-semibold text-gray-700">
                      Message on {definition.specialDay.label}
                    </span>
                    <input
                      name="day_message"
                      defaultValue={setting.dayMessage}
                      maxLength={MESSAGE_MAX}
                      className={inputClass}
                    />
                  </label>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                <PendingSubmitButton
                  name="intent"
                  value="on"
                  className={primaryButtonClass}
                  pendingLabel="Turning on"
                >
                  Turn on now
                </PendingSubmitButton>
                <PendingSubmitButton
                  name="intent"
                  value="schedule"
                  className={secondaryButtonClass}
                  pendingLabel="Scheduling"
                >
                  Schedule for these times
                </PendingSubmitButton>
                <PendingSubmitButton
                  name="intent"
                  value="save"
                  className={secondaryButtonClass}
                  pendingLabel="Saving"
                >
                  Save wording only
                </PendingSubmitButton>
                {running ? (
                  <PendingSubmitButton
                    name="intent"
                    value="off"
                    className={dangerButtonClass}
                    pendingLabel="Turning off"
                  >
                    Turn off
                  </PendingSubmitButton>
                ) : null}
                <Link
                  href={`/?season=${definition.key}`}
                  target="_blank"
                  className="ml-auto text-sm font-semibold text-brand hover:underline"
                >
                  Preview on the website
                </Link>
              </div>
            </form>

            {setting.updatedAt ? (
              <p className="mt-4 text-xs text-gray-500">
                Last changed {formatGmt(setting.updatedAt)}
                {setting.updatedBy ? ` by ${setting.updatedBy}` : ""}.
              </p>
            ) : null}
          </Panel>
        );
      })}

      <p className="text-xs text-gray-500">
        The preview link shows the look only in your own browser; visitors see
        nothing until a theme is live. In the apps the theme needs the next app
        update; older versions stay plain. People can switch decorations off for
        themselves in the app settings.
      </p>
    </div>
  );
}
