"use client";

import { LIVE } from "@/lib/api/client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Star } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { useListingReviews, useOwnProviders, useUnavailableProviders } from "@/lib/live";
import { getListing, getProvider } from "@/lib/catalog";
import { rate } from "@/lib/data/view";
import { useStore, useSwitchToCustomer } from "@/lib/store";

const MORE_REVIEWS = [
  { name: "Tolu A.", avatar: "/design/av2.jpg", when: "3 weeks ago", text: "Quote came in within the hour and the price matched what we agreed. Will book again." },
  { name: "Ngozi E.", avatar: "/design/av1.jpg", when: "1 month ago", text: "Brought her own supplies and left everything spotless. Very respectful in our home." },
];

/** Listing rating line. Client side so live numbers (applied after the API loads) show up. */
export function ListingStats({ slug }: { slug: string }) {
  useStore();
  const l = getListing(slug)!;
  const p = getProvider(l.providerId);
  return (
    <>
      <Star s={16} />
      <b style={{ fontSize: 14 }}>{rate(l.rating)}</b>
      {l.reviews} {l.reviews === 1 ? "review" : "reviews"} · {p.jobs} jobs done ·{" "}
    </>
  );
}

export function ProviderRating({ id }: { id: string }) {
  useStore();
  return <b>{rate(getProvider(id).rating)}</b>;
}

/** Photo grid (340 tall) with a lightbox. It shows only as many frames as there are photos. */
export function Gallery({ images, total, title }: { images: string[]; total: number; title: string }) {
  const [open, setOpen] = useState<number | null>(null);
  // The demo listings claim more photos than they carry; a real service shows only its own
  const all = LIVE ? images : [...images, "/design/offer_kitchen.jpg", "/design/pop_sofa.jpg", "/design/offer_movein.jpg"];
  const count = LIVE ? images.length : total;
  const allButton = (
    <button type="button" style={{ position: "absolute", right: 12, bottom: 12 }} className="fchip" onClick={() => setOpen(0)}>
      <Ic n="image" s={14} c="#0B1F3A" />
      All {count} photos
    </button>
  );

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") setOpen((i) => ((i ?? 0) + 1) % all.length);
      if (e.key === "ArrowLeft") setOpen((i) => ((i ?? 0) - 1 + all.length) % all.length);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, all.length]);

  return (
    <>
      <div style={{ display: "flex", gap: 12, height: 340 }}>
        <button type="button" onClick={() => setOpen(0)} style={{ flex: 2, display: "flex" }} aria-label={`Open photos of ${title}`}>
          <Photo src={images[0]} alt={title} className="ph" style={{ flex: 1, borderRadius: 24 }} sizes="790px" priority />
        </button>
        {images.length > 1 ? (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12 }}>
            <button type="button" onClick={() => setOpen(1)} style={{ flex: 1, display: "flex" }} aria-label="Open photo 2">
              <Photo src={images[1]} alt={`${title}, example 2`} className="ph" style={{ flex: 1, borderRadius: 20 }} sizes="394px" />
            </button>
            {images.length > 2 ? (
              <Photo src={images[2]} alt={`${title}, example 3`} className="ph" style={{ flex: 1, borderRadius: 20, position: "relative" }} sizes="394px">
                {allButton}
              </Photo>
            ) : null}
          </div>
        ) : null}
      </div>
      {open !== null ? (
        <div role="dialog" aria-modal="true" aria-label={`${title} photos`} className="fade-in" style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(11,31,58,.92)", display: "flex", alignItems: "center", justifyContent: "center", gap: 24 }} onClick={() => setOpen(null)}>
          <button type="button" className="x" style={{ position: "absolute", right: 32, top: 32, background: "#fff" }} aria-label="Close" onClick={() => setOpen(null)}>
            <Ic n="close" s={18} c="#0B1F3A" />
          </button>
          <button type="button" className="x" style={{ background: "#fff", width: 48, height: 48, visibility: all.length > 1 ? undefined : "hidden" }} aria-label="Previous photo" onClick={(e) => { e.stopPropagation(); setOpen((open - 1 + all.length) % all.length); }}>
            <Ic n="arrowLeft" s={20} c="#0B1F3A" />
          </button>
          <div style={{ position: "relative", width: 960, height: 640, borderRadius: 24, overflow: "hidden" }} onClick={(e) => e.stopPropagation()}>
            <Image src={all[open]} alt={`${title}, photo ${open + 1}`} fill sizes="960px" style={{ objectFit: "cover" }} />
            <span className="tag" style={{ position: "absolute", left: 16, bottom: 16, background: "rgba(11,31,58,.7)", color: "#fff", padding: "6px 10px", fontSize: 12 }}>
              {open + 1} / {all.length}
            </span>
          </div>
          <button type="button" className="x" style={{ background: "#fff", width: 48, height: 48, visibility: all.length > 1 ? undefined : "hidden" }} aria-label="Next photo" onClick={(e) => { e.stopPropagation(); setOpen((open + 1) % all.length); }}>
            <Ic n="arrowRight" s={20} c="#0B1F3A" />
          </button>
        </div>
      ) : null}
    </>
  );
}

