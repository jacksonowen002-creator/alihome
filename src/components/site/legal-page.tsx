"use client";

import Link from "next/link";
import { Adaptive } from "@/components/device";
import { AppBar, MScreen } from "@/components/mobile/kit";
import { WebPage } from "@/components/site/web-page";
import { LEGAL, LEGAL_UPDATED } from "@/lib/legal";

const P = { font: "400 15px/25px Plus Jakarta Sans", color: "#3B4A60" } as const;

export function LegalPage({ slug }: { slug: string }) {
  const doc = LEGAL.find((l) => l.slug === slug)!;
  const body = (
    <>
      <p className="small">Last updated {LEGAL_UPDATED}</p>
      {doc.sections.map((s) => (
        <section key={s.h} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h2 style={{ font: "700 17px/24px Plus Jakarta Sans" }}>{s.h}</h2>
          {s.p.map((t, i) => <p key={i} style={P}>{t}</p>)}
        </section>
      ))}
      <nav aria-label="Other policies" style={{ display: "flex", gap: 16, flexWrap: "wrap", font: "600 14px/20px Plus Jakarta Sans", color: "#00877A" }}>
        {LEGAL.filter((l) => l.slug !== slug).map((l) => <Link key={l.slug} href={`/${l.slug}`}>{l.title}</Link>)}
        <Link href="/support">Contact support</Link>
      </nav>
    </>
  );
  return (
    <Adaptive
      mobile={<MScreen label={doc.title}><AppBar title={doc.title} back="/" /><div className="m-body" style={{ paddingTop: 6, gap: 20 }}>{body}</div></MScreen>}
      desktop={<WebPage footer><div className="wrap" style={{ padding: "48px 0 80px" }}><article style={{ maxWidth: 760, margin: "0 auto", display: "flex", flexDirection: "column", gap: 24 }}><h1 className="wh1" style={{ fontSize: 36, lineHeight: "44px" }}>{doc.title}</h1>{body}</article></div></WebPage>}
    />
  );
}
