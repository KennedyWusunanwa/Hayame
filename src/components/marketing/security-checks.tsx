import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { TrustLogo } from "@/components/marketing/trust-logo";
import { SECURITY_CHECKS, STANDARDS } from "@/lib/security-checks";

const label = "text-[13px] font-semibold uppercase tracking-[0.14em] text-white/70";

/**
 * The wall along the foot of the navy trust band: the logos of the companies
 * that have checked the site from outside, in one white ink, and the
 * standards the platforms under Hayame are audited against. What each one
 * means is on /security.
 */
export function SecurityChecks() {
  return (
    <div className="mx-auto max-w-6xl px-6 pb-16 sm:pb-20 lg:pb-24">
      <div className="space-y-10 border-white/15 lg:border-t lg:pt-9">
        <div>
          <p className={label}>Independently checked</p>
          <ul className="mt-6 flex flex-wrap items-center gap-x-10 gap-y-7 text-white/85 lg:justify-between">
            {SECURITY_CHECKS.map((check) => (
              <li key={check.logo} className="flex">
                <TrustLogo name={check.logo} size={32} />
              </li>
            ))}
            <li className="flex">
              <TrustLogo name="paystack" size={32} />
            </li>
          </ul>
        </div>
        <div>
          <p className={label}>Built on platforms audited to</p>
          <ul className="mt-5 flex flex-wrap items-baseline gap-x-10 gap-y-3 text-white/85">
            {STANDARDS.map((standard) => (
              <li
                key={standard.name}
                className="text-[1.4rem] font-black leading-none tracking-tight"
              >
                {standard.name}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <Link
        href="/security"
        className="mt-9 inline-flex items-center gap-1.5 text-[15px] font-semibold !text-white underline decoration-white/40 underline-offset-4 hover:decoration-white"
      >
        What each one means
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
