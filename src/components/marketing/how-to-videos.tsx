import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { YOUTUBE_CHANNEL_URL } from "@/lib/support";

const videos = [
  {
    id: "how-to-rent",
    audience: "For renters",
    title: "How to rent a car",
    description:
      "Search, pick your dates, see every charge up front and pay with Mobile Money, card or bank transfer.",
    src: "/videos/how-to-rent.mp4",
    poster: "/videos/how-to-rent.jpg",
    length: "1 min 11 s",
    href: "/explore",
    cta: "Find a car",
  },
  {
    id: "how-to-host",
    audience: "For car owners",
    title: "How to earn with your car",
    description:
      "Apply, add your car, set your own price, approve the renters you want and get paid to Mobile Money or your bank.",
    src: "/videos/how-to-host.mp4",
    poster: "/videos/how-to-host.jpg",
    length: "1 min 7 s",
    href: "/list-your-car-ghana",
    cta: "List your car",
  },
];

/** Two short walk-throughs, one for renters and one for hosts. */
export function HowToVideos() {
  return (
    <section id="how-to-videos" className="scroll-mt-24 bg-white">
      <Reveal className="mx-auto max-w-6xl px-6 py-16 sm:py-20 lg:py-24">
        <div>
          <h2 className="display text-[clamp(2.25rem,5.2vw,3.5rem)] text-[#0A2B54]">
            <span className="block">See it in</span>
            <span className="block text-brand">about a minute.</span>
          </h2>
          <p className="mt-5 max-w-sm text-base leading-relaxed text-[#0A2B54]/80">
            Two short videos: one if you need a car, one if you own one.
          </p>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {videos.map((video) => (
            <article
              key={video.id}
              id={video.id}
              className="flex scroll-mt-24 flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-soft"
            >
              {/* preload="none": the video is only downloaded when someone presses play. */}
              <video
                controls
                playsInline
                preload="none"
                poster={video.poster}
                className="aspect-video w-full bg-[#0A2B54]"
                aria-label={`${video.title} on Hayame, video, ${video.length}`}
              >
                <source src={video.src} type="video/mp4" />
              </video>
              <div className="flex flex-1 flex-col gap-2 p-6">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand">
                  {video.audience} · {video.length}
                </p>
                <h3 className="text-lg font-semibold text-foreground">
                  {video.title}
                </h3>
                <p className="text-sm text-gray-700">{video.description}</p>
                <Link
                  href={video.href}
                  className="mt-auto inline-flex items-center gap-1 pt-2 text-sm font-semibold text-brand hover:underline"
                >
                  {video.cta}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </article>
          ))}
        </div>
        <p className="mt-6 text-center text-sm text-gray-700">
          More videos on{" "}
          <a
            href={YOUTUBE_CHANNEL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-brand hover:underline"
          >
            our YouTube channel
          </a>
          .
        </p>
      </Reveal>
    </section>
  );
}
