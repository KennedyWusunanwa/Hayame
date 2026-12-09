import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/api/", "/auth/", "/dashboard", "/host/", "/messages", "/verify", "/maintenance"],
      },
    ],
    sitemap: "https://www.hayamegh.com/sitemap.xml",
    host: "https://www.hayamegh.com",
  };
}
