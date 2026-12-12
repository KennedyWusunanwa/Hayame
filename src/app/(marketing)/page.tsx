import type { Metadata } from "next";
import { FeaturedCars } from "@/components/marketing/featured-cars";
import { Hero } from "@/components/marketing/hero";
import { HostEarnings } from "@/components/marketing/host-earnings";
import { HowItWorks } from "@/components/marketing/how-it-works";
import { HowToVideos } from "@/components/marketing/how-to-videos";
import { MobileAppRedirect } from "@/components/marketing/mobile-app-redirect";
import { MobileAppPromo } from "@/components/marketing/mobile-app-promo";
import { TrustBand } from "@/components/marketing/trust-band";
import {
  FACEBOOK_URL,
  INSTAGRAM_URL,
  IOS_APP_STORE_URL,
  SNAPCHAT_URL,
  SUPPORT_ADDRESS,
  SUPPORT_EMAIL,
  TIKTOK_URL,
  X_URL,
  YOUTUBE_CHANNEL_URL,
} from "@/lib/support";

const SITE = "https://www.hayamegh.com";

/**
 * What Hayame is, for search engines and assistants (schema.org). Every value
 * here is also shown to visitors somewhere on the site; nothing is claimed in
 * this block that a person could not read on the page.
 */
const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE}/#organization`,
      name: "Hayame",
      url: SITE,
      logo: `${SITE}/logo.png`,
      image: `${SITE}/og/hayame-stand-2026-12.jpg`,
      email: SUPPORT_EMAIL,
      description:
        "A car rental marketplace for Ghana. Rent a car by the day from verified hosts, or earn from the car you own.",
      address: {
        "@type": "PostalAddress",
        streetAddress: SUPPORT_ADDRESS,
        addressLocality: "Accra",
        addressCountry: "GH",
      },
      areaServed: { "@type": "Country", name: "Ghana" },
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: SUPPORT_EMAIL,
        areaServed: "GH",
        availableLanguage: "English",
      },
      sameAs: [INSTAGRAM_URL, FACEBOOK_URL, TIKTOK_URL, X_URL, SNAPCHAT_URL, YOUTUBE_CHANNEL_URL, IOS_APP_STORE_URL],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE}/#website`,
      url: SITE,
      name: "Hayame",
      inLanguage: "en",
      publisher: { "@id": `${SITE}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${SITE}/explore?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "WebPage",
      "@id": `${SITE}/#webpage`,
      url: SITE,
      name: "Car Rental in Ghana | Self-Drive & Car Sharing | Hayame",
      isPartOf: { "@id": `${SITE}/#website` },
      about: { "@id": `${SITE}/#organization` },
      primaryImageOfPage: {
        "@type": "ImageObject",
        url: `${SITE}/og/hayame-stand-2026-12.jpg`,
        width: 1200,
        height: 630,
        caption: "A white SUV with a HAYAME number plate beside the Hayame banner",
      },
    },
    {
      "@type": "AutoRental",
      "@id": `${SITE}/#rental`,
      name: "Hayame",
      url: SITE,
      image: `${SITE}/og/hayame-stand-2026-12.jpg`,
      parentOrganization: { "@id": `${SITE}/#organization` },
      address: {
        "@type": "PostalAddress",
        streetAddress: SUPPORT_ADDRESS,
        addressLocality: "Accra",
        addressCountry: "GH",
      },
      areaServed: { "@type": "Country", name: "Ghana" },
      currenciesAccepted: "GHS",
      paymentAccepted: "Mobile Money, card, bank transfer",
    },
  ],
};

export const metadata: Metadata = { alternates: { canonical: "/" } };

export const revalidate = 300;

/**
 * The home page, in the Hayame design language (social/STYLE.md): calm fields
 * of paper, blue and navy, one large two-tone headline per section, and the
 * blue Hayame car on its road.
 */
export default function MarketingHome() {
  return (
    <div className="bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <MobileAppRedirect />
      <Hero />
      <FeaturedCars />
      <HowItWorks />
      <TrustBand />
      <HostEarnings />
      <MobileAppPromo />
      <HowToVideos />
    </div>
  );
}
