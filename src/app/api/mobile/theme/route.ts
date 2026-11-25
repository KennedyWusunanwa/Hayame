import { NextResponse } from "next/server";
import { publicSeasonalThemes } from "@/lib/seasonal-themes-core";
import { getSeasonalThemeSettings } from "@/lib/seasonal-themes";

export const dynamic = "force-dynamic";

/**
 * The seasonal themes that are on now or scheduled, for the website and both
 * apps. Public and never cached, so an admin's switch shows on the next page
 * load. Never fails (an error reads as "no theme"), because decorations must
 * not break anything.
 */
export async function GET() {
  const now = new Date();
  let themes: ReturnType<typeof publicSeasonalThemes> = [];
  try {
    themes = publicSeasonalThemes(
      await getSeasonalThemeSettings({ fresh: true }),
      now,
    );
  } catch {
    themes = [];
  }
  return NextResponse.json(
    { data: { server_time: now.toISOString(), themes } },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
