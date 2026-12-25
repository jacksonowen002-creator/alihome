"use client";

import Link from "next/link";
import { rate } from "@/lib/data/view";
import { Ic } from "@/components/design/ic";
import { Star, Verified } from "@/components/design/glyphs";
import { Photo } from "@/components/design/photo";
import { HeroBanner } from "@/components/site/hero-banner";
import { LandingCategories } from "@/components/site/landing-categories";
import { RegisteredBusiness } from "@/components/site/registered-business";
import { offers, steps } from "@/lib/catalog";
import { usePopular, useTopProviders } from "@/lib/live";
import { LIVE } from "@/lib/mode";

const H2 = { font: "800 26px/34px Plus Jakarta Sans", letterSpacing: "-.02em" } as const;

function SectionHead({ id, title, href }: { id: string; title: string; href: string }) {
  return (
    <div className="sh" style={{ marginBottom: 20 }}>
      <h2 id={id} style={H2}>
        {title}
      </h2>
      <Link href={href} style={{ fontSize: 14, font: "600 14px/18px Plus Jakarta Sans", color: "#00A896" }}>
        See all →
      </Link>
    </div>
  );
}

/** Landing, design frame 01 (1440 × 2794). Also the backdrop for the location picker (frame 03). */
export function Landing() {
  const popular = usePopular();
  const topProviders = useTopProviders();
  return (
    <>
      <HeroBanner />
      <div className="wrap" style={{ paddingTop: 32 }}><RegisteredBusiness /></div>

      <section className="wrap" style={{ paddingTop: 56 }} aria-labelledby="cat-h">
        <SectionHead id="cat-h" title="Service categories" href="/services" />
        <LandingCategories />
      </section>

      {/* Live: no promotions yet, and these sample services are not on the real catalog. */}
      {LIVE ? null : <section className="wrap" style={{ paddingTop: 64 }} aria-labelledby="offers-h">
        <SectionHead id="offers-h" title="Featured services" href="/services" />
        <div style={{ display: "flex", gap: 24 }}>
          {offers.map((o) => (
            <article key={o.title} className="ocard shadow" style={{ width: "auto", flex: 1 }}>
              <Photo src={o.image} alt={o.title} className="oph" style={{ height: 180 }} sizes="384px">
                <span className="tag t-offer">
                  <Ic n="sparkles" s={12} c="#0B1F3A" />
                  Featured
                </span>
              </Photo>
              <div className="obody">
                <div>
                  <h3 className="ct" style={{ fontSize: 17 }}>
                    {o.title}
                  </h3>
                  <p className="cs" style={{ fontSize: 13 }}>
                    {o.sub}
                  </p>
                </div>
                <Link href={`/quote?service=${o.slug}`} className="btn p" style={{ height: 42 }}>
                  Request a quote
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>}

      <section className="wrap" style={{ paddingTop: 64 }} aria-labelledby="pop-h">
        <SectionHead id="pop-h" title="Popular services in Lagos" href="/services" />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 24 }}>
          {popular.map((p) => (
            <article key={p.title} className="scard shadow">
              <Link href={`/services/${p.slug}`} aria-label={`${p.title}, rated ${p.rating}`}>
                <Photo src={p.image} alt={p.title} className="sph" style={{ height: 170 }} sizes="282px">
                  <span className="tag t-ver shadow">
                    <Verified s={14} />
                    Verified
                  </span>
                </Photo>
              </Link>
              <div className="sbody" style={{ padding: 16 }}>
                <div className="info">
                  <h3 className="ct" style={{ fontSize: 16 }}>
                    <Link href={`/services/${p.slug}`}>{p.title}</Link>
                  </h3>
                  <div className="r">
                    <Star s={14} />
                    <b>{rate(p.rating)}</b>({p.reviews} reviews)
                  </div>
                  <div className="r">
                    <Ic n="pin" s={14} c="#6B7A90" />
                    {p.areas}
                  </div>
                </div>
                <Link href={`/quote?service=${p.slug}`} className="btn s" style={{ height: 40 }}>
                  Request quote
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ paddingTop: 64 }} aria-labelledby="prov-h">
        <SectionHead id="prov-h" title="Top-rated providers" href="/services" />
        <div style={{ display: "flex", gap: 20 }}>
          {topProviders.map((p) => (
            <Link key={p.name} href={`/services/${p.slug}`} className="pcard shadow" style={{ width: "auto", flex: 1, padding: "24px 8px" }}>
              <div className="av">
                <Photo src={p.avatar} alt={p.name} className="p" sizes="58px" position="center top" />
                <div className="v">
                  <Verified s={22} />
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                <h3 className="pn" style={{ fontSize: 15 }}>
                  {p.name}
                </h3>
                <div className="pr">
                  <Star s={12} />
                  {rate(p.rating)}
                  <span>· {p.area}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section id="how-it-works" className="wrap" style={{ paddingTop: 64, paddingBottom: 80, scrollMarginTop: 24 }} aria-labelledby="how-h">
        <div className="wcard shadow" style={{ padding: 48, display: "flex", flexDirection: "column", gap: 36 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
            <div>
              <div style={{ font: "600 13px/18px Plus Jakarta Sans", letterSpacing: ".1em", color: "#00A896" }}>HOW ALIHOME WORKS</div>
              <h2 id="how-h" className="wh2" style={{ marginTop: 8 }}>
                Four steps. No surprises.
              </h2>
            </div>
            <div className="trust" style={{ width: 420 }}>
              <div className="sb">
                <Ic n="shield" s={20} c="#E09E00" />
              </div>
              <p>Providers never show fixed prices. You approve an official quotation and we hold your payment until the job is done.</p>
            </div>
          </div>
          <ol style={{ display: "flex", gap: 40, listStyle: "none" }}>
            {steps.map((s, n) => (
              <li key={s.title} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}>
                <div className="sw">
                  <div className="sc">
                    <Ic n={s.icon} s={22} c="#00A896" />
                  </div>
                  <div className="sn">{n + 1}</div>
                </div>
                <h3 style={{ font: "700 17px/24px Plus Jakarta Sans" }}>{s.title}</h3>
                <p className="p" style={{ fontSize: 14 }}>
                  {s.body}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}
