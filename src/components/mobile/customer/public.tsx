"use client";

import { PAY_NAME } from "@/lib/pay-provider";
import { rate } from "@/lib/data/view";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Star, Verified } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import { InboxLink } from "@/components/design/inbox-link";
import { Photo } from "@/components/design/photo";
import { AppBar, Avatar, IconBtn, MScreen, Sheet } from "@/components/mobile/kit";
import { RegisteredBusiness } from "@/components/site/registered-business";
import { SlidePause, useAutoAdvance, useReducedMotion } from "@/components/site/slides";
import { SERVICE_TYPES, getListing, getProvider, listings, steps, type Area, type ServiceType } from "@/lib/catalog";
import { useBanners, useCategories, useOwnProviders, useProviderCounts, useListingReviews, usePopular, useStates, useTopProviders, useUnavailableProviders } from "@/lib/live";
import { PreviousWork } from "@/components/site/previous-work";
import { LIVE } from "@/lib/mode";
import { safePath } from "@/lib/safe-path";
import { useActions, useStore, useSwitchToCustomer } from "@/lib/store";

const isBot = () => typeof navigator !== "undefined" && /bot|crawl|spider|lighthouse|slurp/i.test(navigator.userAgent);

/* ================= C01 Onboarding ================= */

const SLIDES = [
  { image: "/design/banner_couple.jpg", a: "A cleaner home,", b: "without the ", c: "guesswork", body: "Request a trusted cleaner, chat, approve an official quotation and pay safely.", badge: ["ID-verified pros", "Across Lagos"] },
  { image: "/design/banner_cleaner.jpg", a: "Official quotes,", b: "never ", c: "fixed prices", body: "Describe your job and get an official quotation in chat. You accept it before anyone starts.", badge: ["Free quotations", "No hidden fees"] },
  { image: "/design/offer_living.jpg", a: "Your money is safe", b: "until the job is ", c: "done", body: `Pay through ${PAY_NAME} when you accept a quote. We hold it while the work is done and checked.`, badge: [`${PAY_NAME} secured`, "Card, transfer, USSD"] },
];

export function MOnboarding() {
  const router = useRouter();
  const { setOnboarded } = useActions();
  const [i, setI] = useState(0);
  const startX = useRef<number | null>(null);

  useEffect(() => {
    const t = setInterval(() => setI((v) => (v + 1) % SLIDES.length), 5000);
    return () => clearInterval(t);
  }, [i]);

  const s = SLIDES[i];
  const go = (href: string) => {
    setOnboarded();
    router.push(href);
  };
  return (
    <MScreen
      label="Welcome"
      bottom={
        <>
          <button type="button" className="btn p l pbtn" onClick={() => go("/welcome?mode=signup&next=/location")}>
            <Ic n="arrowRight" s={18} c="#FFFFFF" />
            Get started
          </button>
          <button type="button" className="btn l" style={{ background: "#fff", color: "#00A896", boxShadow: "0 1px 2px rgba(11,31,58,.04),0 8px 24px rgba(11,31,58,.08)" }} onClick={() => go("/welcome")}>
            I already have an account
          </button>
        </>
      }
    >
      <div
        onTouchStart={(e) => (startX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (startX.current === null) return;
          const dx = e.changedTouches[0].clientX - startX.current;
          if (Math.abs(dx) > 40) setI((v) => (v + (dx < 0 ? 1 : SLIDES.length - 1)) % SLIDES.length);
          startX.current = null;
        }}
      >
        <div className="m-onb-photo">
          <Photo key={s.image} src={s.image} alt="" className="ph fade-in" style={{ position: "absolute", inset: 0 }} sizes="480px" priority />
          <div style={{ position: "absolute", left: 24, top: "max(env(safe-area-inset-top), 20px)", zIndex: 2 }}>
            <Logo scale={1.1} word="#FFFFFF" accent="#9BF0E4" href={null} />
          </div>
          <div className="wcard" style={{ position: "absolute", right: 24, bottom: 110, zIndex: 2, padding: "10px 14px", display: "flex", gap: 10, alignItems: "center", boxShadow: "0 8px 24px rgba(11,31,58,.12)" }}>
            <Verified s={26} />
            <div>
              <b style={{ display: "block", font: "700 13px/18px Plus Jakarta Sans" }}>{s.badge[0]}</b>
              <span className="small">{s.badge[1]}</span>
            </div>
          </div>
          <button type="button" onClick={() => go("/")} style={{ position: "absolute", right: 24, top: "max(env(safe-area-inset-top), 22px)", zIndex: 2, font: "600 13px/18px Plus Jakarta Sans", color: "#fff", background: "rgba(11,31,58,.35)", borderRadius: 999, padding: "6px 12px" }}>
            Skip
          </button>
        </div>
        <div className="m-body" style={{ marginTop: -8, gap: 14 }}>
          <div className="dots" role="tablist" aria-label="Slides">
            {SLIDES.map((x, n) => (
              <button key={x.image} type="button" role="tab" aria-selected={n === i} aria-label={`Slide ${n + 1}`} onClick={() => setI(n)} style={{ display: "flex", padding: "6px 0" }}>
                <i className={n === i ? "a" : ""} />
              </button>
            ))}
          </div>
          <h1 style={{ font: "800 28px/36px Plus Jakarta Sans", letterSpacing: "-.025em" }}>
            {s.a}
            <br />
            {s.b}
            <span style={{ color: "#00A896" }}>{s.c}</span>
          </h1>
          <p className="p">{s.body}</p>
        </div>
      </div>
    </MScreen>
  );
}

