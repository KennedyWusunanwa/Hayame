import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { SecurityChecks } from "@/components/marketing/security-checks";

const promises = [
  {
    title: "Every host is approved.",
    text: "We check each owner and each car before a listing goes live.",
  },
  {
    title: "Every renter is verified.",
    text: "A selfie and a driver's licence are checked before the first booking.",
  },
  {
    title: "Every payment is protected.",
    text: "You see the full price up front and pay through Paystack with Mobile Money, card or bank transfer.",
  },
];

/** Trust, said plainly, in place of counters: who is checked and how you pay. */
export function TrustBand() {
  return (
    <section className="relative isolate overflow-hidden bg-[#0A2B54]">
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-20 bg-[radial-gradient(ellipse_60%_80%_at_22%_40%,#123D73_0%,#0A2B54_55%,#06182E_100%)]"
      />
      {/* Accra, blended into the field on the right. */}
      <div
        aria-hidden="true"
        className="absolute inset-y-0 right-0 -z-10 hidden w-[58%] opacity-[0.22] mix-blend-luminosity [mask-image:linear-gradient(to_right,transparent_0%,black_60%)] md:block"
      >
        <Image
          src="/hero.png"
          alt=""
          fill
          sizes="58vw"
          className="object-cover"
        />
      </div>
      <div aria-hidden="true" className="road-marks -z-10 text-white/[0.04]" />

      <Reveal className="mx-auto grid max-w-6xl gap-12 px-6 pb-12 pt-16 sm:pb-14 sm:pt-20 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20 lg:pb-16 lg:pt-24">
        <div>
          <h2 className="display text-[clamp(2.25rem,5.2vw,3.5rem)] text-white">
            <span className="block">Verified on</span>
            <span className="block text-[#5DB9F8]">both sides.</span>
          </h2>
          <p className="mt-5 max-w-sm text-base leading-relaxed text-white/80">
            Hayame is a marketplace of real owners and real drivers. Both are
            checked before a single trip happens.
          </p>
          <Link
            href="/protection"
            className="mt-7 inline-flex items-center gap-1.5 text-[15px] font-semibold !text-white underline decoration-white/40 underline-offset-4 hover:decoration-white"
          >
            How protection works
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <ul className="divide-y divide-white/15 border-y border-white/15">
          {promises.map((item) => (
            <li key={item.title} className="py-6 sm:py-7">
              <h3 className="text-[1.35rem] font-bold tracking-tight text-white sm:text-2xl">
                {item.title}
              </h3>
              <p className="mt-1.5 max-w-md text-[15px] leading-relaxed text-white/75">
                {item.text}
              </p>
            </li>
          ))}
        </ul>
      </Reveal>
      <Reveal>
        <SecurityChecks />
      </Reveal>
    </section>
  );
}
