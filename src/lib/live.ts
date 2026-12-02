"use client";

/**
 * Read-side hooks over the shared store for what the admin controls: live states and areas,
 * categories, home banners, provider suspensions, blocked customers and published reviews.
 * With the backend these map to GET /settings, GET /listings and GET /listings/:slug/reviews.
 */
import { useMemo } from "react";
import type { IconName } from "@/components/design/ic";
import { LAGOS_AREAS, categories as CATALOG_CATEGORIES, reviews as CATALOG_REVIEWS } from "@/lib/catalog";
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

export function useCategories(): { name: string; icon: IconName; live: boolean }[] {
  const cats = useStore().state.db.settings.categories.map((c) => ({ name: c.name, icon: c.icon as IconName, live: c.live }));
  return [...cats, CATALOG_CATEGORIES.at(-1)!];
}

export function useBanners() {
  return useStore().state.db.settings.banners.filter((b) => b.status === "active");
}

/** Provider ids that customers can't book right now (suspended or rejected by admin). */
export function useUnavailableProviders(): Set<string> {
  const list = useStore().state.db.admin.providers;
  return useMemo(() => new Set(list.filter((p) => p.status === "suspended" || p.status === "rejected").map((p) => p.id)), [list]);
}

export function useBlocked(): boolean {
  const { state } = useStore();
  return state.db.admin.blocked.includes(ME);
}

export type PublicReview = { name: string; avatar?: string; when: string; text: string; stars: number };

/** Published (not hidden) reviews for a listing, newest first, padded with the catalog's sample reviews. */
export function useListingReviews(slug: string): PublicReview[] {
  const { state } = useStore();
  const db = state.db;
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
