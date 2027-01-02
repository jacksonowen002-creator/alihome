"use client";

/**
 * Read-side hooks over the shared store for what the admin controls: live states and areas,
 * categories, home banners, provider suspensions, blocked customers and published reviews.
 * With the backend these map to GET /settings, GET /listings and GET /listings/:slug/reviews.
 */
import { useEffect, useMemo, useState } from "react";
import type { IconName } from "@/components/design/ic";
import { LIVE, api } from "@/lib/api/client";
import { AREA_COUNTS, LAGOS_AREAS, type Area, categories as CATALOG_CATEGORIES, getProvider, listings as CATALOG_LISTINGS, popular as CATALOG_POPULAR, providers as CATALOG_PROVIDERS, reviews as CATALOG_REVIEWS, topProviders as CATALOG_TOP } from "@/lib/catalog";
import { fmtAgo } from "@/lib/data/view";
import { ME, useStore } from "@/lib/store";

export function useStates() {
  return useStore().state.db.settings.states;
}

/** Areas for a state (defaults to the user's state, then the first live one). */
export function useAreas(stateName?: string): string[] {
  const { state } = useStore();
  const all = state.db.settings.states;
  const st = all.find((s) => s.name === (stateName ?? state.location)) ?? all.find((s) => s.live);
  return st?.areas.length ? st.areas : LAGOS_AREAS;
}

/** Every area of the live states: where a provider can offer a service. `picked` ones stay on the list even if the admin removed them. */
export function useServiceAreas(picked: string[] = []): string[] {
  const states = useStates();
  return [...new Set([...states.filter((s) => s.live).flatMap((s) => s.areas), ...picked])];
}

export function useCategories(): { name: string; icon: IconName; live: boolean }[] {
  const cats = useStore().state.db.settings.categories.map((c) => ({ name: c.name, icon: c.icon as IconName, live: c.live }));
  return [...cats, CATALOG_CATEGORIES.at(-1)!];
}

export function useBanners() {
  return useStore().state.db.settings.banners.filter((b) => b.status === "active");
}

/**
 * Provider ids that customers can't book right now (suspended or rejected by admin). Live mode: every
 * catalog provider without live listings in the API (only real accounts can receive requests).
 */
export function useUnavailableProviders(): Set<string> {
  const { state } = useStore();
  const list = state.db.admin.providers;
  const live = state.liveProviders;
  return useMemo(() => {
    if (LIVE) {
      // Until the browser has its own answer from the API: the providers of the services the page came with.
      const on = live ?? [...new Set(CATALOG_LISTINGS.filter((l) => l.hidden === false).map((l) => l.providerId))];
      return new Set(CATALOG_PROVIDERS.map((p) => p.id).filter((id) => !on.includes(id)));
    }
    return new Set(list.filter((p) => p.status === "suspended" || p.status === "rejected").map((p) => p.id));
  }, [list, live]);
}

/** The provider profile that belongs to the signed-in customer themselves. Nobody books or messages their own. */
export function useOwnProviders(): Set<string> {
  const { state } = useStore();
  const own = state.signedIn ? state.ownProviders : undefined;
  return useMemo(() => new Set(own ?? []), [own]);
}

/** Provider counts for the services filters. Live mode: counted from the bookable services. */
export function useProviderCounts(): { total: number; areas: [Area, number][] } {
  const off = useUnavailableProviders();
  const states = useStates();
  return useMemo(() => {
    if (!LIVE) return { total: 42, areas: AREA_COUNTS };
    const shown = CATALOG_LISTINGS.filter((l) => !l.hidden && !off.has(l.providerId));
    const per = (a: Area) => new Set(shown.filter((l) => l.areas.includes(a)).map((l) => l.providerId)).size;
    return { total: new Set(shown.map((l) => l.providerId)).size, areas: [...new Set(states.filter((s) => s.live).flatMap((s) => s.areas))].map((a) => [a, per(a)]) };
  }, [off, states]);
}

export function useBlocked(): boolean {
  const { state } = useStore();
  return state.db.admin.blocked.includes(ME);
}

export type PublicReview = { name: string; avatar?: string; when: string; text: string; stars: number };

/**
 * Published (not hidden) reviews for a listing, newest first. Demo mode pads them with the catalog's sample
 * reviews; live mode shows only real reviews from the API.
 */
export function useListingReviews(slug: string): PublicReview[] {
  const { state } = useStore();
  const db = state.db;
  const [fromApi, setFromApi] = useState<PublicReview[]>([]);
  useEffect(() => {
    if (!LIVE) return;
    let alive = true;
    api<{ reviews: { id: string; stars: number; text: string; at: string; by: string }[] }>(null, "GET", `/v1/catalog/listings/${encodeURIComponent(slug)}/reviews`)
      .then((r) => alive && setFromApi(r.reviews.map((x) => ({ name: x.by, when: fmtAgo(x.at), text: x.text, stars: x.stars }))))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [slug]);
  if (LIVE) return fromApi;
  const live = db.bookings
    .filter((b) => b.listingSlug === slug && b.review && !b.review.hidden)
    .sort((a, b) => b.review!.at.localeCompare(a.review!.at))
    .map((b) => {
      const c = db.customers.find((x) => x.id === b.customerId);
      const [first, last] = (c?.name ?? "Customer").split(" ");
      return { name: `${first}${last ? ` ${last[0]}.` : ""}`, avatar: c?.avatar, when: state.hydrated ? fmtAgo(b.review!.at) : "", text: b.review!.text, stars: b.review!.stars };
    });
  const seen = new Set(live.map((r) => r.text));
  return [...live, ...CATALOG_REVIEWS.filter((r) => !seen.has(r.text)).map((r) => ({ ...r, stars: 5 }))];
}

/** Home page "Popular services". Live mode: the services that can really be booked, with their real ratings. */
export function usePopular() {
  const off = useUnavailableProviders();
  if (!LIVE) return CATALOG_POPULAR;
  return CATALOG_LISTINGS.filter((l) => !l.hidden && !off.has(l.providerId)).map((l) => ({ title: l.title, rating: l.rating, reviews: l.reviews, areas: l.areaLabel, image: l.image, slug: l.slug }));
}

/** Home page "Top providers". Live mode: providers with live services only. */
export function useTopProviders() {
  const off = useUnavailableProviders();
  if (!LIVE) return CATALOG_TOP;
  const seen = new Set<string>();
  return CATALOG_LISTINGS.filter((l) => !l.hidden && !off.has(l.providerId) && !seen.has(l.providerId) && seen.add(l.providerId)).map((l) => {
    const p = getProvider(l.providerId);
    return { name: p.short, avatar: p.avatar, rating: p.rating, area: l.areas[0], slug: l.slug };
  });
}
