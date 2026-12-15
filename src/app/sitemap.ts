import type { MetadataRoute } from "next";
import { SITE, listings } from "@/lib/catalog";
import { LEGAL } from "@/lib/legal";
import { loadLiveCatalog } from "@/lib/live-catalog";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await loadLiveCatalog();
  const now = new Date();
  return [
    { url: SITE.url, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${SITE.url}/services`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    ...listings.filter((l) => !l.hidden).map((l) => ({ url: `${SITE.url}/services/${l.slug}`, lastModified: now, changeFrequency: "weekly" as const, priority: 0.8 })),
    { url: `${SITE.url}/become-a-provider`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    ...[...LEGAL.map((l) => l.slug), "support"].map((s) => ({ url: `${SITE.url}/${s}`, lastModified: now, changeFrequency: "yearly" as const, priority: 0.3 })),
    { url: `${SITE.url}/welcome`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];
}
