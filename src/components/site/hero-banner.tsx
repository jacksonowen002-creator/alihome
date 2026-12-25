"use client";

import Link from "next/link";
import { useState } from "react";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { SlidePause, useAutoAdvance, useReducedMotion } from "@/components/site/slides";
import { useBanners } from "@/lib/live";

const AVATARS = ["/design/av1.jpg", "/design/av2.jpg", "/design/av3.jpg", "/design/av5.jpg"];
const EVERY_MS = 6000;

/**
 * Landing hero (1200×440). The banners are pictures with words, set on the admin desk: they slide by themselves and
 * lead nowhere. The two buttons under them are the page's own and stay the same on every slide.
 */
export function HeroBanner() {
  const [i, setI] = useState(0);
  // Over the banner with the mouse, or inside it with the keyboard: it waits.
  const [held, setHeld] = useState(false);
  const reduced = useReducedMotion();
  const [choice, setChoice] = useState<boolean | null>(null);
  const stopped = choice ?? reduced;
  const SLIDES = useBanners().map((b) => {
    const [t1, t2 = ""] = b.title.split(String.fromCharCode(10));
    return { id: b.id, tag: b.tag, title: [t1, t2], body: b.body, image: b.image, alt: `${t1} ${t2}`.trim() };
  });
  const count = SLIDES.length;
  useAutoAdvance(!stopped && !held && count > 1, EVERY_MS, () => setI((v) => (v + 1) % count));

  const at = i % Math.max(count, 1);
  const s = SLIDES[at];
  if (!s) return null;
  return (
    <section
      className="wrap"
      style={{ paddingTop: 32 }}
      aria-roledescription="carousel"
      aria-label="Highlights"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHeld(false)}
    >
      <div className="banner" style={{ width: 1200, height: 440, borderRadius: 32, padding: 56 }}>
        <Photo key={s.id} src={s.image} alt={s.alt} className="ph fade-in" style={{ width: 720, animationDuration: ".6s" }} sizes="720px" priority={at === 0} />
        <div className="fd" style={{ width: 720 }} />
        <div className="gl" style={{ width: 420, height: 420 }} />
        {/* Read out only when the person changes the slide themselves, never while it moves by itself. */}
        <div style={{ position: "relative" }} aria-live={stopped || held ? "polite" : "off"}>
          <div key={s.id} className="copy slide-in" style={{ width: 640, gap: 16 }} role="group" aria-roledescription="slide" aria-label={`${at + 1} of ${count}`}>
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
        </div>
        <div style={{ position: "relative", display: "flex", gap: 12, alignItems: "center" }}>
          <Link href="/services" className="btn" style={{ background: "#fff", color: "#0B1F3A", height: 52, padding: "0 24px", fontSize: 15 }}>
            Find a cleaner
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
            ID-verified
            <br />
            providers in Lagos
          </div>
        </div>
      </div>
      {count > 1 ? (
        <div style={{ display: "flex", justifyContent: "center", marginTop: 10 }} className="dots">
          {SLIDES.map((sl, n) => (
            <button key={sl.id} type="button" className="dot" aria-current={n === at ? "true" : undefined} aria-label={`Show slide ${n + 1} of ${count}`} onClick={() => setI(n)}>
              <i className={n === at ? "a" : ""} />
            </button>
          ))}
          <SlidePause stopped={stopped} onToggle={() => setChoice(!stopped)} />
        </div>
      ) : null}
    </section>
  );
}
