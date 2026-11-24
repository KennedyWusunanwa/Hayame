// Pure seasonal-theme logic. No server-only imports, so the API route, the
// admin page, the website decorations (client) and tests can all share it.
//
// A theme is a look the website and both apps put on for a season: Christmas
// first, more to follow. Each one is OFF until an admin turns it on or gives
// it a start and end time in /admin/themes. To add a theme: add an entry to
// SEASONAL_THEMES here, then teach each client how to draw that key (the apps
// ignore keys they do not know, so an old build simply stays plain).

export type SeasonalThemeDefinition = {
  key: string;
  name: string;
  /** One line for the admin page: what people will see. */
  description: string;
  defaultGreeting: string;
  defaultMessage: string;
  /**
   * A day inside the season with a greeting of its own, shown only on that
   * date in Ghana (GMT): Christmas Day for the Christmas theme. On every other
   * day the theme shows its everyday greeting.
   */
  specialDay?: {
    /** 0 = January. */
    month: number;
    day: number;
    label: string;
    defaultGreeting: string;
    defaultMessage: string;
  };
  /** Suggested run for the season that is coming up, as GMT instants. */
  suggestedWindow: (now: Date) => { startsAt: string; endsAt: string };
};

export const SEASONAL_THEMES: SeasonalThemeDefinition[] = [
  {
    key: "christmas",
    name: "Christmas",
    description:
      'Falling snow, a string of lights and a holiday greeting on the website and in both apps, plus a snowy splash screen in the apps. "Merry Christmas" shows on Christmas Day only.',
    defaultGreeting: "Season's greetings",
    defaultMessage: "Wishing you a joyful season from all of us at Hayame.",
    specialDay: {
      month: 11,
      day: 25,
      label: "Christmas Day (25 December)",
      defaultGreeting: "Merry Christmas",
      defaultMessage: "Wishing you a merry Christmas from all of us at Hayame.",
    },
    suggestedWindow: (now) => {
      // 1 December to the morning of 27 December; next year's once this one has passed.
      const year =
        now.getTime() >= Date.UTC(now.getUTCFullYear(), 11, 27)
          ? now.getUTCFullYear() + 1
          : now.getUTCFullYear();
      return {
        startsAt: new Date(Date.UTC(year, 11, 1)).toISOString(),
        endsAt: new Date(Date.UTC(year, 11, 27)).toISOString(),
      };
    },
  },
];

export type SeasonalThemeSetting = {
  enabled: boolean;
  /** ISO instant. null = on from the moment it was enabled. */
  startsAt: string | null;
  /** ISO instant. null = stays on until an admin turns it off. */
  endsAt: string | null;
  /** Shown every day of the season except the special day. */
  greeting: string;
  message: string;
  /** Shown on the special day only (Christmas Day); empty without one. */
  dayGreeting: string;
  dayMessage: string;
  updatedAt: string | null;
  updatedBy: string | null;
};

export type SeasonalThemeSettings = Record<string, SeasonalThemeSetting>;

/** What the website and the apps receive from /api/mobile/theme. */
export type PublicSeasonalTheme = {
  key: string;
  name: string;
  greeting: string;
  message: string;
  starts_at: string | null;
  ends_at: string | null;
};

export type SeasonalThemeStatus = "off" | "live" | "scheduled" | "ended";
export type SeasonalThemeIntent = "on" | "schedule" | "off" | "save";

export const GREETING_MAX = 40;
export const MESSAGE_MAX = 120;

export function findSeasonalTheme(key: string) {
  return SEASONAL_THEMES.find((theme) => theme.key === key) ?? null;
}

export function defaultSeasonalSetting(
  definition: SeasonalThemeDefinition,
): SeasonalThemeSetting {
  return {
    enabled: false,
    startsAt: null,
    endsAt: null,
    greeting: definition.defaultGreeting,
    message: definition.defaultMessage,
    dayGreeting: definition.specialDay?.defaultGreeting ?? "",
    dayMessage: definition.specialDay?.defaultMessage ?? "",
    updatedAt: null,
    updatedBy: null,
  };
}

