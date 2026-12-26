import { API_ORIGIN } from "@/lib/api-origin";
import { applyLiveListing, applyLiveListings, type LiveListing } from "@/lib/catalog";
import { LIVE } from "@/lib/mode";

/**
 * Server side, live mode: adds services from the API to the catalog before rendering, so a provider approved on
 * the admin desk has a real service page (and the numbers in the HTML are the API's). Cached for a minute; a service
 * the cached list doesn't have yet (`slug`) is asked for on its own, so a new page works right after approval.
 */
export async function loadLiveCatalog(slug?: string): Promise<LiveListing | null> {
  return (await loadLiveService(slug)).listing;
}

/**
 * The same, and it also says whether the API answered. `answered` with no listing means the service doesn't exist
 * (any more); not `answered` means we couldn't ask, which is not a reason to tell a visitor the page is gone.
 */
export async function loadLiveService(slug?: string): Promise<{ listing: LiveListing | null; answered: boolean; all: LiveListing[] | null }> {
  if (!LIVE || !API_ORIGIN) return { listing: null, answered: false, all: null };
  let answered = false;
  let list: LiveListing[] | null = null;
  try {
    const r = await fetch(`${API_ORIGIN}/v1/catalog/listings`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(5000) });
    const all = r.ok ? ((await r.json()) as { listings: LiveListing[] }).listings : [];
    if (r.ok) applyLiveListings((list = all));
    if (!slug || !/^[a-z0-9-]{1,80}$/.test(slug)) return { listing: null, answered: r.ok, all: list };
    const known = all.find((l) => l.slug === slug);
    if (known) return { listing: known, answered: true, all: list };
    const one = await fetch(`${API_ORIGIN}/v1/catalog/listings/${slug}`, { next: { revalidate: 30 }, signal: AbortSignal.timeout(5000) });
    answered = one.ok || one.status === 404;
    if (!one.ok) return { listing: null, answered, all: list };
    const { listing } = (await one.json()) as { listing: LiveListing };
    applyLiveListing(listing);
    return { listing, answered: true, all: list };
  } catch {
    // The API is unreachable: the catalog keeps what it already had; the browser loads the live data again.
  }
  return { listing: null, answered, all: list };
}
