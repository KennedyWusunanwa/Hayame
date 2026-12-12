import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/navbar";
import { AndroidAppNudge } from "@/components/android-app-nudge";
import { Footer } from "@/components/footer";
import { SiteChrome } from "@/components/site-chrome";
import { NavigationLoader } from "@/components/navigation-loader";
import { PageTransition } from "@/components/page-transition";
import { MessagingProvider } from "@/components/messages/messaging-provider";
import { ConsentBanner } from "@/components/consent-banner";
import { SeasonalDecor } from "@/components/seasonal/seasonal-decor";
import { socialImageAlt } from "@/components/seo/social-preview-image";
import { resolveSiteUrl } from "@/lib/site-url";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteUrl = resolveSiteUrl();

const metadataBase = siteUrl ? new URL(siteUrl) : undefined;
// A real photo at a dated address: change the file name whenever the picture changes,
// so Google, WhatsApp and Facebook fetch it again instead of reusing a cached one.
const socialImage = "/og/hayame-stand-2026-12.jpg";
const twitterSocialImage = socialImage;

export const metadata: Metadata = {
  metadataBase,
  title: "Car Rental in Ghana | Self-Drive & Car Sharing | Hayame",
  description:
    "Rent a car in Ghana from verified local hosts. Compare cars, book online and pay securely with Mobile Money or card. Or earn from the car you own.",
  manifest: "/site.webmanifest",
  // Safari on iPhone/iPad shows Apple's "Get" banner for the App Store app (Smart App Banner).
  itunes: { appId: "6760410961" },
  openGraph: {
    title: "Car Rental in Ghana | Self-Drive & Car Sharing | Hayame",
    description:
      "Rent trusted cars in Ghana with airport pickup, verified hosts, and flexible bookings.",
    url: "/",
    siteName: "Hayame",
    type: "website",
    images: [
      {
        url: socialImage,
        width: 1200,
        height: 630,
        alt: socialImageAlt,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Car Rental in Ghana | Self-Drive & Car Sharing | Hayame",
    description:
      "Rent trusted cars in Ghana with airport pickup, verified hosts, and flexible bookings.",
    images: [
      {
        url: twitterSocialImage,
        width: 1200,
        height: 630,
        alt: socialImageAlt,
      },
    ],
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-96x96.png", sizes: "96x96", type: "image/png" },
    ],
    shortcut: [{ url: "/favicon.ico" }],
    apple: [
      {
        url: "/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // The site is designed in one light scheme; saying so stops browsers from
  // guessing and keeps form controls light for visitors in dark mode.
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        <noscript>
          <style>{`.reveal { opacity: 1 !important; transform: none !important; }`}</style>
        </noscript>
        {/* For visitors who ask their device for less motion: no entrance, scroll
            or looping animation anywhere. Inline so it applies before any stylesheet. */}
        <style>{`@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; } }`}</style>
        <MessagingProvider>
          <div className="flex min-h-screen flex-col">
            <SiteChrome>
              <AndroidAppNudge />
              <Navbar />
              <SeasonalDecor />
            </SiteChrome>
            <Suspense fallback={null}>
              <NavigationLoader />
            </Suspense>
            <main className="flex-1">
              <PageTransition>{children}</PageTransition>
            </main>
            <SiteChrome>
              <Footer />
            </SiteChrome>
          </div>
          <ConsentBanner />
        </MessagingProvider>
        {/* TrustedSite trust badge, on every page. Kept as the exact tag TrustedSite
            gives so their installation check finds it in the page HTML. */}
        <script type="text/javascript" src="https://cdn.ywxi.net/js/1.js" async />
      </body>
    </html>
  );
}
