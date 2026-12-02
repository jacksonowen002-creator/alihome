import type { MetadataRoute } from "next";
import { SITE } from "@/lib/catalog";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/provider", "/messages", "/bookings", "/checkout", "/account", "/quote", "/demo", "/help", "/notifications", "/offline"],
      },
    ],
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
