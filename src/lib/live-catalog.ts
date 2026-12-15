import { API_ORIGIN } from "@/lib/api-origin";
import { applyLiveListing, applyLiveListings, type LiveListing } from "@/lib/catalog";
import { LIVE } from "@/lib/mode";

/**
 * Server side, live mode: adds services from the API to the catalog before rendering, so a provider approved on
 * the admin desk has a real service page (and the numbers in the HTML are the API's). Cached for a minute; a service
 * the cached list doesn't have yet (`slug`) is asked for on its own, so a new page works right after approval.
 */
export async function loadLiveCatalog(slug?: string): Promise<LiveListing | null> {
  if (!LIVE || !API_ORIGIN) return null;
  try {
    const r = await fetch(`${API_ORIGIN}/v1/catalog/listings`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(5000) });
    const all = r.ok ? ((await r.json()) as { listings: LiveListing[] }).listings : [];
    if (r.ok) applyLiveListings(all);
    if (!slug || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
    const known = all.find((l) => l.slug === slug);
    if (known) return known;
    const one = await fetch(`${API_ORIGIN}/v1/catalog/listings/${slug}`, { next: { revalidate: 30 }, signal: AbortSignal.timeout(5000) });
    if (!one.ok) return null;
    const { listing } = (await one.json()) as { listing: LiveListing };
    applyLiveListing(listing);
    return listing;
  } catch {
    // The API is unreachable: render the static catalog; the browser loads the live data again.
  }
  return null;
}