/* ================= C04 Home ================= */

const NL = String.fromCharCode(10);
/** Shorter mobile copy for the seeded desktop banners (the hero text is too long for a 330px card). */
const MOBILE_COPY: Record<string, { tag: string; title: string; body: string }> = {
  [`A cleaner home,${NL}without the guesswork`]: { tag: "Home cleaning", title: `A cleaner home,${NL}made simple`, body: "Sparkling homes across Lagos, booked in minutes." },
  [`Spotless before${NL}you unpack`]: { tag: "Move-in / move-out", title: `Before you${NL}unpack`, body: "ID-verified cleaners for empty homes and handovers." },
  [`Cleaners you${NL}can trust`]: { tag: "Verified", title: `Cleaners you${NL}can trust`, body: "ID-checked and approved before any job." },
  [`Your money is held${NL}until the job is done`]: { tag: "Protected", title: `Pay safely,${NL}every time`, body: "We hold your payment until the job is done." },
};

export function MHome() {
  const popular = usePopular();
  const topProviders = useTopProviders();
  const router = useRouter();
  const { state } = useStore();
  const db = state.db;
  const me = state.signedIn ? db.customers.find((c) => c.id === "ada") : null;
  const unread = db.notifications.filter((n) => n.audience === "customer" && !n.read).length;
  const [q, setQ] = useState("");
  const [b, setB] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  const categories = useCategories();
  const BANNERS = useBanners().map((x) => {
    const m = MOBILE_COPY[x.title];
    const [t1, t2 = ""] = (m?.title ?? x.title).split(NL);
    return { id: x.id, tag: m?.tag ?? x.tag, title: [t1, t2], body: m?.body ?? x.body, image: x.image };
  });
  // The banners move by themselves, one every few seconds, and wait a while after the person touches them.
  const reduced = useReducedMotion();
  const [choice, setChoice] = useState<boolean | null>(null);
  const stopped = choice ?? reduced;
  const holdUntil = useRef(0);
  const hold = () => { holdUntil.current = Date.now() + 8000; };
  const show = (n: number, smooth = true) => {
    const el = row.current;
    const card = el?.children[n] as HTMLElement | undefined;
    if (el && card) el.scrollTo({ left: card.offsetLeft - 24, behavior: smooth && !reduced ? "smooth" : "auto" });
  };
  useAutoAdvance(!stopped && BANNERS.length > 1, 5000, () => {
    if (Date.now() >= holdUntil.current) show((b + 1) % BANNERS.length);
  });

  useEffect(() => {
    if (state.hydrated && !state.onboarded && !state.signedIn && !state.providerSignedIn && !isBot()) router.replace("/onboarding");
  }, [state.hydrated, state.onboarded, state.signedIn, state.providerSignedIn, router]);

  return (
    <MScreen tabs="customer" wash label="Home">
      <div className="hdr" style={{ padding: "8px 24px 0" }}>
        <div className="top">
          <Logo scale={1.1} />
          <div className="acts">
            <Link href={me ? "/notifications" : "/welcome?next=/notifications"} className="bell" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
              <Ic n="bell" s={20} c="#0B1F3A" />
              {state.hydrated && me && unread ? <i /> : null}
            </Link>
            <InboxLink side="customer" guest={!me} />
          </div>
        </div>
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <h1 className="hi" style={{ minWidth: 0, overflowWrap: "anywhere" }}>Hi, {me ? me.name.split(" ")[0] : "there"}</h1>
            <Link href="/location" className="chip" style={{ flex: "none" }} aria-label={`Location ${state.location}, change`}>
              <span className="pinbg"><Ic n="pin" s={14} c="#00A896" /></span>
              {state.location}
              <Ic n="chevronDown" s={14} c="#6B7A90" />
            </Link>
          </div>
          <p className="sub">What does your home need today?</p>
        </div>
        <form
          role="search"
          className="search shadow"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(q.trim() ? `/services?q=${encodeURIComponent(q.trim())}` : "/services");
          }}
        >
          <Ic n="search" s={20} c="#6B7A90" />
          <label htmlFor="m-q" className="sr-only">Search services</label>
          <input id="m-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search cleaning, plumbing, AC repair…" style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: "transparent", font: "400 14px/18px Plus Jakarta Sans", color: "#0B1F3A" }} />
          <Link href="/services?filters=1" className="fbtn" aria-label="Filters">
            <Ic n="filter" s={18} c="#FFFFFF" />
          </Link>
        </form>
      </div>

      <section className="carousel" aria-roledescription="carousel" aria-label="Highlights">
        <div
          ref={row}
          className="crow"
          role="group"
          aria-label="Slides"
          tabIndex={0}
          style={{ width: "100%", overflowX: "auto", scrollSnapType: "x mandatory", scrollPaddingInline: 24, scrollbarWidth: "none", overscrollBehaviorX: "contain" }}
          onScroll={(e) => setB(Math.round(e.currentTarget.scrollLeft / 330))}
          onPointerDown={hold}
          onTouchStart={hold}
          onWheel={hold}
          onKeyDown={hold}
        >
          {BANNERS.map((x, n) => (
            <div key={x.id} className="banner" style={{ scrollSnapAlign: "start", justifyContent: "center" }} role="group" aria-roledescription="slide" aria-label={`${n + 1} of ${BANNERS.length}`}>
              <Photo src={x.image} alt="" className="ph" sizes="200px" />
              <div className="fd" />
              <div className="gl" />
              <div className="copy">
                <span className="tag t-offer"><Ic n="sparkles" s={12} c="#0B1F3A" />{x.tag}</span>
                <h2 className="hl">{x.title[0]}<br />{x.title[1]}</h2>
                <p className="bd">{x.body}</p>
              </div>
            </div>
          ))}
        </div>
        {BANNERS.length > 1 ? (
          <div className="dots">
            {BANNERS.map((x, n) => (
              <button key={x.id} type="button" className="dot" aria-current={n === b ? "true" : undefined} aria-label={`Show slide ${n + 1} of ${BANNERS.length}`} onClick={() => { hold(); show(n); }}>
                <i className={n === b ? "a" : ""} />
              </button>
            ))}
            <SlidePause stopped={stopped} onToggle={() => setChoice(!stopped)} />
          </div>
        ) : null}
      </section>

      <div className="pad" style={{ paddingTop: 24 }}><RegisteredBusiness /></div>

      <section className="sec pad" style={{ paddingTop: 28 }} aria-labelledby="mc-h">
        <div className="sh"><h2 id="mc-h" className="m-sec-t">Service categories</h2><Link href="/services" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>See all</Link></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", rowGap: 20 }}>
          {categories.map((c) => {
            const tile = (
              <>
                <div className={`tbox ${c.live ? "a" : ""}`}><Ic n={c.icon} s={26} c={c.live ? "#FFFFFF" : "#6B7A90"} /></div>
                <div className="tt">
                  <span className="tl">{c.name}</span>
                  <span className={`tag ${c.live ? "t-live" : "t-soon"}`}>{c.live ? "Live now" : "Coming soon"}</span>
                </div>
              </>
            );
            return c.live ? (
              <Link key={c.name} href="/services" className="tile" style={{ width: "auto" }}>{tile}</Link>
            ) : (
              <div key={c.name} className="tile" style={{ width: "auto" }} aria-disabled="true">{tile}</div>
            );
          })}
        </div>
      </section>

      {/* Live: no promotions yet, and these sample services are not on the real catalog. */}
      {LIVE ? null : <section className="sec" style={{ paddingTop: 28 }} aria-labelledby="mo-h">
        <div className="sh pad"><h2 id="mo-h" className="m-sec-t">Featured services</h2><Link href="/services" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>See all</Link></div>
        <div className="hrow" style={{ width: "100%", overflowX: "auto", scrollbarWidth: "none" }}>
          {[
            { t: "Deep home clean", s: "Every room, top to bottom", img: "/design/offer_living.jpg", slug: "deep-home-cleaning" },
            { t: "Move-in / move-out", s: "Spotless before you unpack", img: "/design/offer_movein.jpg", slug: "move-in-move-out-clean" },
            { t: "Kitchen deep clean", s: "Degrease before the festive season", img: "/design/offer_kitchen.jpg", slug: "kitchen-deep-clean" },
          ].map((o) => (
            <article key={o.t} className="ocard shadow">
              <Photo src={o.img} alt={o.t} className="oph" sizes="248px"><span className="tag t-offer"><Ic n="sparkles" s={12} c="#0B1F3A" />Featured</span></Photo>
              <div className="obody">
                <div><h3 className="ct">{o.t}</h3><p className="cs">{o.s}</p></div>
                <Link href={`/quote?service=${o.slug}`} className="btn s" style={{ height: 36 }}>Request a quote</Link>
              </div>
            </article>
          ))}
        </div>
      </section>}

      <section className="sec pad" style={{ paddingTop: LIVE ? 28 : 8 }} aria-labelledby="mp-h">
        <div className="sh"><h2 id="mp-h" className="m-sec-t">Popular services in Lagos</h2><Link href="/services" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>See all</Link></div>
        <div className="pgrid">
          {popular.map((p) => (
            <Link key={p.title} href={`/services/${p.slug}`} className="scard shadow">
              <Photo src={p.image} alt={p.title} className="sph" sizes="170px"><span className="tag t-ver shadow"><Verified s={12} />Verified</span></Photo>
              <div className="sbody">
                <div className="info">
                  <h3 className="ct" style={{ fontSize: 14 }}>{p.title}</h3>
                  <div className="r"><Star s={12} /><b>{rate(p.rating)}</b>({p.reviews})</div>
                  <div className="r"><Ic n="pin" s={12} c="#6B7A90" />{p.areas}</div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="sec" style={{ paddingTop: 28 }} aria-labelledby="mt-h">
        <div className="sh pad"><h2 id="mt-h" className="m-sec-t">Top-rated providers</h2><Link href="/services" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>See all</Link></div>
        <div className="hrow" style={{ width: "100%", overflowX: "auto", scrollbarWidth: "none" }}>
          {topProviders.map((p) => (
            <Link key={p.name} href={`/services/${p.slug}`} className="pcard shadow">
              <div className="av"><Photo src={p.avatar} alt={p.name} className="p" sizes="58px" /><div className="v"><Verified s={22} /></div></div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                <span className="pn">{p.name}</span>
                <span className="pr"><Star s={12} />{rate(p.rating)}<span>· {p.area}</span></span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="pad" style={{ paddingTop: 4, paddingBottom: 24 }} aria-labelledby="mh-h">
        <div className="how shadow">
          <h2 id="mh-h" className="m-sec-t" style={{ fontSize: 16 }}>How Alihome works</h2>
          <ol className="steps" style={{ listStyle: "none" }}>
            <div className="conn" style={{ width: "calc(100% - 80px)" }} />
            {steps.map((s, n) => (
              <li key={s.title} className="step">
                <div className="sw"><div className="sc"><Ic n={s.icon} s={22} c="#00A896" /></div><div className="sn">{n + 1}</div></div>
                <span className="sl">{s.title === "Get a quotation" ? "Quotation" : s.title}</span>
              </li>
            ))}
          </ol>
          <div className="div" />
          <div className="trust"><div className="sb"><Ic n="shield" s={18} c="#E09E00" /></div><span>No fixed prices. You approve an official quotation and we hold your payment until the job is done.</span></div>
        </div>
      </section>
    </MScreen>
  );
}

/* ================= C03 Location ================= */

export function MLocation() {
  const router = useRouter();
  const params = useSearchParams();
  const { state } = useStore();
  const { setLocation, toast } = useActions();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(state.location);
  const [area, setArea] = useState(state.area);
  useEffect(() => {
    if (state.hydrated) {
      setPicked(state.location);
      setArea(state.area);
    }
  }, [state.hydrated, state.location, state.area]);
  const next = safePath(params.get("next"), "/");
  const states = useStates();
  const pickedState = states.find((s) => s.name === picked) ?? states.find((s) => s.live)!;
  const areas = pickedState.areas;
  const areaOk = areas.includes(area) ? area : areas[0];
  const shown = states.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <MScreen
      wash
      label="Choose location"
      bottom={
        <button type="button" className="btn p l pbtn" onClick={() => { setLocation(pickedState.name, areaOk); toast(`Showing services in ${areaOk}, ${pickedState.name}`); router.push(next); }}>
          Continue
        </button>
      }
    >
      <div className="m-body" style={{ gap: 18 }}>
        <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 8 }}>
          <button type="button" className="m-abar txt" style={{ padding: 0, minHeight: 0, font: "600 13px/18px Plus Jakarta Sans", color: "#6B7A90" }} onClick={() => router.push(next)}>Skip</button>
        </div>
        <div className="ibox" style={{ width: 56, height: 56, borderRadius: 18 }}><Ic n="map" s={26} c="#00A896" /></div>
        <div>
          <h1 className="m-h1">Where do you need help?</h1>
          <p className="p" style={{ marginTop: 6 }}>We&apos;ll show services and providers near you. You can change this anytime.</p>
        </div>
        <label className="sf" style={{ background: "#fff" }}>
          <Ic n="search" s={18} c="#6B7A90" />
          <span className="sr-only">Search state</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search state" style={{ fontSize: 16 }} />
        </label>
        <div className="list" role="radiogroup" aria-label="State">
          {shown.map((s) => {
            const sel = s.name === picked;
            return (
              <button key={s.name} type="button" role="radio" aria-checked={sel} className={`row ${sel ? "sel" : ""}`} onClick={() => (s.live ? setPicked(s.name) : toast(`${s.name} is coming soon. We'll let you know.`))}>
                <div className="rp"><Ic n="pin" s={18} c={s.live ? "#00A896" : "#98A4B5"} /></div>
                <div className="rt" style={{ textAlign: "left" }}><b style={s.live ? undefined : { color: "#6B7A90" }}>{s.name}</b><span>{s.live ? "Live now" : "Coming soon"}</span></div>
                <div className="radio">{sel ? <Ic n="check" s={14} c="#FFFFFF" w={2.4} /> : null}</div>
              </button>
            );
          })}
        </div>
        <div>
          <span className="m-label">Your area in {pickedState.name}</span>
          <div className="chips">
            {areas.map((a) => (
              <button key={a} type="button" className={`fchip ${a === areaOk ? "t" : ""}`} aria-pressed={a === areaOk} onClick={() => setArea(a)}>
                {a === areaOk ? <Ic n="check" s={14} c="#00877A" w={2.2} /> : null}
                {a}
              </button>
            ))}
          </div>
        </div>
      </div>
    </MScreen>
  );
}

/* ================= C05 Services list ================= */

export function MServices() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { state } = useStore();
  const type = (params.get("type") as "all" | ServiceType) || "all";
  const q = params.get("q")?.trim() ?? "";
  const areasParam = params.get("areas") ?? "";
  const areas = useMemo(() => areasParam.split(",").filter(Boolean) as Area[], [areasParam]);
  const off = useUnavailableProviders();
  const minRating = Number(params.get("rating") ?? 0);
  const counts = useProviderCounts();
  const sort = params.get("sort") ?? "top";
  const [sheet, setSheet] = useState(params.get("filters") === "1");
  const [search, setSearch] = useState(Boolean(q));
  const [draft, setDraft] = useState({ areas, minRating, sort });

  const update = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(params.toString());
    n.delete("filters");
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") n.delete(k);
      else n.set(k, v);
    }
    router.replace(n.toString() ? `${pathname}?${n}` : pathname, { scroll: false });
  };

  const results = listings
    .filter((l) => !l.hidden && !off.has(l.providerId))
    .filter((l) => type === "all" || l.type === type)
    .filter((l) => !areas.length || l.areas.some((a) => areas.includes(a)))
    .filter((l) => l.rating >= minRating)
    .filter((l) => !q || [l.title, getProvider(l.providerId).name, l.areaLabel, "cleaning"].some((t) => t.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (sort === "reviews" ? b.reviews - a.reviews : sort === "rating" ? b.rating - a.rating : 0));

  return (
    <MScreen tabs="customer" label="Cleaning services">
      <AppBar title="Cleaning" back="/" end={<IconBtn icon={search ? "close" : "search"} label={search ? "Close search" : "Search"} onClick={() => { if (search) update({ q: null }); setSearch(!search); }} />} />
      <div className="m-body" style={{ gap: 12, paddingTop: 6 }}>
        {search ? (
          <form role="search" onSubmit={(e) => { e.preventDefault(); update({ q: new FormData(e.currentTarget).get("q") as string }); }}>
            <label className="inp" style={{ height: 46 }}>
              <Ic n="search" s={18} c="#6B7A90" />
              <span className="sr-only">Search cleaning services</span>
              <input name="q" type="search" autoFocus defaultValue={q} placeholder="Search services or providers" />
            </label>
          </form>
        ) : null}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Link href="/location?next=/services" className="r" style={{ fontSize: 13 }}>
            <Ic n="pin" s={16} c="#00A896" />
            <b style={{ fontSize: 13 }}>{state.location}</b>· {areas.length ? areas.join(", ") : "All areas"}
            <Ic n="chevronDown" s={14} c="#6B7A90" />
          </Link>
          <button type="button" className="r" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#0B1F3A" }} onClick={() => { setDraft({ areas, minRating, sort }); setSheet(true); }}>
            <Ic n="filter" s={16} c="#0B1F3A" />
            Filters{areas.length + (minRating ? 1 : 0) ? ` (${areas.length + (minRating ? 1 : 0)})` : ""}
          </button>
        </div>
        <div className="m-scroll-x" role="tablist" aria-label="Service type">
          {[{ id: "all", label: "All" }, ...SERVICE_TYPES.slice(1).map((t) => ({ ...t, label: t.label.replace(" cleaning", "").replace("Home", "Home cleaning").replace("Office", "Office") }))].map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={type === t.id} className={`m-pill ${type === t.id ? "a" : ""}`} onClick={() => update({ type: t.id === "all" ? null : t.id })}>
              {t.label}
            </button>
          ))}
        </div>
        <p className="small">{results.length === listings.filter((l) => !l.hidden).length ? `${counts.total} verified provider${counts.total === 1 ? "" : "s"}` : `${results.length} result${results.length === 1 ? "" : "s"}`}{q ? ` for “${q}”` : ""} · quotes are free</p>
        {results.length === 0 ? (
          <div className="m-card m-empty">
            <b>No cleaners match</b>
            <p className="p" style={{ fontSize: 13 }}>Try another area or clear the filters.</p>
            <button type="button" className="btn s" onClick={() => router.replace(pathname)}>Clear filters</button>
          </div>
        ) : null}
        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 12 }}>
          {results.map((l) => {
            const p = getProvider(l.providerId);
            return (
              <li key={l.slug} className="m-card" style={{ padding: 12, display: "flex", gap: 14 }}>
                <Link href={`/services/${l.slug}`} style={{ flex: "none" }} aria-label={l.title}>
                  <Photo src={l.image} alt={l.title} className="ph" style={{ width: 104, height: 116, borderRadius: 14, padding: 6 }} sizes="104px">
                    <span className="tag t-ver shadow"><Verified s={12} />Verified</span>
                  </Photo>
                </Link>
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                  <h2 className="ct"><Link href={`/services/${l.slug}`}>{l.title}</Link></h2>
                  <span className="r" style={{ gap: 6 }}><Avatar src={p.avatar} name={p.name} size={20} /><span style={{ color: "#0B1F3A", fontSize: 12, fontWeight: 500 }}>{p.name}</span></span>
                  <span className="r"><Star s={13} /><b>{rate(l.rating)}</b>({l.reviews})</span>
                  <span className="r"><Ic n="pin" s={13} c="#6B7A90" />{l.areaLabel}</span>
                  <Link href={`/quote?service=${l.slug}`} className="btn s" style={{ height: 34, alignSelf: "flex-end", marginTop: 2 }}>Request quote</Link>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <Sheet open={sheet} onClose={() => setSheet(false)} title="Filters">
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div>
            <span className="m-label">Areas</span>
            <div className="chips">
              {counts.areas.map(([a, n]) => {
                const on = draft.areas.includes(a);
                return (
                  <button key={a} type="button" className={`fchip ${on ? "t" : ""}`} aria-pressed={on} onClick={() => setDraft((d) => ({ ...d, areas: on ? d.areas.filter((x) => x !== a) : [...d.areas, a] }))}>
                    {on ? <Ic n="check" s={14} c="#00877A" w={2.2} /> : null}
                    {a} <span style={{ color: "#98A4B5", fontWeight: 500 }}>{n}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <span className="m-label">Rating</span>
            <div className="m-seg">
              {[{ v: 0, l: "Any" }, { v: 4.5, l: "4.5 & up" }, { v: 4.8, l: "4.8 & up" }].map((r) => (
                <button key={r.v} type="button" className={draft.minRating === r.v ? "a" : ""} onClick={() => setDraft((d) => ({ ...d, minRating: r.v }))}>{r.l}</button>
              ))}
            </div>
          </div>
          <div>
            <span className="m-label">Sort by</span>
            <div className="m-seg">
              {[{ v: "top", l: "Recommended" }, { v: "rating", l: "Top rated" }, { v: "reviews", l: "Most reviews" }].map((r) => (
                <button key={r.v} type="button" className={draft.sort === r.v ? "a" : ""} onClick={() => setDraft((d) => ({ ...d, sort: r.v }))}>{r.l}</button>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <button type="button" className="btn o l" style={{ flex: 1 }} onClick={() => setDraft({ areas: [], minRating: 0, sort: "top" })}>Clear</button>
            <button
              type="button"
              className="btn p l pbtn"
              style={{ flex: 1.4 }}
              onClick={() => {
                update({ areas: draft.areas.join(",") || null, rating: draft.minRating ? String(draft.minRating) : null, sort: draft.sort === "top" ? null : draft.sort });
                setSheet(false);
              }}
            >
              Show results
            </button>
          </div>
        </div>
      </Sheet>
    </MScreen>
  );
}

/* ================= C06 Service detail ================= */

export function MServiceDetail({ slug }: { slug: string }) {
  const l = getListing(slug)!;
  const p = getProvider(l.providerId);
  const { state } = useStore();
  const { toggleFavorite, toast } = useActions();
  const fav = state.db.favorites.includes(l.slug);
  const [all, setAll] = useState(false);
  const [img, setImg] = useState(0);
  const first = p.name.split(" ")[0];
  const reviews = useListingReviews(l.slug);
  const paused = useUnavailableProviders().has(p.id);
  // One person, two accounts: nobody books or messages their own service. And a provider looks, a customer books.
  const own = useOwnProviders().has(p.id);
  const asProvider = LIVE && state.hydrated && state.providerSignedIn && !state.signedIn;
  const closed = own || asProvider;
  const toCustomer = useSwitchToCustomer();

  return (
    <MScreen
      label={l.title}
      bottom={
        <div className="row2">
          {closed ? null : <Link href={`/messages?with=${p.id}&service=${l.slug}`} className="cbtn" style={{ width: 52, height: 52 }} aria-label={`Chat with ${p.name}`}><Ic n="chat" s={20} c="#0B1F3A" /></Link>}
          {asProvider && !own ? (
            <>
              <Link href="/provider" className="btn o l pbtn" style={{ flex: 1 }}>My dashboard</Link>
              <button type="button" className="btn p l pbtn" style={{ flex: 1 }} onClick={toCustomer}>Book as customer</button>
            </>
          ) : paused || own ? (
            <Link href="/services" className="btn o l pbtn" style={{ flex: 1 }}>See other providers</Link>
          ) : (
            <Link href={`/quote?service=${l.slug}`} className="btn p l pbtn" style={{ flex: 1 }}><Ic n="send" s={18} c="#FFFFFF" />Request a quote</Link>
          )}
        </div>
      }
      bottomNote={own ? "This is your own service. You can't request a quote or message yourself." : asProvider ? "You're signed in as a provider. Booking needs a customer account, which is separate." : paused ? `${first} isn't taking new requests right now.` : "No fixed prices. You approve the quote before work starts."}
    >
      <div style={{ position: "relative", height: 300, marginTop: "calc(-1 * max(env(safe-area-inset-top), 12px))" }}>
        <Photo key={img} src={l.gallery[img] ?? l.image} alt={l.title} className="ph fade-in" style={{ position: "absolute", inset: 0 }} sizes="480px" priority />
        <div style={{ position: "absolute", left: 24, right: 24, top: "max(env(safe-area-inset-top), 16px)", display: "flex", gap: 10 }}>
          <Link href="/services" className="cbtn" aria-label="Back to services" style={{ border: "none" }}><Ic n="arrowLeft" s={20} c="#0B1F3A" /></Link>
          <span style={{ flex: 1 }} />
          <button type="button" className="cbtn" style={{ border: "none" }} aria-pressed={fav} aria-label={fav ? "Remove from saved" : "Save"} onClick={() => { toggleFavorite(l.slug); toast(fav ? "Removed from saved" : "Saved to favourites"); }}>
            <Ic n="heart" s={20} c={fav ? "#E5484D" : "#0B1F3A"} f={fav ? "#E5484D" : "none"} />
          </button>
          <button
            type="button"
            className="cbtn"
            style={{ border: "none" }}
            aria-label="Share"
            onClick={async () => {
              const data = { title: l.title, text: `${l.title} by ${p.name} on Alihome`, url: window.location.href };
              if (navigator.share) await navigator.share(data).catch(() => undefined);
              else {
                await navigator.clipboard?.writeText(data.url);
                toast("Link copied");
              }
            }}
          >
            <Ic n="upload" s={20} c="#0B1F3A" />
          </button>
        </div>
        <div className="dots" style={{ position: "absolute", left: 0, right: 0, bottom: 34, justifyContent: "center" }}>
          {l.gallery.length > 1 && l.gallery.map((g, n) => (
            <button key={n} type="button" aria-label={`Photo ${n + 1}`} onClick={() => setImg(n)} style={{ display: "flex", padding: 4 }}>
              <i className={n === img ? "a" : ""} style={n === img ? undefined : { background: "rgba(255,255,255,.7)" }} />
            </button>
          ))}
        </div>
      </div>
      <article className="m-body" style={{ background: "#F7F9FB", borderRadius: "24px 24px 0 0", marginTop: -24, paddingTop: 20, gap: 18, position: "relative" }}>
        <div>
          <div style={{ display: "flex", gap: 8 }}>
            <span className="badge b-teal">Cleaning</span>
            <span className="badge b-gray">{state.location}</span>
          </div>
          <h1 style={{ font: "700 22px/30px Plus Jakarta Sans", letterSpacing: "-.01em", marginTop: 10 }}>{l.title}</h1>
          <div className="r" style={{ fontSize: 13, marginTop: 4 }}><Star s={14} /><b>{rate(l.rating)}</b>{l.reviews} reviews · {p.jobs} jobs done</div>
        </div>
        <div className="m-card" style={{ padding: 14, display: "flex", gap: 12, alignItems: "center" }}>
          <Avatar src={p.avatar} name={p.name} size={48} verified />
          <div style={{ flex: 1 }}>
            <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>{p.name}</b>
            <div className="small">ID verified · Since {p.since}</div>
          </div>
          {closed ? null : <IconBtn icon="chat" label={`Chat with ${p.name}`} href={`/messages?with=${p.id}&service=${l.slug}`} />}
        </div>
        <section>
          <h2 className="m-label">Areas served</h2>
          <div className="chips">{l.areas.map((a) => <span key={a} className="fchip" style={{ height: 34 }}>{a}</span>)}</div>
        </section>
        <section>
          <h2 className="m-label">About this service</h2>
          <p className="p" style={{ fontSize: 13, lineHeight: "20px" }}>{l.about}</p>
        </section>
        {l.includes.length ? (
        <section>
          <h2 className="m-label">What&apos;s included</h2>
          <ul style={{ listStyle: "none" }}>
            {l.includes.map((i) => <li key={i} className="ckl" style={{ fontSize: 14 }}><Ic n="check" s={18} c="#00A896" w={2.2} />{i}</li>)}
          </ul>
        </section>
        ) : null}
        <PreviousWork slug={l.slug} mobile />
        <section>
          <div className="sh" style={{ marginBottom: 8 }}>
            <h2 className="m-sec-t" style={{ fontSize: 16 }}>Reviews</h2>
            <button type="button" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }} onClick={() => setAll((v) => !v)}>{all ? "Show less" : `See all ${l.reviews}`}</button>
          </div>
          <ul style={{ listStyle: "none" }} className="m-list">
            {(all ? reviews : reviews.slice(0, 2)).map((r) => (
              <li key={r.name + r.text} style={{ display: "flex", gap: 12, padding: "12px 0" }}>
                <Avatar src={r.avatar} name={r.name} size={36} />
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ font: "600 13px/18px Plus Jakarta Sans" }}>{r.name}</b><span className="small">{r.when}</span></div>
                  <div className="stars" role="img" aria-label={`${r.stars} out of 5`}>{[1, 2, 3, 4, 5].map((i) => (i <= r.stars ? <Star key={i} s={12} /> : <Ic key={i} n="starO" s={12} c="#D5DCE4" w={1.6} />))}</div>
                  <p className="p" style={{ fontSize: 13, marginTop: 4, color: "#3B4A60" }}>{r.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </article>
    </MScreen>
  );
}
