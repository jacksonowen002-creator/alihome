"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { useBanners } from "@/lib/live";


const AVATARS = ["/design/av1.jpg", "/design/av2.jpg", "/design/av3.jpg", "/design/av5.jpg"];

/** Landing hero (1200×440) with the three-dot carousel from the frame. */
export function HeroBanner() {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const SLIDES = useBanners().map((b) => {
    const [t1, t2 = ""] = b.title.split(String.fromCharCode(10));
    return { id: b.id, tag: b.tag, title: [t1, t2], body: b.body, image: b.image, alt: `${t1} ${t2}`.trim(), cta: b.cta, href: b.href };
  });
  const count = SLIDES.length;

  useEffect(() => {
    if (paused || count < 2) return;
    const t = setInterval(() => setI((v) => (v + 1) % count), 6000);
    return () => clearInterval(t);
  }, [paused, count]);

  const s = SLIDES[i % Math.max(count, 1)];
  if (!s) return null;
  return (
    <section className="wrap" style={{ paddingTop: 32 }} aria-roledescription="carousel" aria-label="Featured offers" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="banner" style={{ width: 1200, height: 440, borderRadius: 32, padding: 56 }}>
        <Photo key={s.id} src={s.image} alt={s.alt} className="ph fade-in" style={{ width: 720 }} sizes="720px" priority={i === 0} />
        <div className="fd" style={{ width: 720 }} />
        <div className="gl" style={{ width: 420, height: 420 }} />
        <div className="copy" style={{ width: 640, gap: 16 }} aria-live="polite">
          <span className="tag t-offer">
            <Ic n="sparkles" s={12} c="#0B1F3A" />
            {s.tag}
          </span>
          <h1 style={{ font: "800 52px/60px Plus Jakarta Sans", letterSpacing: "-.03em", color: "#fff" }}>
            {s.title[0]}
            <br />
            {s.title[1]}
          </h1>
          <p style={{ font: "400 18px/28px Plus Jakarta Sans", color: "rgba(255,255,255,.8)" }}>{s.body}</p>
        </div>
        <div style={{ position: "relative", display: "flex", gap: 12, alignItems: "center" }}>
          <Link href={s.href} className="btn" style={{ background: "#fff", color: "#0B1F3A", height: 52, padding: "0 24px", fontSize: 15 }}>
            {s.cta}
            <Ic n="arrowRight" s={18} c="#0B1F3A" />
          </Link>
          <Link href="/#how-it-works" className="btn" style={{ border: "1px solid rgba(255,255,255,.4)", color: "#fff", height: 52, padding: "0 22px", fontSize: 15 }}>
            How it works
          </Link>
          <div style={{ display: "flex", marginLeft: 16 }} aria-hidden="true">
            {AVATARS.map((a) => (
              <div key={a} style={{ marginLeft: -10, border: "3px solid #0B1F3A", borderRadius: "50%" }}>
                <Photo src={a} alt="" className="avs" style={{ width: 36, height: 36 }} sizes="36px" />
              </div>
            ))}
          </div>
          <div style={{ font: "500 13px/18px Plus Jakarta Sans", color: "rgba(255,255,255,.8)" }}>
            200+ verified
            <br />
            providers in Lagos
          </div>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 16 }} className="dots" role="tablist" aria-label="Choose slide">
        {SLIDES.map((sl, n) => (
          <button
            key={sl.id}
            type="button"
            role="tab"
            aria-selected={n === i}
            aria-label={`Slide ${n + 1} of ${SLIDES.length}`}
            onClick={() => setI(n)}
            style={{ padding: "6px 0", margin: "-6px 0", display: "flex" }}
          >
            <i className={n === i ? "a" : ""} />
          </button>
        ))}
      </div>
    </section>
  );
}
