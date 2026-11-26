import { ShieldCheck } from "lucide-react";

const HOST = "www.hayamegh.com";
const SCORIFYA_BADGE = `https://www.scorifya.com/badge/${HOST}.svg`;
const SCORIFYA_REPORT = `https://www.scorifya.com/scan/${HOST}`;
const TRUSTEDSITE_CERTIFICATE = "https://www.trustedsite.com/verify?host=hayamegh.com";
/** Below this the badge would argue against us, so it is not shown. */
const MIN_SCORE_TO_SHOW = 85;

type Badge = { score: number; label: string; dataUri: string };

/**
 * Scorifya's live score badge for the site, fetched on the server about once
 * an hour. It is served from our own page as an image (no request from the
 * visitor's browser to Scorifya) and only when the score is good.
 */
async function loadScorifyaBadge(): Promise<Badge | null> {
  try {
    const response = await fetch(SCORIFYA_BADGE, { next: { revalidate: 3600 } });
    if (!response.ok) return null;
    const svg = await response.text();
    if (!svg.includes("<svg") || svg.length > 20000) return null;
    const label = svg.match(/aria-label="([^"]+)"/)?.[1] ?? "";
    const score = Number(label.match(/score (\d{1,3}) out of 100/)?.[1]);
    if (!Number.isFinite(score) || score < MIN_SCORE_TO_SHOW) return null;
    return {
      score,
      label,
      dataUri: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
    };
  } catch {
    return null;
  }
}

/** Independent checks of the site, shown on the navy trust band. */
export async function SecurityChecks() {
  const scorifya = await loadScorifyaBadge();

  return (
    <div className="mt-9 border-t border-white/15 pt-6">
      <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-white/70">
        Independently checked
      </p>
      <ul className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
        <li>
          <a
            href={TRUSTEDSITE_CERTIFICATE}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-[15px] font-semibold !text-white underline decoration-white/40 underline-offset-4 hover:decoration-white"
          >
            <ShieldCheck className="h-4 w-4 text-white/80" aria-hidden="true" />
            TrustedSite Certified Secure
            <span className="sr-only"> (opens the certificate in a new tab)</span>
          </a>
        </li>
        {scorifya ? (
          <li>
            <a
              href={SCORIFYA_REPORT}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {/* A fetched SVG shown as an image: nothing inside it can run. */}
              <img
                src={scorifya.dataUri}
                alt={`${scorifya.label} (opens the report in a new tab)`}
                width={200}
                height={40}
                className="h-10 w-[200px]"
              />
            </a>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
