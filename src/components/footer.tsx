import Link from "next/link";
import Image from "next/image";
import type { ReactNode } from "react";
import {
  Building2,
  Layers,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
  Smartphone,
  type LucideIcon,
} from "lucide-react";
import { siteFlags } from "@/lib/site-flags";
import { AppDownloadButtons } from "@/components/app-download-buttons";
import {
  FACEBOOK_URL,
  INSTAGRAM_URL,
  SNAPCHAT_URL,
  SUPPORT_ADDRESS,
  SUPPORT_EMAIL,
  TIKTOK_URL,
  X_URL,
  YOUTUBE_CHANNEL_URL,
  getSupportEmailHref,
} from "@/lib/support";

type FooterLink = { href: string; label: string };

/**
 * The "Explore" column doubles as internal linking for the SEO landing pages,
 * which otherwise have no route into them from anywhere on the site.
 */
const EXPLORE_LINKS: FooterLink[] = [
  { href: "/explore", label: "Browse all cars" },
  { href: "/rent-a-car-accra", label: "Rent a car in Accra" },
  { href: "/airport-car-rental-accra", label: "Airport car rental" },
  { href: "/suv-rental-ghana", label: "SUV rental" },
  { href: "/cheap-car-rental-ghana", label: "Affordable rentals" },
];

const COMPANY_LINKS: FooterLink[] = [
  { href: "/become-host", label: "Become a host" },
  { href: "/list-your-car-ghana", label: "List your car" },
  { href: "/peer-to-peer-car-rental-ghana", label: "How Hayame works" },
  ...(siteFlags.marketing.pricesPage
    ? [{ href: "/prices", label: "Pricing" }]
    : []),
  ...(siteFlags.marketing.blogPage ? [{ href: "/blog", label: "Blog" }] : []),
  { href: "/download", label: "Download the app" },
  { href: "/contact", label: "Contact us" },
];

const LEGAL_LINKS: FooterLink[] = [
  { href: "/terms", label: "Terms of service" },
  { href: "/privacy", label: "Privacy policy" },
  { href: "/protection", label: "Protection policy" },
  { href: "/security", label: "Security checks" },
  { href: "/cancellation", label: "Cancellation policy" },
  { href: "/contact", label: "Get support" },
];

/** The networks' own marks, drawn here because the icon set no longer ships brand logos. */
const SOCIALS: { label: string; href: string; icon: ReactNode }[] = [
  {
    label: "Instagram",
    href: INSTAGRAM_URL,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" />
      </svg>
    ),
  },
  {
    label: "Facebook",
    href: FACEBOOK_URL,
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M13.5 22v-8h2.7l.4-3.2h-3.1V8.8c0-.9.3-1.6 1.6-1.6h1.7V4.3c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.4H7.5V14h2.7v8h3.3z" />
      </svg>
    ),
  },
  {
    label: "TikTok",
    href: TIKTOK_URL,
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
      </svg>
    ),
  },
  {
    label: "X",
    href: X_URL,
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
      </svg>
    ),
  },
  {
    label: "Snapchat",
    href: SNAPCHAT_URL,
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 2.5c-3 0-5 2.2-5 5.2v2.1l-1.9.7c-.5.2-.5.8 0 1l1.6.7c-.5 1.6-1.7 2.8-3.3 3.4-.5.2-.5.8 0 1 .9.4 1.8.5 2.5.6.2.5.3 1 .9 1 .7 0 1.3-.3 2.1-.1.9.2 1.6 1.4 3.1 1.4s2.2-1.2 3.1-1.4c.8-.2 1.4.1 2.1.1.6 0 .7-.5.9-1 .7-.1 1.6-.2 2.5-.6.5-.2.5-.8 0-1-1.6-.6-2.8-1.8-3.3-3.4l1.6-.7c.5-.2.5-.8 0-1L17 9.8V7.7c0-3-2-5.2-5-5.2z" />
      </svg>
    ),
  },
  {
    label: "YouTube",
    href: YOUTUBE_CHANNEL_URL,
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8zM9.6 15.6V8.4l6.2 3.6-6.2 3.6z" />
      </svg>
    ),
  },
];

function ColumnTitle({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <p className="flex items-center gap-3 text-lg font-semibold !text-white">
      <Icon className="h-6 w-6 shrink-0 text-white/85" strokeWidth={1.6} aria-hidden />
      {children}
    </p>
  );
}

