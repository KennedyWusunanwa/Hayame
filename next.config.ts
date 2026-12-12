import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Content-Security-Policy: the full list of places a page may load from.
 * Anything not listed is refused by the browser, which is what stops an
 * injected script from running or sending data away.
 *
 * Adding a new outside service (a script, an embed, an image host, an API
 * called from the browser) means adding its host here, or it will be blocked.
 *
 * 'unsafe-inline' for scripts stays because Next.js starts every page with
 * small inline scripts; removing it needs a per-request nonce, which would
 * switch off the page caching the public pages rely on.
 */
const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'self'",
  // Paystack's pay window, TrustedSite's badge, Google Maps.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://js.paystack.co https://checkout.paystack.com https://cdn.ywxi.net https://www.trustedsite.com https://maps.googleapis.com https://maps.gstatic.com`,
  "style-src 'self' 'unsafe-inline' https://paystack.com https://*.paystack.com https://*.paystack.co https://fonts.googleapis.com",
  // Car photos (Supabase storage), stock photos, video thumbnails, trust badges, map tiles.
  "img-src 'self' data: blob: https://*.supabase.co https://images.unsplash.com https://images.pexels.com https://img.youtube.com https://i.ytimg.com https://cdn.ywxi.net https://*.trustedsite.com https://fortifynet.com https://www.scorifya.com https://*.paystack.co https://*.paystack.com https://maps.googleapis.com https://maps.gstatic.com https://*.googleapis.com https://*.gstatic.com https://*.ggpht.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "media-src 'self' blob: https://*.supabase.co",
  // Supabase (data, sign-in, live messages), Paystack, TrustedSite's settings file, Google Maps.
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.paystack.co https://*.paystack.co https://*.paystack.com https://cdn.ywxi.net https://*.trustedsite.com https://s3-us-west-2.amazonaws.com https://maps.googleapis.com https://*.googleapis.com https://maps.gstatic.com${isDev ? " ws://localhost:* http://localhost:*" : ""}`,
  "frame-src 'self' https://checkout.paystack.com https://*.paystack.co https://*.paystack.com https://www.trustedsite.com https://www.youtube.com https://www.youtube-nocookie.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  // Other sites may not show Hayame inside a frame (stops click-jacking).
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  // Browsers must trust the declared file type, never guess it.
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The camera is used for renter verification and location for nearby cars;
  // nothing on the site needs the microphone.
  {
    key: "Permissions-Policy",
    value: "camera=(self), geolocation=(self), microphone=(), browsing-topics=(), interest-cohort=()",
  },
  // Pop-ups we open (the pay window, sign-in) keep working; other sites that
  // open Hayame get no handle on the page.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const nextConfig: NextConfig = {
  // Do not announce the framework in a response header.
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async redirects() {
    // The old generated preview images; links already shared still get a picture.
    return [
      { source: "/opengraph-image", destination: "/og/hayame-stand-2026-12.jpg", permanent: true },
      { source: "/twitter-image", destination: "/og/hayame-stand-2026-12.jpg", permanent: true },
    ];
  },
  images: {
    // Serve AVIF first (≈20-30% smaller than WebP), then WebP fallback.
    formats: ["image/avif", "image/webp"],
    // Optimized images are content-addressed and immutable — cache them hard.
    minimumCacheTTL: 2592000, // 30 days
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "images.pexels.com",
      },
      {
        protocol: "https",
        hostname: "osvjxsbsuixfsgadzxzo.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "https",
        hostname: "osvjxsbsuixfsgadzxzo.supabase.co",
        pathname: "/storage/v1/render/image/public/**",
      },
    ],
  },
};

export default nextConfig;
