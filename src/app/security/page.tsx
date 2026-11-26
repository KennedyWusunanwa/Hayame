import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { Palm } from "@/components/marketing/home-art";
import { TrustLogo } from "@/components/marketing/trust-logo";
import {
  CHECKED_ON,
  PAYSTACK_COMPLIANCE_URL,
  SECURITY_CHECKS,
  STANDARDS,
  loadScorifyaScore,
} from "@/lib/security-checks";
import { getSupportEmailHref } from "@/lib/support";

export const metadata: Metadata = {
  title: "Security | Hayame",
  description:
    "Hayame has been checked by independent security companies. See each result in plain words, with a link to the report: TrustedSite, ImmuniWeb, Scorifya, FortifyNet and Paystack.",
  alternates: { canonical: "/security" },
};

/** Below this, "stronger than most websites" would no longer be a fair thing to say. */
const MIN_SCORIFYA_SCORE = 85;

const outLink =
  "inline-flex items-center gap-1 text-[15px] font-semibold underline underline-offset-4";

const ownWork = [
  {
    title: "Every page is encrypted.",
    text: "Hayame only loads over a secure connection, so what you type cannot be read on its way to us.",
  },
  {
    title: "Everyone is verified.",
    text: "Hosts and their cars are checked before a listing goes live. Renters are checked before a first booking.",
  },
  {
    title: "You see the price first.",
    text: "The full cost of a trip is shown before you pay. Nothing is added afterwards.",
  },
];

