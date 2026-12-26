import type { Metadata } from "next";
import { Adaptive } from "@/components/device";
import { GoToDashboard } from "@/components/go-to-dashboard";
import { MHome } from "@/components/mobile/customer/public";
import { Landing } from "@/components/site/landing";
import { JsonLd, WebPage } from "@/components/site/web-page";
import { SITE, listings } from "@/lib/catalog";
import { CatalogSeed } from "@/components/site/catalog-seed";
import { loadLiveService } from "@/lib/live-catalog";

export const metadata: Metadata = {
  title: { absolute: "Alihome · Trusted home cleaners in Lagos | Free quotes, protected payments" },
  alternates: { canonical: "/" },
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
              "@type": "Organization",
              "@id": `${SITE.url}/#org`,
              name: SITE.name,
              url: SITE.url,
              logo: `${SITE.url}/brand/icon-512.png`,
              areaServed: { "@type": "City", name: "Lagos" },
            },
            {
              "@type": "WebSite",
              "@id": `${SITE.url}/#website`,
              url: SITE.url,
              name: SITE.name,
              publisher: { "@id": `${SITE.url}/#org` },
              potentialAction: {
                "@type": "SearchAction",
                target: `${SITE.url}/services?q={search_term_string}`,
                "query-input": "required name=search_term_string",
              },
            },
            {
              "@type": "ItemList",
              name: "Popular cleaning services in Lagos",
              itemListElement: listings.filter((l) => !l.hidden).map((l, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE.url}/services/${l.slug}`, name: l.title })),
            },
          ],
        }}
      />
      <GoToDashboard />
      <CatalogSeed all={all}>
        <Adaptive
          mobile={<MHome />}
          desktop={
            <WebPage footer>
              <Landing />
            </WebPage>
          }
        />
      </CatalogSeed>
    </>
  );
}
