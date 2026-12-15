"use client";

import { applyLiveListing, type LiveListing } from "@/lib/catalog";

/**
 * Gives the browser the service this page is about before its parts render. The browser's catalog starts with the
 * built-in services and loads the rest a moment later; a service added by a provider isn't in it yet.
 */
export function CatalogSeed({ listing, children }: { listing: LiveListing | null; children: React.ReactNode }) {
  if (listing) applyLiveListing(listing);
  return <>{children}</>;
}
