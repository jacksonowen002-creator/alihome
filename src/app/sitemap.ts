import type { MetadataRoute } from "next";
import { SITE, listings } from "@/lib/catalog";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: SITE.url, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${SITE.url}/services`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    ...listings.map((l) => ({ url: `${SITE.url}/services/${l.slug}`, lastModified: now, changeFrequency: "weekly" as const, priority: 0.8 })),
    { url: `${SITE.url}/become-a-provider`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE.url}/welcome`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];
}