export function ReviewList({ slug }: { slug: string }) {
  const [all, setAll] = useState(false);
  useStore();
  const count = getListing(slug)?.reviews ?? 0;
  const reviews = useListingReviews(slug);
  const shown = all ? [...reviews, ...(LIVE ? [] : MORE_REVIEWS.map((r) => ({ ...r, stars: 5 })))] : reviews.slice(0, 3);
  return (
    <section id="reviews" className="wcard shadow" style={{ padding: "20px 24px" }} aria-labelledby="rev-h">
      <div className="sh">
        <h2 id="rev-h" style={{ font: "600 18px/24px Plus Jakarta Sans", letterSpacing: "-.005em" }}>
          Reviews <span style={{ color: "#6B7A90", fontWeight: 500 }}>({LIVE ? count : count + Math.max(0, reviews.length - 3)})</span>
        </h2>
        <button type="button" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }} onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? "Show less" : "See all"}
        </button>
      </div>
      {!shown.length ? <p className="p" style={{ padding: "16px 0", fontSize: 14 }}>No reviews yet. Reviews appear here after customers finish a job.</p> : null}
      <ul style={{ listStyle: "none" }}>
        {shown.map((r) => (
          <li key={r.name + r.text} style={{ display: "flex", gap: 12, padding: "16px 0", borderBottom: "1px solid #EEF2F6" }}>
            {r.avatar ? <Photo src={r.avatar} alt="" className="avs" style={{ width: 40, height: 40 }} sizes="40px" /> : <span className="avs" aria-hidden="true" style={{ width: 40, height: 40, display: "grid", placeItems: "center", background: "#E6F6F4", color: "#00877A", font: "700 14px/1 Plus Jakarta Sans" }}>{r.name[0]}</span>}
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <b style={{ font: "600 14px/20px Plus Jakarta Sans" }}>{r.name}</b>
                <span className="small">{r.when}</span>
              </div>
              <div className="stars" role="img" aria-label={`Rated ${r.stars} out of 5`}>
                {[1, 2, 3, 4, 5].map((i) => (i <= r.stars ? <Star key={i} s={13} /> : <Ic key={i} n="starO" s={13} c="#D5DCE4" w={1.6} />))}
              </div>
              <p className="p" style={{ fontSize: 14, marginTop: 6, color: "#3B4A60" }}>{r.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DetailActions({ slug, providerId, first }: { slug: string; providerId: string; first: string }) {
  const off = useUnavailableProviders();
  const own = useOwnProviders().has(providerId);
  const { state } = useStore();
  const toCustomer = useSwitchToCustomer();
  const paused = off.has(providerId) || getListing(slug)?.hidden;
  // One person, two accounts: nobody books or messages their own service.
  if (own)
    return (
      <>
        <div className="note t" role="status"><Ic n="info" s={18} c="#00A896" /><span>This is your own service, so you can&apos;t request a quote or message yourself. You manage it in your provider dashboard.</span></div>
        <Link href="/services" className="btn o l pbtn">See other providers</Link>
      </>
    );
  // The provider dashboard and the customer account are separate: a provider looks, a customer books.
  if (LIVE && state.hydrated && state.providerSignedIn && !state.signedIn)
    return (
      <>
        <div className="note" role="status"><Ic n="info" s={18} c="#C98A00" /><span>You&apos;re signed in as a provider. This is how customers see a service. To book one yourself, use a customer account: it is separate from your provider account.</span></div>
        <Link href="/provider" className="btn o l pbtn">Back to my dashboard</Link>
        <button type="button" className="btn g" style={{ alignSelf: "center" }} onClick={toCustomer}>Use a customer account</button>
      </>
    );
  return (
    <>
      {paused ? (
        <>
          <div className="note" role="status"><Ic n="info" s={18} c="#C98A00" /><span>{first} isn&apos;t taking new requests right now. Browse other verified providers.</span></div>
          <Link href="/services" className="btn o l pbtn">See other providers</Link>
        </>
      ) : (
        <Link href={`/quote?service=${slug}`} className="btn p l pbtn">
          <Ic n="send" s={18} c="#FFFFFF" />
          Request a quote
        </Link>
      )}
      <Link href={`/messages?with=${providerId}&service=${slug}`} className="btn o  " style={{ height: 46 }}>
        <Ic n="chat" s={18} c="#0B1F3A" />
        Chat with {first}
      </Link>
    </>
  );
}
