"use client";

import { applyLiveListing, applyLiveListings, type LiveListing } from "@/lib/catalog";

/** Each list from the server is taken once: the browser's own, newer copy must not be put back to an older one. */
const taken = new WeakSet<LiveListing[]>();

/**
 * Gives the browser the service this page is about (`listing`), or every service that can be booked (`all`), before
 * its parts render. The browser's catalog loads a moment after the page opens; without this the first paint had
 * no real services in it, or the wrong ones.
 */
export function CatalogSeed({ listing, all, children }: { listing?: LiveListing | null; all?: LiveListing[] | null; children: React.ReactNode }) {
  if (all && !taken.has(all)) {
    taken.add(all);
    applyLiveListings(all);
  }
  if (listing) applyLiveListing(listing);
  return <>{children}</>;
}
