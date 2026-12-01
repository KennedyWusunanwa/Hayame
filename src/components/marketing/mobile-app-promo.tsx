import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AppDownloadButtons } from "@/components/app-download-buttons";
import { FadeImage } from "@/components/ui/fade-image";
import { Reveal } from "@/components/ui/reveal";

export function MobileAppPromo() {
  return (
    <section className="relative isolate overflow-hidden border-y border-sky-100 bg-[radial-gradient(circle_at_12%_15%,rgba(125,211,252,0.34),transparent_29%),radial-gradient(circle_at_88%_82%,rgba(14,134,212,0.14),transparent_32%),linear-gradient(135deg,#eff8ff_0%,#f8fbff_48%,#e8f5ff_100%)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-28 bottom-0 -z-10 h-80 w-80 rounded-full bg-white/90 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 -z-10 h-72 w-72 rounded-full bg-sky-300/25 blur-3xl"
      />

      <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-14 sm:py-[4.5rem] lg:grid-cols-[0.9fr_1.1fr] lg:gap-16 lg:py-20">
        <Reveal
          delay={80}
          className="relative mx-auto flex w-full max-w-[460px] flex-col items-center pt-2 lg:order-2"
        >
          <div
            aria-hidden="true"
            className="absolute bottom-1 left-1/2 h-24 w-[78%] -translate-x-1/2 rounded-full bg-sky-950/20 blur-3xl"
          />
          {/* Two phones stand at the back; the opened iPhone Duo lies in front of them. */}
          <div className="relative z-10 flex w-full items-start justify-center">
            <div className="relative w-[40%] -rotate-[5deg] translate-x-3">
              <div className="overflow-hidden rounded-[1.7rem] border-[5px] border-[#031628] bg-[#031628] shadow-2xl sm:rounded-[2rem]">
                <FadeImage
                  src="/download-app/home-iphone.webp"
                  alt="Hayame home screen on iPhone, with nearby cars"
                  width={720}
                  height={1565}
                  sizes="(max-width: 639px) 40vw, 190px"
                  className="h-auto w-full rounded-[1.35rem]"
                />
              </div>
              <span className="absolute -left-3 top-12 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-[#06223a] shadow-lg sm:text-xs">
                iPhone
              </span>
            </div>
            <div className="relative w-[40%] translate-y-4 rotate-[5deg] -translate-x-3">
              <div className="overflow-hidden rounded-[1.7rem] border-[5px] border-[#031628] bg-[#031628] shadow-2xl sm:rounded-[2rem]">
                <FadeImage
                  src="/download-app/home-android.webp"
                  alt="Hayame home screen on Android, with nearby cars"
                  width={720}
                  height={1600}
                  sizes="(max-width: 639px) 40vw, 190px"
                  className="h-auto w-full rounded-[1.35rem]"
                />
              </div>
              <span className="absolute -right-3 top-16 rounded-full bg-brand px-2.5 py-1 text-[10px] font-bold text-white shadow-lg sm:text-xs">
                Android
              </span>
            </div>
          </div>
          <div className="relative z-20 -mt-[30%] w-[94%]">
            <div className="relative overflow-hidden rounded-[1.4rem] border-[5px] border-[#031628] bg-[#031628] shadow-2xl sm:rounded-[1.7rem]">
              <FadeImage
                src="/download-app/home-duo-open.webp"
                alt="Hayame on the opened iPhone Duo: the car on one side, the booking on the other"
                width={1200}
                height={844}
                sizes="(max-width: 639px) 88vw, 430px"
                className="h-auto w-full rounded-[1.1rem]"
              />
              {/* the fold */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/2 w-6 -translate-x-1/2 bg-gradient-to-r from-transparent via-[#031628]/10 to-transparent"
              />
            </div>
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#06223a] px-2.5 py-1 text-[10px] font-bold text-white shadow-lg sm:text-xs">
              iPhone Duo
            </span>
          </div>
        </Reveal>

        <Reveal className="lg:order-1">
          <h2 className="display text-[clamp(2.25rem,5.2vw,3.5rem)] text-[#0A2B54]">
            <span className="block">Take Hayame</span>
            <span className="block text-brand">with you.</span>
          </h2>
          <p className="mt-5 max-w-sm text-base leading-relaxed text-[#0A2B54]/80">
            Find nearby cars, book securely and keep every trip at your
            fingertips on iPhone, iPhone Duo and Android.
          </p>
          <AppDownloadButtons tone="light" className="mt-7" />
          <Link
            href="/download"
            className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold !text-brand hover:!text-[#06223a]"
          >
            See the app experience
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Reveal>
      </div>
    </section>
  );
}
