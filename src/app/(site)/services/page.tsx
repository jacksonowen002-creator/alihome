import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { MServices } from "@/components/mobile/customer/public";
import { ServicesBrowser } from "@/components/site/services-browser";
import { JsonLd, WebPage } from "@/components/site/web-page";
import { SITE, getProvider, listings } from "@/lib/catalog";
import { CatalogSeed } from "@/components/site/catalog-seed";
import { loadLiveService } from "@/lib/live-catalog";

/** Rendered per request so filters/query from the URL are in the server HTML (crawlable). */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cleaning services in Lagos · Verified cleaners, free quotes",
  description:
    "Compare ID-verified cleaners in Lekki, Ikoyi, Victoria Island, Ikeja, Yaba and Surulere. Home, deep and office cleaning with free official quotations and protected payments.",
  alternates: { canonical: "/services" },
  openGraph: {
    type: "website",
    siteName: "Alihome",
    locale: "en_NG",
    url: "/services",
    title: "Cleaning services in Lagos · Verified cleaners, free quotes",
    description: "Compare ID-verified cleaners across Lagos. Free official quotations, protected payments.",
    images: [{ url: "/design/banner_cleaner.jpg", alt: "An Alihome cleaner at work" }],
  },
};

export default async function Page() {
  const { all } = await loadLiveService();
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
                { "@type": "ListItem", position: 2, name: "Cleaning services in Lagos", item: `${SITE.url}/services` },
              ],
            },
            {
              "@type": "ItemList",
              name: "Cleaning services in Lagos",
              itemListElement: listings.filter((l) => !l.hidden).map((l, i) => ({
                "@type": "ListItem",
                position: i + 1,
                url: `${SITE.url}/services/${l.slug}`,
                name: `${l.title} by ${getProvider(l.providerId).name}`,
              })),
            },
          ],
        }}
      />
      <CatalogSeed all={all}>
        <Suspense>
          <Adaptive
            mobile={<MServices />}
            desktop={
              <WebPage>
                <ServicesBrowser />
              </WebPage>
            }
          />
        </Suspense>
      </CatalogSeed>
    </>
  );
}
