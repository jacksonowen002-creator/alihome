"use client";

import { rate } from "@/lib/data/view";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Star, Verified } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { useProviderCounts, useUnavailableProviders } from "@/lib/live";
import { LIVE } from "@/lib/mode";
import { SERVICE_TYPES, getProvider, listings, type Area, type ServiceType } from "@/lib/catalog";
import { useStore } from "@/lib/store";

const SORTS = [
  { id: "top", label: "Top rated" },
  { id: "reviews", label: "Most reviews" },
  { id: "name", label: "Name A–Z" },
] as const;
type SortId = (typeof SORTS)[number]["id"];

const H = { font: "700 14px/20px Plus Jakarta Sans", marginBottom: 6 } as const;

function SortMenu({ value, onChange }: { value: SortId; onChange: (v: SortId) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button type="button" className="fchip" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {SORTS.find((s) => s.id === value)!.label}
        <Ic n="chevronDown" s={14} c="#6B7A90" />
      </button>
      {open ? (
        <ul role="listbox" aria-label="Sort by" className="wcard fade-in" style={{ position: "absolute", right: 0, top: 44, width: 180, padding: 6, zIndex: 10, listStyle: "none", boxShadow: "0 16px 40px rgba(11,31,58,.14)" }}>
          {SORTS.map((s) => (
            <li
              key={s.id}
              role="option"
              aria-selected={s.id === value}
              tabIndex={0}
              className="pnav"
              style={{ height: 38, fontWeight: s.id === value ? 700 : 500, color: s.id === value ? "#00877A" : undefined }}
              onClick={() => { onChange(s.id); setOpen(false); }}
              onKeyDown={(e) => e.key === "Enter" && (onChange(s.id), setOpen(false))}
            >
              {s.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function ServicesBrowser() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { toast } = useStore();

  const q = params.get("q")?.trim() ?? "";
  const type = (params.get("type") as "all" | ServiceType) || "all";
  const areasParam = params.get("areas") ?? "";
  const areas = useMemo(() => areasParam.split(",").filter(Boolean) as Area[], [areasParam]);
  const off = useUnavailableProviders();
  // Live: new providers have no reviews yet, so the list starts at any rating.
  const minRating = LIVE ? (params.get("rating") === "4.5" ? 4.5 : 0) : params.get("rating") === "any" ? 0 : 4.5;
  const counts = useProviderCounts();
  const available = params.get("available") !== "0";
  const sort = (params.get("sort") as SortId) || "top";
  const [saved, setSaved] = useState<string[]>([]);

  function update(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    const s = next.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  }
  const toggleArea = (a: Area) => {
    const set = areas.includes(a) ? areas.filter((x) => x !== a) : [...areas, a];
    update({ areas: set.length ? set.join(",") : null });
  };

  const results = useMemo(() => {
    const needle = q.toLowerCase();
    return listings
      .filter((l) => !l.hidden && !off.has(l.providerId))
      .filter((l) => type === "all" || l.type === type)
      .filter((l) => !areas.length || l.areas.some((a) => areas.includes(a)))
      .filter((l) => l.rating >= minRating)
      .filter((l) => !available || l.availableThisWeek)
      .filter((l) => !needle || [l.title, getProvider(l.providerId).name, l.areaLabel, "cleaning"].some((t) => t.toLowerCase().includes(needle)))
      // "Top rated" keeps the catalog ranking (rating, jobs and response time; computed server-side later).
      .sort((a, b) => (sort === "reviews" ? b.reviews - a.reviews : sort === "name" ? a.title.localeCompare(b.title) : listings.indexOf(a) - listings.indexOf(b)));
  }, [q, type, areas, minRating, available, sort, off]);

  const chips: { label: string; clear: () => void }[] = [
    ...(q ? [{ label: `“${q}”`, clear: () => update({ q: null }) }] : []),
    ...(type !== "all" ? [{ label: SERVICE_TYPES.find((t) => t.id === type)!.label, clear: () => update({ type: null }) }] : []),
    ...areas.map((a) => ({ label: a, clear: () => toggleArea(a) })),
    ...(minRating ? [{ label: "4.5 & up", clear: () => update({ rating: LIVE ? null : "any" }) }] : []),
  ];

  return (
    <div className="wrap" style={{ paddingTop: 28, paddingBottom: 64, display: "flex", flexDirection: "column", gap: 22 }}>
      <nav className="crumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <Ic n="chevronRight" s={14} c="#98A4B5" />
        <span>Lagos</span>
        <Ic n="chevronRight" s={14} c="#98A4B5" />
        <b aria-current="page">Cleaning</b>
      </nav>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
        <div>
          <h1 className="wh1" style={{ fontSize: 34, lineHeight: "42px" }}>Cleaning services in Lagos</h1>
          <p className="p" style={{ marginTop: 6 }}>{counts.total} verified provider{counts.total === 1 ? "" : "s"} · quotes are free and there are no fixed prices</p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <span className="small" style={{ fontSize: 13 }}>Sort by</span>
          <SortMenu value={sort} onChange={(v) => update({ sort: v === "top" ? null : v })} />
        </div>
      </div>
      <div style={{ display: "flex", gap: 28, alignItems: "flex-start" }}>
        <aside className="wcard shadow" aria-label="Filters" style={{ width: 280, flex: "none", display: "flex", flexDirection: "column", gap: 14, padding: "20px 22px" }}>
          <div role="group" aria-labelledby="f-type" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <b id="f-type" style={H}>Service type</b>
            {SERVICE_TYPES.map((t) => (
              <label key={t.id} className="ckl" style={{ cursor: "pointer" }}>
                <input type="radio" name="type" className="sr-only" checked={type === t.id} onChange={() => update({ type: t.id === "all" ? null : t.id })} />
                <span className={`radio2${type === t.id ? " a" : ""}`} aria-hidden="true" />
                {t.label}
              </label>
            ))}
          </div>
          <div className="hr" />
          <div role="group" aria-labelledby="f-areas" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <b id="f-areas" style={H}>Areas</b>
            {counts.areas.map(([a, n]) => {
              const on = areas.includes(a);
              return (
                <label key={a} className="ckl" style={{ cursor: "pointer" }}>
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => toggleArea(a)} />
                  <span className={`cbox${on ? " a" : ""}`} aria-hidden="true">{on ? <Ic n="check" s={14} c="#FFFFFF" w={2.4} /> : null}</span>
                  {a}
                  <span>{n}</span>
                </label>
              );
            })}
          </div>
          <div className="hr" />
          <div role="group" aria-labelledby="f-rating" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <b id="f-rating" style={H}>Rating</b>
            {[
              { v: 0, label: "Any rating" },
              { v: 4.5, label: "4.5 & up" },
            ].map((r) => (
              <label key={r.v} className="ckl" style={{ cursor: "pointer" }}>
                <input type="radio" name="rating" className="sr-only" checked={minRating === r.v} onChange={() => update({ rating: LIVE ? (r.v ? "4.5" : null) : r.v ? null : "any" })} />
                <span className={`radio2${minRating === r.v ? " a" : ""}`} aria-hidden="true" />
                <Star s={14} />
                {r.label}
              </label>
            ))}
          </div>
          <div className="hr" />
          <label className="ckl" style={{ fontWeight: 600, cursor: "pointer" }}>
            Available this week
            <input type="checkbox" role="switch" className="sr-only" checked={available} onChange={(e) => update({ available: e.target.checked ? null : "0" })} />
            <span className={`sw-t${available ? "" : " off"}`} style={{ marginLeft: "auto" }} aria-hidden="true" />
          </label>
        </aside>

        <section style={{ flex: 1, display: "flex", flexDirection: "column", gap: 16 }} aria-label="Results">
          {chips.length ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {chips.map((c) => (
                <button key={c.label} type="button" className="fchip t" onClick={c.clear} aria-label={`Remove filter ${c.label}`}>
                  {c.label}
                  <Ic n="close" s={12} c="#00877A" w={2.2} />
                </button>
              ))}
              <button
                type="button"
                style={{ font: "600 13px/36px Plus Jakarta Sans", color: "#00A896", marginLeft: 6 }}
                onClick={() => router.replace(`${pathname}?rating=any`, { scroll: false })}
              >
                Clear all
              </button>
            </div>
          ) : null}
          <p className="sr-only" aria-live="polite">{results.length} services found</p>
          {results.length === 0 ? (
            <div className="wcard shadow" style={{ padding: 48, display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center" }}>
              <div className="ibox" style={{ width: 56, height: 56, borderRadius: 18 }}><Ic n="search" s={24} c="#00A896" /></div>
              <h2 className="h2">No cleaners match these filters</h2>
              <p className="p">Try another area or clear the filters to see every verified provider in Lagos.</p>
              <button type="button" className="btn s" style={{ height: 40, marginTop: 4 }} onClick={() => router.replace(`${pathname}?rating=any`, { scroll: false })}>
                Clear filters
              </button>
            </div>
          ) : (
            <ul style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 20, listStyle: "none" }}>
              {results.map((l) => {
                const p = getProvider(l.providerId);
                const fav = saved.includes(l.slug);
                return (
                  <li key={l.slug} className="scard shadow">
                    <Photo src={l.image} alt={l.title} className="sph" style={{ height: 168, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }} sizes="284px">
                      <span className="tag t-ver shadow">
                        <Verified s={14} />
                        Verified
                      </span>
                      <button
                        type="button"
                        className="cbtn"
                        style={{ width: 34, height: 34, border: "none" }}
                        aria-pressed={fav}
                        aria-label={fav ? `Remove ${l.title} from saved` : `Save ${l.title}`}
                        onClick={() => {
                          setSaved((s) => (fav ? s.filter((x) => x !== l.slug) : [...s, l.slug]));
                          toast(fav ? "Removed from saved" : "Saved to your favourites");
                        }}
                      >
                        <Ic n="heart" s={16} c={fav ? "#E5484D" : "#0B1F3A"} f={fav ? "#E5484D" : "none"} />
                      </button>
                    </Photo>
                    <div className="sbody" style={{ padding: 16, gap: 12 }}>
                      <div className="info" style={{ gap: 8 }}>
                        <h2 className="ct" style={{ fontSize: 16 }}>
                          <Link href={`/services/${l.slug}`}>{l.title}</Link>
                        </h2>
                        <div className="r" style={{ gap: 8 }}>
                          <Photo src={p.avatar} alt="" className="avs" style={{ width: 24, height: 24 }} sizes="24px" />
                          <span style={{ color: "#0B1F3A", fontWeight: 600, fontSize: 13 }}>{p.name}</span>
                        </div>
                        <div className="r">
                          <Star s={14} />
                          <b>{rate(l.rating)}</b>({l.reviews} reviews)
                        </div>
                        <div className="r">
                          <Ic n="pin" s={14} c="#6B7A90" />
                          {l.areaLabel}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <Link href={`/messages?with=${p.id}&service=${l.slug}`} className="btn o" style={{ height: 40, flex: "none", width: 44, padding: 0 }} aria-label={`Chat with ${p.name}`}>
                          <Ic n="chat" s={16} c="#0B1F3A" />
                        </Link>
                        <Link href={`/quote?service=${l.slug}`} className="btn s" style={{ height: 40, flex: 1 }}>
                          Request quote
                        </Link>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
