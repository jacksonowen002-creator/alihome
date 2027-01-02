/**
 * Meta (Facebook/Instagram) and TikTok ad pixels: which ads bring visits, service views, sign-ups,
 * cleaning requests and paid bookings. Five events only, sent by this file. Names, phones, emails, addresses and messages are never passed to them, and
 * Meta's own automatic collection (button texts, form fields) is switched off.
 * The ids are public. They are set where the live site is built (deploy/web.Dockerfile), so tests, local work and
 * copies of the site never count as real visitors.
 */
const META_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "";
const TIKTOK_ID = process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID ?? "";
export const PIXELS = Boolean(META_ID || TIKTOK_ID);

type Queue = unknown[] & Record<string, unknown>;
type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...args: unknown[]) => void; queue: unknown[]; push: unknown; loaded: boolean; version: string; disablePushState: boolean; allowDuplicatePageViews: boolean };
type Ttq = Queue & { page: () => void; track: (event: string, data?: object, options?: object) => void };
type PixelWindow = Window & { fbq?: Fbq; _fbq?: Fbq; ttq?: Ttq; TiktokAnalyticsObject?: string };

function addScript(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

/** Meta's base code: calls wait in a queue until its script has loaded. */
function meta(w: PixelWindow): Fbq | null {
  if (!META_ID) return null;
  if (w.fbq) return w.fbq;
  const f = ((...args: unknown[]) => (f.callMethod ? f.callMethod(...args) : f.queue.push(args))) as Fbq;
  f.queue = [];
  f.push = f;
  f.loaded = true;
  f.version = "2.0";
  // Page visits are sent by pageView(), which leaves out the private pages.
  f.disablePushState = true;
  // Pages open without a reload here; by default Meta counts only the first one.
  f.allowDuplicatePageViews = true;
  w.fbq = w._fbq = f;
  f("set", "autoConfig", false, META_ID);
  f("init", META_ID);
  addScript("https://connect.facebook.net/en_US/fbevents.js");
  return f;
}

const TTQ_METHODS = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie", "holdConsent", "revokeConsent", "grantConsent"];

/** TikTok's base code, same idea. */
function tiktok(w: PixelWindow): Ttq | null {
  if (!TIKTOK_ID) return null;
  if (w.ttq) return w.ttq;
  const src = "https://analytics.tiktok.com/i18n/pixel/events.js";
  const defer = (q: Queue) => {
    for (const m of TTQ_METHODS) q[m] = (...args: unknown[]) => void q.push([m, ...args]);
    return q;
  };
  w.TiktokAnalyticsObject = "ttq";
  const q = defer([] as unknown as Queue) as Ttq;
  const own = [] as unknown as Queue;
  own._u = src;
  Object.assign(q, {
    methods: TTQ_METHODS,
    setAndDefer: (t: Queue, m: string) => void (t[m] = (...args: unknown[]) => void t.push([m, ...args])),
    instance: (id: string) => defer((q._i as Record<string, Queue>)[id] ?? ([] as unknown as Queue)),
    _i: { [TIKTOK_ID]: own },
    _t: { [TIKTOK_ID]: Date.now() },
    _o: { [TIKTOK_ID]: {} },
  });
  w.ttq = q;
  addScript(`${src}?sdkid=${TIKTOK_ID}&lib=ttq`);
  return q;
}

/** An ad blocker or a pixel's own error must never break a page. */
function send(fn: (w: PixelWindow) => void) {
  if (!PIXELS || typeof window === "undefined") return;
  try {
    fn(window as PixelWindow);
  } catch {
    // Not counted.
  }
}

/** The customer site and the provider application. Never the admin desk or a provider's own dashboard. */
const counted = (path: string) => !/^\/(admin|provider|demo)(\/|$)/.test(path) || path.startsWith("/provider/join");

export function pageView(path: string) {
  if (!counted(path)) return;
  send((w) => {
    meta(w)?.("track", "PageView");
    tiktok(w)?.page();
  });
}

/** A new customer account was made (not a log in). */
export function signedUp() {
  send((w) => {
    meta(w)?.("track", "CompleteRegistration");
    tiktok(w)?.track("CompleteRegistration");
  });
}

/** Someone opened a service's page. */
export function viewedService(s: { slug: string; title: string }) {
  send((w) => {
    meta(w)?.("track", "ViewContent", { content_name: s.title, content_ids: [s.slug] });
    tiktok(w)?.track("ViewContent", { content_type: "product", content_id: s.slug, content_name: s.title });
  });
}

/** A customer sent a request to a provider. What they wrote, their address and photos stay here. */
export function requested(bookingId: string, slug: string) {
  send((w) => {
    meta(w)?.("track", "Lead", { content_ids: [slug] }, { eventID: bookingId });
    tiktok(w)?.track("Lead", { content_type: "product", content_id: slug }, { event_id: bookingId });
  });
}

/** A customer paid for a booking. Counted once per payment, also when the page is reloaded. */
export function booked(reference: string, amount: number) {
  send((w) => {
    const key = `ah_px_${reference}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
    const value = { value: amount, currency: "NGN" };
    meta(w)?.("track", "Purchase", value, { eventID: reference });
    tiktok(w)?.track("Purchase", value, { event_id: reference });
  });
}
