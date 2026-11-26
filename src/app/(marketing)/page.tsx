import { FeaturedCars } from "@/components/marketing/featured-cars";
import { Hero } from "@/components/marketing/hero";
import { HostEarnings } from "@/components/marketing/host-earnings";
import { HowItWorks } from "@/components/marketing/how-it-works";
import { HowToVideos } from "@/components/marketing/how-to-videos";
import { MobileAppRedirect } from "@/components/marketing/mobile-app-redirect";
import { MobileAppPromo } from "@/components/marketing/mobile-app-promo";
import { TrustBand } from "@/components/marketing/trust-band";

export const revalidate = 300;

/**
 * The home page, in the Hayame design language (social/STYLE.md): calm fields
 * of paper, blue and navy, one large two-tone headline per section, and the
 * blue Hayame car on its road.
 */
export default function MarketingHome() {
  return (
    <div className="bg-white">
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