export default async function SecurityPage() {
  const liveScore = await loadScorifyaScore();
  // Scorifya's row quotes a live number beside the words "stronger than most".
  // If the score ever falls, the row is left out until the wording is reviewed.
  const checks = SECURITY_CHECKS.filter(
    (check) => check.logo !== "scorifya" || liveScore === null || liveScore >= MIN_SCORIFYA_SCORE,
  );

  return (
    <>
      {/* What this page is. */}
      <section className="relative isolate overflow-hidden bg-[#0A2B54]">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-20 bg-[radial-gradient(ellipse_60%_80%_at_70%_70%,#14509A_0%,#0A2B54_55%,#06182E_100%)]"
        />
        <div aria-hidden="true" className="road-marks -z-10 text-white/[0.04]" />
        {/* The splash screen's palms, standing behind the vehicles. */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 600"
          preserveAspectRatio="xMaxYMax slice"
          className="absolute inset-0 -z-10 hidden h-full w-full text-[#4DB3FF]/[0.13] lg:block"
        >
          <Palm x={690} y={270} scale={1.15} sway={false} />
          <Palm x={1130} y={190} scale={1.45} flip sway={false} />
        </svg>

        <div className="mx-auto grid max-w-6xl items-end gap-10 px-6 pb-14 pt-14 sm:pt-20 lg:grid-cols-[1fr_1fr] lg:gap-6 lg:pb-20 lg:pt-24">
          <div>
            <h1 className="display text-[clamp(2.5rem,6.4vw,4.25rem)] text-white">
              <span className="block">Don&rsquo;t take</span>
              <span className="block text-[#5DB9F8]">our word for it.</span>
            </h1>
            <p className="mt-6 max-w-md text-[17px] leading-relaxed text-white/85">
              We asked independent security companies to check Hayame, and we
              publish what they find. Here is each result in plain words, with a
              link so you can read the report yourself.
            </p>
            <p className="mt-5 text-sm text-white/70">Results as of {CHECKED_ON}.</p>
          </div>
          <div aria-hidden="true" className="relative mx-auto h-[220px] w-full max-w-[520px] sm:h-[280px] lg:h-[300px]">
            <Image
              src="/home/hayame-bus.png"
              alt=""
              width={1200}
              height={699}
              sizes="(min-width: 1024px) 420px, 70vw"
              className="absolute bottom-[10%] right-0 h-auto w-[78%] drop-shadow-[0_22px_18px_rgba(3,12,26,0.45)]"
            />
            <Image
              src="/home/hayame-car.png"
              alt=""
              width={1188}
              height={798}
              sizes="(min-width: 1024px) 300px, 50vw"
              className="absolute bottom-0 left-0 h-auto w-[56%] drop-shadow-[0_20px_16px_rgba(3,12,26,0.45)]"
            />
          </div>
        </div>
      </section>

      {/* The four checks. */}
      <section className="relative isolate overflow-hidden bg-[#F2F6FA]">
        <div aria-hidden="true" className="road-marks -z-10 text-[#E9F0F8]" />
        <Reveal className="mx-auto max-w-6xl px-6 py-16 sm:py-20 lg:py-24">
          <h2 className="display text-[clamp(2.25rem,5.2vw,3.5rem)] text-[#0A2B54]">
            <span className="block">Checked by</span>
            <span className="block text-brand">outsiders.</span>
          </h2>

          <ul className="mt-10 divide-y divide-[#0A2B54]/15 border-y border-[#0A2B54]/15">
            {checks.map((check) => {
              const isScore = check.logo === "scorifya";
              const result = isScore && liveScore !== null ? String(liveScore) : check.result;
              return (
                <li
                  key={check.logo}
                  className="grid gap-x-10 gap-y-5 py-9 text-[#0A2B54] lg:grid-cols-[230px_230px_1fr] lg:items-center"
                >
                  <TrustLogo name={check.logo} size={38} />
                  <p className="leading-none">
                    <span className="display block text-[2.75rem] text-brand">{result}</span>
                    {check.resultNote ? (
                      <span className="mt-1 block text-sm font-semibold text-[#0A2B54]/70">
                        {check.resultNote}
                      </span>
                    ) : null}
                  </p>
                  <div>
                    <h3 className="text-[1.35rem] font-bold tracking-tight">{check.title}</h3>
                    <p className="mt-1.5 max-w-xl text-[15px] leading-relaxed text-[#0A2B54]/80">
                      {check.text}
                    </p>
                    <a
                      href={check.link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${outLink} mt-3 !text-[#0B67B0] decoration-[#0B67B0]/40 hover:decoration-[#0B67B0]`}
                    >
                      {check.link.label}
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only"> from {check.name} (opens in a new tab)</span>
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        </Reveal>
      </section>

      {/* Payments. */}
      <section className="relative isolate overflow-hidden bg-[#0E6DBA]">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_70%_80%_at_70%_40%,#1279C8_0%,#0E6DBA_55%,#0B5FA3_100%)]"
        />
        <div aria-hidden="true" className="road-marks -z-10 text-white/[0.055]" />
        <Reveal className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-16 sm:py-20 lg:grid-cols-[1fr_1fr] lg:gap-20 lg:py-24">
          <h2 className="display text-[clamp(2.25rem,5.2vw,3.5rem)] text-white">
            <span className="block">We never see</span>
            <span className="block text-[#BFE4FF]">your card.</span>
          </h2>
          <div className="text-white">
            <TrustLogo name="paystack" size={52} />
            <p className="mt-6 max-w-md text-[17px] leading-relaxed text-white">
              When you pay, your card or Mobile Money details go straight to
              Paystack, not to us. Paystack is certified to PCI DSS Level 1,
              the card industry&rsquo;s highest level of security, and to ISO
              27001.
            </p>
            <a
              href={PAYSTACK_COMPLIANCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`${outLink} mt-5 !text-white decoration-white/40 hover:decoration-white`}
            >
              Paystack&rsquo;s certificates
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </Reveal>
      </section>

      {/* The standards under the platform. */}
      <section className="relative isolate overflow-hidden bg-[#0A2B54]">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-20 bg-[radial-gradient(ellipse_60%_80%_at_22%_40%,#123D73_0%,#0A2B54_55%,#06182E_100%)]"
        />
        <div aria-hidden="true" className="road-marks -z-10 text-white/[0.04]" />
        <Reveal className="mx-auto grid max-w-6xl gap-12 px-6 py-16 sm:py-20 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20 lg:py-24">
          <div>
            <h2 className="display text-[clamp(2.25rem,5.2vw,3.5rem)] text-white">
              <span className="block">Built on</span>
              <span className="block text-[#5DB9F8]">world standards.</span>
            </h2>
            <p className="mt-5 max-w-sm text-base leading-relaxed text-white/80">
              Hayame runs on platforms that are independently audited against
              the standards global banks rely on. The certificates are theirs;
              the protection covers your payments and your data on Hayame.
            </p>
          </div>
          <ul className="divide-y divide-white/15 border-y border-white/15">
            {STANDARDS.map((standard) => (
              <li key={standard.name} className="py-6 sm:py-7">
                <h3 className="display text-[2rem] text-white sm:text-[2.4rem]">{standard.name}</h3>
                <p className="mt-2 text-[15px] font-semibold text-[#5DB9F8]">{standard.short}</p>
                <p className="mt-1.5 max-w-md text-[15px] leading-relaxed text-white/75">
                  {standard.text}
                </p>
              </li>
            ))}
          </ul>
        </Reveal>
      </section>

      {/* What Hayame does itself. */}
      <section className="relative isolate overflow-hidden bg-[#F2F6FA]">
        <div aria-hidden="true" className="road-marks -z-10 text-[#E9F0F8]" />
        <Reveal className="mx-auto max-w-6xl px-6 py-16 sm:py-20 lg:py-24">
          <h2 className="display text-[clamp(2.25rem,5.2vw,3.5rem)] text-[#0A2B54]">
            <span className="block">And what</span>
            <span className="block text-brand">we do ourselves.</span>
          </h2>
          <ul className="mt-10 grid gap-x-12 gap-y-8 text-[#0A2B54] md:grid-cols-3">
            {ownWork.map((item) => (
              <li key={item.title} className="border-t border-[#0A2B54]/15 pt-6">
                <h3 className="text-[1.35rem] font-bold tracking-tight">{item.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-[#0A2B54]/80">{item.text}</p>
              </li>
            ))}
          </ul>
          <div className="mt-12 flex flex-wrap items-center gap-x-8 gap-y-4">
            <Link
              href="/explore"
              className="inline-flex h-12 items-center gap-2 rounded-2xl bg-[#0A2B54] px-6 text-[15px] font-semibold !text-white transition-colors hover:bg-[#0B67B0]"
            >
              Browse cars
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/protection"
              className={`${outLink} !text-[#0B67B0] decoration-[#0B67B0]/40 hover:decoration-[#0B67B0]`}
            >
              How protection works
            </Link>
            <a
              href={getSupportEmailHref()}
              className={`${outLink} !text-[#0B67B0] decoration-[#0B67B0]/40 hover:decoration-[#0B67B0]`}
            >
              Report a security problem
            </a>
          </div>
        </Reveal>
      </section>
    </>
  );
}
