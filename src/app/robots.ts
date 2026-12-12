import type { MetadataRoute } from "next";

const PRIVATE = ["/admin", "/api/", "/auth/", "/dashboard", "/host/", "/messages", "/verify", "/maintenance"];

// The 3D illustrations on the home page (car, bus, road marks) are decoration.
// Google picked the 3D car as Hayame's search thumbnail; keeping them out of
// Google Images leaves the real photo (og/hayame-stand-*.jpg) as its choice.
const DECORATION = ["/home/", "/_next/image?url=%2Fhome%2F"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      // A crawler follows only its own group, so this one repeats the private paths.
      { userAgent: "Googlebot-Image", allow: "/", disallow: [...PRIVATE, ...DECORATION] },
    ],
    sitemap: "https://www.hayamegh.com/sitemap.xml",
    host: "https://www.hayamegh.com",
  };
}