function isoOrNull(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

function cleanText(value: unknown, fallback: string, max: number) {
  const text =
    typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return (text || fallback).slice(0, max);
}

/** Reads whatever is stored, tolerating missing or damaged entries. */
export function normalizeSeasonalSettings(raw: unknown): SeasonalThemeSettings {
  const stored =
    raw && typeof raw === "object" && "themes" in raw
      ? ((raw as { themes?: unknown }).themes as
          | Record<string, unknown>
          | undefined)
      : undefined;
  const settings: SeasonalThemeSettings = {};
  for (const definition of SEASONAL_THEMES) {
    const entry = (stored?.[definition.key] ?? {}) as Record<string, unknown>;
    const day = definition.specialDay;
    // Saved before the special day existed: "Merry Christmas" was the one
    // greeting. It now belongs to Christmas Day; the season gets its default.
    const legacy =
      day &&
      entry.dayGreeting === undefined &&
      entry.greeting === day.defaultGreeting;
    settings[definition.key] = {
      enabled: entry.enabled === true,
      startsAt: isoOrNull(entry.startsAt),
      endsAt: isoOrNull(entry.endsAt),
      greeting: cleanText(
        legacy ? "" : entry.greeting,
        definition.defaultGreeting,
        GREETING_MAX,
      ),
      message: cleanText(
        legacy ? "" : entry.message,
        definition.defaultMessage,
        MESSAGE_MAX,
      ),
      dayGreeting: day
        ? cleanText(entry.dayGreeting, day.defaultGreeting, GREETING_MAX)
        : "",
      dayMessage: day
        ? cleanText(entry.dayMessage, day.defaultMessage, MESSAGE_MAX)
        : "",
      updatedAt: isoOrNull(entry.updatedAt),
      updatedBy: typeof entry.updatedBy === "string" ? entry.updatedBy : null,
    };
  }
  return settings;
}

export function seasonalThemeStatus(
  setting: Pick<SeasonalThemeSetting, "enabled" | "startsAt" | "endsAt">,
  now: Date = new Date(),
): SeasonalThemeStatus {
  if (!setting.enabled) return "off";
  const time = now.getTime();
  if (setting.endsAt && time >= Date.parse(setting.endsAt)) return "ended";
  if (setting.startsAt && time < Date.parse(setting.startsAt))
    return "scheduled";
  return "live";
}

/** Whether `now` falls on the theme's special day, in Ghana time (GMT). */
export function isSpecialDay(
  definition: SeasonalThemeDefinition,
  now: Date = new Date(),
) {
  const day = definition.specialDay;
  return Boolean(
    day && now.getUTCMonth() === day.month && now.getUTCDate() === day.day,
  );
}

/** Themes that are on now or still to come: live ones first, then by start. */
export function publicSeasonalThemes(
  settings: SeasonalThemeSettings,
  now: Date = new Date(),
): PublicSeasonalTheme[] {
  return SEASONAL_THEMES.flatMap((definition) => {
    const setting = settings[definition.key];
    if (!setting) return [];
    const status = seasonalThemeStatus(setting, now);
    if (status !== "live" && status !== "scheduled") return [];
    return [
      {
        status,
        theme: {
          key: definition.key,
          name: definition.name,
          greeting: isSpecialDay(definition, now)
            ? setting.dayGreeting
            : setting.greeting,
          message: isSpecialDay(definition, now)
            ? setting.dayMessage
            : setting.message,
          starts_at: setting.startsAt,
          ends_at: setting.endsAt,
        },
      },
    ];
  })
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === "live" ? -1 : 1;
      return (
        Date.parse(a.theme.starts_at ?? "1970-01-01") -
        Date.parse(b.theme.starts_at ?? "1970-01-01")
      );
    })
    .map((entry) => entry.theme);
}

/** The theme a client should wear right now, out of a /api/mobile/theme list. */
export function activePublicTheme(
  themes: PublicSeasonalTheme[],
  now: Date = new Date(),
  knownKeys: string[] = SEASONAL_THEMES.map((theme) => theme.key),
): PublicSeasonalTheme | null {
  const time = now.getTime();
  return (
    themes.find(
      (theme) =>
        knownKeys.includes(theme.key) &&
        (!theme.starts_at || time >= Date.parse(theme.starts_at)) &&
        (!theme.ends_at || time < Date.parse(theme.ends_at)),
    ) ?? null
  );
}

/** "2026-12-01T00:00" from a datetime-local input, read as Ghana time (GMT). */
export function parseGmtInput(value: FormDataEntryValue | null): string | null {
  const text = typeof value === "string" ? value.trim() : "";
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(text);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(
    Number,
  ) as unknown as number[];
  const time = Date.UTC(year, month - 1, day, hour, minute);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** The value a datetime-local input needs to show a GMT instant. */
export function toGmtInput(iso: string | null) {
  return iso ? new Date(iso).toISOString().slice(0, 16) : "";
}

export function parseSeasonalThemeForm(
  formData: FormData,
  definition: SeasonalThemeDefinition,
  current: SeasonalThemeSetting,
  now: Date = new Date(),
):
  | { ok: true; intent: SeasonalThemeIntent; setting: SeasonalThemeSetting }
  | { ok: false; error: string } {
  const intentValue = String(formData.get("intent") ?? "save");
  const intent: SeasonalThemeIntent =
    intentValue === "on" || intentValue === "schedule" || intentValue === "off"
      ? intentValue
      : "save";
  const greeting = cleanText(
    formData.get("greeting"),
    definition.defaultGreeting,
    GREETING_MAX,
  );
  const message = cleanText(
    formData.get("message"),
    definition.defaultMessage,
    MESSAGE_MAX,
  );
  const startsAt = parseGmtInput(formData.get("starts_at"));
  const endsAt = parseGmtInput(formData.get("ends_at"));
  const day = definition.specialDay;
  const dayGreeting = day
    ? cleanText(formData.get("day_greeting"), day.defaultGreeting, GREETING_MAX)
    : "";
  const dayMessage = day
    ? cleanText(formData.get("day_message"), day.defaultMessage, MESSAGE_MAX)
    : "";
  const base = { ...current, greeting, message, dayGreeting, dayMessage };

  if (intent === "save") return { ok: true, intent, setting: base };
  if (intent === "off") {
    return { ok: true, intent, setting: { ...base, enabled: false } };
  }
  if (endsAt && Date.parse(endsAt) <= now.getTime()) {
    return {
      ok: false,
      error: "The end time has already passed. Pick a later one.",
    };
  }
  if (intent === "on") {
    // On straight away; the end time, if any, is the timer that turns it off.
    return {
      ok: true,
      intent,
      setting: { ...base, enabled: true, startsAt: null, endsAt },
    };
  }
  if (!startsAt || !endsAt) {
    return {
      ok: false,
      error: "A schedule needs both a start and an end time.",
    };
  }
  if (Date.parse(endsAt) <= Date.parse(startsAt)) {
    return { ok: false, error: "The end time must be after the start time." };
  }
  return {
    ok: true,
    intent,
    setting: { ...base, enabled: true, startsAt, endsAt },
  };
}
