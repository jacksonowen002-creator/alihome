import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Star, Verified } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { Adaptive } from "@/components/device";
import { MServiceDetail } from "@/components/mobile/customer/public";
import { DetailActions, Gallery, ListingStats, ProviderRating, ReviewList } from "@/components/site/service-detail";
import { ServiceViewed } from "@/components/service-viewed";
import { PreviousWork } from "@/components/site/previous-work";
import { JsonLd, WebPage } from "@/components/site/web-page";
import { SITE, getProvider, getPublicListing, listings, reviews } from "@/lib/catalog";
import { LIVE } from "@/lib/mode";
import { CatalogSeed } from "@/components/site/catalog-seed";
import { loadLiveService } from "@/lib/live-catalog";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return listings.map((l) => ({ slug: l.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  await loadLiveService(slug);
  const l = getPublicListing(slug);
  if (!l) return {};
  const p = getProvider(l.providerId);
  const title = `${l.title} in ${l.areas.slice(0, 2).join(" & ")}, Lagos · ${p.name}`;
  const rated = l.reviews ? ` rated ${l.rating}/5 from ${l.reviews} reviews` : "";
  const description = `${l.title} by ${p.name}, an ID-verified Alihome provider${rated}. Serving ${l.areas.join(", ")}. Free official quotation, protected payment.`;
  return {
    title,
    description,
    alternates: { canonical: `/services/${l.slug}` },
    openGraph: { type: "website", siteName: "Alihome", locale: "en_NG", title, description, url: `/services/${l.slug}`, images: [{ url: l.image, alt: l.title }] },
    twitter: { title, description, images: [l.image] },
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const { listing: live, answered, all } = await loadLiveService(slug);
  const l = getPublicListing(slug);
  // Couldn't ask the API and nothing is known about this service: the "try again" page, where "not found" would
  // tell visitors and search engines that a real service is gone.
  if (!l && LIVE && !answered) throw new Error("The service catalog could not be loaded");
  if (!l) notFound();
  const p = getProvider(l.providerId);
  const first = p.name.split(" ")[0];
  const url = `${SITE.url}/services/${l.slug}`;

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
                { "@type": "ListItem", position: 2, name: "Cleaning", item: `${SITE.url}/services` },
                { "@type": "ListItem", position: 3, name: l.title, item: url },
              ],
            },
            {
              "@type": "Service",
              "@id": `${url}#service`,
              name: l.title,
              serviceType: "House cleaning",
              description: l.about,
              url,
              image: `${SITE.url}${l.image}`,
              areaServed: l.areas.map((a) => ({ "@type": "Place", name: `${a}, Lagos` })),
              provider: { "@type": "LocalBusiness", name: p.name, image: `${SITE.url}${p.avatar}`, address: { "@type": "PostalAddress", addressLocality: "Lagos", addressCountry: "NG" } },
              // Live mode: ratings come from real reviews loaded in the browser, so none are claimed here.
              ...(LIVE ? {} : { aggregateRating: { "@type": "AggregateRating", ratingValue: l.rating, reviewCount: l.reviews, bestRating: 5 } }),
              review: (LIVE ? [] : reviews).map((r) => ({ "@type": "Review", author: { "@type": "Person", name: r.name }, reviewRating: { "@type": "Rating", ratingValue: 5, bestRating: 5 }, reviewBody: r.text })),
            },
          ],
        }}
      />
      <ServiceViewed slug={l.slug} title={l.title} />
      <CatalogSeed all={all} listing={live}>
      <Adaptive
        mobile={<MServiceDetail slug={l.slug} />}
        desktop={
          <WebPage>
      <div className="wrap" style={{ paddingTop: 24, paddingBottom: 64, display: "flex", flexDirection: "column", gap: 18 }}>
        <nav className="crumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <Ic n="chevronRight" s={14} c="#98A4B5" />
          <Link href="/services">Cleaning</Link>
          <Ic n="chevronRight" s={14} c="#98A4B5" />
          <b aria-current="page">{l.title}</b>
        </nav>

        <Gallery images={l.gallery} total={l.photos} title={l.title} />

        <div style={{ display: "flex", gap: 32, alignItems: "flex-start" }}>
          <article style={{ flex: 1, display: "flex", flexDirection: "column", gap: 20 }}>
            <header>
              <div style={{ display: "flex", gap: 8 }}>
                <span className="badge b-teal">Cleaning</span>
                <span className="badge b-gray">Lagos</span>
              </div>
              <h1 className="wh1" style={{ fontSize: 32, lineHeight: "40px", marginTop: 10 }}>{l.title}</h1>
              <div className="r" style={{ marginTop: 8, fontSize: 14 }}>
                <ListingStats slug={l.slug} />
                <Ic n="pin" s={14} c="#6B7A90" />
                {l.areas.join(", ")}
              </div>
            </header>
            <div style={{ display: "flex", gap: 20 }}>
              <section className="wcard shadow" style={{ flex: 1 }} aria-labelledby="about-h">
                <h2 id="about-h" className="lbl">About this service</h2>
                <p className="p" style={{ fontSize: 14, lineHeight: "22px" }}>{l.about}</p>
              </section>
              {l.includes.length ? (
              <section className="wcard shadow" style={{ flex: 1 }} aria-labelledby="inc-h">
                <h2 id="inc-h" className="lbl">What&apos;s included</h2>
                <ul style={{ listStyle: "none" }}>
                  {l.includes.map((i) => (
                    <li key={i} className="ckl" style={{ fontSize: 14 }}>
                      <Ic n="check" s={18} c="#00A896" w={2.2} />
                      {i}
                    </li>
                  ))}
                </ul>
              </section>
              ) : null}
            </div>
            <PreviousWork slug={l.slug} />
            <ReviewList slug={l.slug} />
          </article>

          <aside className="wcard shadow" style={{ width: 380, flex: "none", display: "flex", flexDirection: "column", gap: 16 }} aria-label={`About ${p.name}`}>
            <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
              <div style={{ position: "relative" }}>
                <Photo src={p.avatar} alt={p.name} className="avs" style={{ width: 64, height: 64 }} sizes="64px" />
                <div style={{ position: "absolute", right: -2, bottom: -2 }}>
                  <Verified s={22} />
                </div>
              </div>
              <div>
                <b style={{ font: "700 18px/24px Plus Jakarta Sans" }}>{p.name}</b>
                <div className="small" style={{ fontSize: 13 }}>ID verified · Since {p.since}</div>
                <div className="r" style={{ marginTop: 4 }}>
                  <Star s={13} />
                  <ProviderRating id={p.id} />· {p.replies}
                </div>
              </div>
            </div>
            <div className="hr" />
            <div className="note t">
              <Ic n="shield" s={18} c="#00A896" />
              <span>No fixed prices. Describe your job and {first} sends an official quotation you can accept or decline.</span>
            </div>
            <DetailActions slug={l.slug} providerId={p.id} first={first} />
            <div className="small" style={{ textAlign: "center" }}>We hold your payment until you confirm the job is done.</div>
          </aside>
        </div>
      </div>
          </WebPage>
        }
      />
      </CatalogSeed>
    </>
  );
}