function LinkColumn({ title, icon, links }: { title: string; icon: LucideIcon; links: FooterLink[] }) {
  return (
    <div>
      <ColumnTitle icon={icon}>{title}</ColumnTitle>
      <ul className="mt-4 space-y-2.5">
        {links.map((link) => (
          <li key={`${link.href}-${link.label}`}>
            <Link
              href={link.href}
              className="footer-link text-[15px] !text-white/75 hover:!text-white"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="brand-panel relative isolate overflow-hidden">
      {/* Same texture pair as the auth panel, so the two dark surfaces on the
          site read as one system. */}
      <div
        aria-hidden
        className="brand-dots pointer-events-none absolute inset-0 -z-10"
      />
      <div
        aria-hidden
        className="brand-streaks pointer-events-none absolute inset-0 -z-10 opacity-60"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-32 -top-40 -z-10 h-[22rem] w-[22rem] rounded-full bg-brand/20 blur-3xl"
      />
      {/* Two soft lines of light sweeping across the foot of the panel. */}
      <svg
        aria-hidden
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-64 w-full"
      >
        <defs>
          <linearGradient id="footer-sweep" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#38a8ff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#38a8ff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#38a8ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M0 150 C 320 260, 620 300, 900 250 S 1300 120, 1440 150" fill="none" stroke="url(#footer-sweep)" strokeWidth="1.5" />
        <path d="M0 210 C 380 300, 700 310, 1000 270 S 1320 200, 1440 230" fill="none" stroke="url(#footer-sweep)" strokeWidth="1" opacity="0.6" />
      </svg>

      <div className="mx-auto max-w-6xl px-6">
        {/* Brand, promise and social accounts */}
        <div className="flex flex-col gap-6 border-b border-white/25 py-9 lg:flex-row lg:items-center lg:gap-10">
          <Link href="/" aria-label="Hayame" className="inline-block shrink-0">
            <Image
              src="/logo-white.png"
              alt="Hayame"
              width={1808}
              height={944}
              className="h-14 w-auto object-contain"
            />
          </Link>
          <p className="max-w-sm text-[15px] leading-relaxed !text-white/85 lg:border-l lg:border-white/30 lg:pl-10">
            Ghana&apos;s trusted car sharing network. Rent from verified local
            hosts, or earn from the car in your driveway.
          </p>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center lg:ml-auto lg:border-l lg:border-white/30 lg:pl-10">
            <p className="text-base font-semibold !text-white">Stay connected</p>
            <ul className="flex flex-wrap gap-2 sm:gap-3">
              {SOCIALS.map((social) => (
                <li key={social.label}>
                  <a
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Hayame on ${social.label}`}
                    title={social.label}
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/25 bg-white/[0.06] !text-white transition-all hover:-translate-y-0.5 hover:border-white/50 hover:bg-white/[0.14] [&>svg]:h-5 [&>svg]:w-5"
                  >
                    {social.icon}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Link grid */}
        <div className="grid gap-9 py-10 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.15fr] lg:gap-8">
          <LinkColumn title="Explore" icon={Layers} links={EXPLORE_LINKS} />
          <LinkColumn title="Company" icon={Building2} links={COMPANY_LINKS} />
          <LinkColumn title="Legal" icon={ShieldCheck} links={LEGAL_LINKS} />
          <div>
            <ColumnTitle icon={Smartphone}>Get the app</ColumnTitle>
            <p className="mt-2 pl-9 text-sm !text-white/75">
              Book, rent and manage your cars on the go.
            </p>
            <AppDownloadButtons compact className="mt-5" />
          </div>
        </div>

        {/* Contact */}
        <div className="flex flex-col gap-2 border-t border-white/15 py-5 text-sm sm:flex-row sm:items-center sm:gap-8">
          <p className="flex items-center gap-2">
            <Mail className="h-4 w-4 shrink-0 text-white/50" aria-hidden />
            <a
              href={getSupportEmailHref()}
              className="footer-link !text-white/75 hover:!text-white"
            >
              {SUPPORT_EMAIL}
            </a>
          </p>
          <p className="flex items-center gap-2 !text-white/65">
            <MapPin className="h-4 w-4 shrink-0 text-white/50" aria-hidden />
            {SUPPORT_ADDRESS}
          </p>
        </div>
      </div>

      {/* Bottom bar */}
      <div className="border-t border-white/25">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-6 py-5 text-sm !text-white/75 sm:flex-row sm:items-center sm:justify-between">
          <span>© {year} Hayame. All rights reserved.</span>
          <span className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-5">
            {/* The certificate itself is on TrustedSite's own page; this is a
                plain link to it (their badge images need the paid plan). */}
            <a
              href="https://www.trustedsite.com/verify?host=hayamegh.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 !text-white/90 underline decoration-white/30 underline-offset-4 hover:!text-white hover:decoration-white"
            >
              <ShieldCheck className="h-4 w-4 text-white/70" aria-hidden />
              TrustedSite Certified Secure
              <span className="sr-only"> (opens the certificate in a new tab)</span>
            </a>
            <span className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-white/60" aria-hidden />
              Payments secured by Paystack · Built for Ghanaian roads.
            </span>
          </span>
        </div>
      </div>
    </footer>
  );
}
