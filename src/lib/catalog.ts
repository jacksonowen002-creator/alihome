import { PAY_NAME } from "@/lib/pay-provider";
import type { IconName } from "@/components/design/ic";
import { LIVE } from "@/lib/mode";

/** Public catalog content, taken from the Phase 1 design frames. Replace with API reads later. */

export const SITE = {
  name: "Alihome",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://alihome.ng",
  description:
    "Book trusted, ID-verified home cleaners in Lagos. Request a free official quotation, approve it and pay safely: Alihome holds the money until the job is done.",
};

export const STATES = [
  { name: "Lagos", live: true },
  { name: "Abuja (FCT)", live: false },
  { name: "Rivers", live: false },
  { name: "Oyo", live: false },
  { name: "Ogun", live: false },
];
export const LAGOS_AREAS = ["Lekki", "Ikoyi", "Victoria Island", "Ikeja", "Yaba", "Surulere"];

export type ServiceType = "home" | "deep" | "office";
/** Areas are added on the admin desk (Locations), so any name is possible. */
export type Area = string;

export type Provider = {
  id: string;
  name: string;
  short: string;
  avatar: string;
  rating: number;
  since: number;
  replies: string;
  jobs: number;
};

export type Listing = {
  slug: string;
  title: string;
  type: ServiceType;
  providerId: string;
  rating: number;
  reviews: number;
  areas: Area[];
  areaLabel: string;
  image: string;
  gallery: string[];
  photos: number;
  availableThisWeek: boolean;
  about: string;
  includes: string[];
  /** Before and after photos of jobs the provider has finished. */
  work?: { before: string; after: string; caption: string }[];
  /** Live mode: not on offer right now (paused, removed, or only in the static catalog). Old bookings still show it. */
  hidden?: boolean;
};

export const providers: Provider[] = [
  { id: "adaeze-okonkwo", name: "Adaeze Okonkwo", short: "Adaeze O.", avatar: "/design/av1.jpg", rating: 4.9, since: 2024, replies: "Replies in about 1 hr", jobs: 310 },
  { id: "tunde-bakare", name: "Tunde Bakare", short: "Tunde B.", avatar: "/design/av2.jpg", rating: 4.8, since: 2024, replies: "Replies in about 2 hrs", jobs: 204 },
  { id: "funmi-adeyemi", name: "Funmi Adeyemi", short: "Funmi A.", avatar: "/design/av3.jpg", rating: 4.9, since: 2025, replies: "Replies in about 1 hr", jobs: 158 },
  { id: "chinedu-eze", name: "Chinedu Eze", short: "Chinedu E.", avatar: "/design/av4.jpg", rating: 4.7, since: 2024, replies: "Replies in about 3 hrs", jobs: 121 },
  { id: "zainab-bello", name: "Zainab Bello", short: "Zainab B.", avatar: "/design/av5.jpg", rating: 4.8, since: 2025, replies: "Replies in about 1 hr", jobs: 176 },
  { id: "emeka-nwosu", name: "Emeka Nwosu", short: "Emeka N.", avatar: "/design/av4.jpg", rating: 4.9, since: 2024, replies: "Replies in about 1 hr", jobs: 214 },
];

const STANDARD_INCLUDES = [
  "Dusting and surface wiping",
  "Kitchen counters and appliances (outside)",
  "Bathroom and toilet cleaning",
  "Mopping and vacuuming",
  "Bed making and trash removal",
];

export const listings: Listing[] = [
  {
    slug: "standard-home-cleaning",
    title: "Standard home cleaning",
    type: "home",
    providerId: "adaeze-okonkwo",
    rating: 4.9,
    reviews: 128,
    areas: ["Lekki", "Ikoyi", "Victoria Island", "Ajah"],
    areaLabel: "Lekki, Ikoyi",
    image: "/design/banner_cleaner.jpg",
    gallery: ["/design/banner_cleaner.jpg", "/design/offer_living.jpg", "/design/pop_bathroom.jpg"],
    photos: 12,
    availableThisWeek: true,
    about:
      "Dusting, mopping, kitchen and bathroom surfaces, bed making and trash removal. Bring-your-own supplies or I can bring mine. Tell me the size of your home for an official quote.",
    includes: STANDARD_INCLUDES,
  },
  {
    slug: "kitchen-deep-clean",
    title: "Kitchen deep clean",
    type: "deep",
    providerId: "tunde-bakare",
    rating: 4.8,
    reviews: 96,
    areas: ["Ikeja", "Yaba"],
    areaLabel: "Ikeja, Yaba",
    image: "/design/offer_kitchen.jpg",
    gallery: ["/design/offer_kitchen.jpg", "/design/offer_living.jpg", "/design/pop_bathroom.jpg"],
    photos: 9,
    availableThisWeek: true,
    about:
      "Degreasing of cabinets, hob, extractor hood and tiles, inside-the-fridge clean on request and floor scrubbing. Send photos of your kitchen and I will quote you officially.",
    includes: ["Degreasing hob, hood and splashback", "Cabinet fronts and handles", "Inside fridge and microwave (on request)", "Sink and tap descaling", "Floor scrub and mop"],
  },
  {
    slug: "office-workspace-cleaning",
    title: "Office & workspace cleaning",
    type: "office",
    providerId: "chinedu-eze",
    rating: 4.7,
    reviews: 64,
    areas: ["Victoria Island"],
    areaLabel: "Victoria Island",
    image: "/design/office_clean.jpg",
    gallery: ["/design/office_clean.jpg", "/design/offer_living.jpg", "/design/banner_cleaner.jpg"],
    photos: 8,
    availableThisWeek: true,
    about:
      "After-hours or weekend cleaning for offices and co-working spaces: desks, meeting rooms, kitchenette and washrooms. Tell me the floor area and number of desks for an official quote.",
    includes: ["Desks, screens and phones wiped", "Meeting rooms and reception", "Kitchenette and washrooms", "Vacuuming and mopping", "Bins emptied and relined"],
  },
  {
    slug: "bathroom-tiles",
    title: "Bathroom & tiles",
    type: "deep",
    providerId: "zainab-bello",
    rating: 4.9,
    reviews: 86,
    areas: ["Surulere", "Yaba"],
    areaLabel: "Surulere, Yaba",
    image: "/design/pop_bathroom.jpg",
    gallery: ["/design/pop_bathroom.jpg", "/design/offer_kitchen.jpg", "/design/banner_cleaner.jpg"],
    photos: 10,
    availableThisWeek: true,
    about:
      "Limescale and mould removal, grout scrubbing, glass and chrome polishing and toilet sanitising. Tell me how many bathrooms you have for an official quote.",
    includes: ["Tile and grout scrub", "Limescale and mould treatment", "Shower glass and chrome polish", "Toilet and sink sanitising", "Floor and drain clean"],
  },
  {
    slug: "deep-home-cleaning",
    title: "Deep home cleaning",
    type: "deep",
    providerId: "emeka-nwosu",
    rating: 4.9,
    reviews: 128,
    areas: ["Lekki", "Ikoyi", "Victoria Island", "Ajah"],
    areaLabel: "Lekki, Ikoyi, V.I.",
    image: "/design/banner_cleaner.jpg",
    gallery: ["/design/banner_cleaner.jpg", "/design/pop_bathroom.jpg", "/design/offer_kitchen.jpg"],
    photos: 9,
    availableThisWeek: true,
    about:
      "Top-to-bottom clean of every room: kitchen degreasing, bathroom descaling, floors, windows and inside cabinets. I bring eco-friendly supplies and equipment. Tell me the size of your home for an official quote.",
    includes: ["Kitchen degreasing", "Bathroom descaling", "Inside cabinets and wardrobes", "Windows and frames", "Floors scrubbed and mopped"],
  },
  {
    slug: "sofa-upholstery-clean",
    title: "Sofa & upholstery clean",
    type: "deep",
    providerId: "emeka-nwosu",
    rating: 4.8,
    reviews: 52,
    areas: ["Lekki", "Ajah"],
    areaLabel: "Lekki, Ajah",
    image: "/design/pop_sofa.jpg",
    gallery: ["/design/pop_sofa.jpg", "/design/offer_living.jpg", "/design/banner_couple.jpg"],
    photos: 7,
    availableThisWeek: true,
    about:
      "Fabric and leather sofa cleaning with stain treatment, cushions, rugs and mattresses. Send a photo and the number of seats for an official quote.",
    includes: ["Vacuum and pre-treat stains", "Hot-water extraction (fabric)", "Leather clean and condition", "Cushions and throw pillows", "Quick-dry finish"],
  },
  {
    slug: "move-in-move-out-clean",
    title: "Move-in / move-out clean",
    type: "deep",
    providerId: "funmi-adeyemi",
    rating: 4.9,
    reviews: 73,
    areas: ["Ikoyi", "Victoria Island"],
    areaLabel: "Ikoyi, V.I.",
    image: "/design/offer_movein.jpg",
    gallery: ["/design/offer_movein.jpg", "/design/offer_living.jpg", "/design/pop_bathroom.jpg"],
    photos: 11,
    availableThisWeek: true,
    about:
      "A top-to-bottom clean of an empty home before you unpack or hand back the keys: inside cupboards, windows, fittings and floors. Tell me the number of rooms for an official quote.",
    includes: ["Inside cupboards and wardrobes", "Windows, frames and sills", "Light fittings and switches", "Full kitchen and bathroom clean", "Floors scrubbed and mopped"],
  },
];

export const getListing = (slug: string) => listings.find((l) => l.slug === slug) ?? null;
/**
 * A service that has a page of its own. Live mode: only one the API has confirmed. The built-in sample services
 * (and one whose provider was removed) have no page, so an old link can't show a person who isn't on Alihome.
 */
export const getPublicListing = (slug: string) => {
  const l = getListing(slug);
  return l && (!LIVE || l.hidden === false) ? l : null;
};
/**
 * Never empty: a saved booking or chat can name a provider this page hasn't heard about yet (they come from the API a
 * moment after the page opens), and a screen that reads `.name` from nothing takes the whole page down. The stand-in
 * is replaced by the real person as soon as the API answers.
 */
export const getProvider = (id: string): Provider =>
  providers.find((p) => p.id === id) ?? { id, name: "Alihome provider", short: "Provider", avatar: initialsAvatar("Alihome provider"), rating: 0, since: new Date().getFullYear(), replies: "New on Alihome", jobs: 0 };

export const SERVICE_TYPES: { id: "all" | ServiceType; label: string }[] = [
  { id: "all", label: "All cleaning" },
  { id: "home", label: "Home cleaning" },
  { id: "deep", label: "Deep clean" },
  { id: "office", label: "Office cleaning" },
];

/** Provider counts per area shown in the filter (design frame 04). */
export const AREA_COUNTS: [Area, number][] = [
  ["Lekki", 14],
  ["Ikoyi", 9],
  ["Victoria Island", 11],
  ["Ikeja", 8],
  ["Yaba", 6],
  ["Surulere", 5],
];

export const categories: { name: string; icon: IconName; live: boolean }[] = [
  { name: "Cleaning", icon: "sparkles", live: true },
  { name: "Plumbing", icon: "wrench", live: false },
  { name: "Electrical", icon: "zap", live: false },
  { name: "AC Repair", icon: "snowflake", live: false },
  { name: "Painting", icon: "roller", live: false },
  { name: "Pest Control", icon: "bug", live: false },
  { name: "Laundry", icon: "shirt", live: false },
  { name: "More", icon: "grid", live: false },
];

export const offers = [
  { title: "Deep home clean", sub: "Every room, top to bottom", image: "/design/offer_living.jpg", slug: "standard-home-cleaning" },
  { title: "Move-in / move-out clean", sub: "Spotless before you unpack", image: "/design/offer_movein.jpg", slug: "move-in-move-out-clean" },
  { title: "Kitchen deep clean", sub: "Degrease before the festive season", image: "/design/offer_kitchen.jpg", slug: "kitchen-deep-clean" },
];

export const popular = [
  { title: "Home cleaning", rating: 4.8, reviews: 120, areas: "Lekki, Ikoyi", image: "/design/banner_cleaner.jpg", slug: "standard-home-cleaning" },
  { title: "Bathroom clean", rating: 4.9, reviews: 86, areas: "Victoria Island", image: "/design/pop_bathroom.jpg", slug: "bathroom-tiles" },
  { title: "Sofa cleaning", rating: 4.7, reviews: 64, areas: "Ikeja, Yaba", image: "/design/pop_sofa.jpg", slug: "sofa-upholstery-clean" },
  { title: "Kitchen clean", rating: 4.8, reviews: 152, areas: "Surulere, Yaba", image: "/design/offer_kitchen.jpg", slug: "kitchen-deep-clean" },
];

export const topProviders = [
  { name: "Adaeze O.", avatar: "/design/av1.jpg", rating: 4.9, area: "Lekki", slug: "standard-home-cleaning" },
  { name: "Tunde B.", avatar: "/design/av2.jpg", rating: 4.8, area: "Ikeja", slug: "kitchen-deep-clean" },
  { name: "Funmi A.", avatar: "/design/av3.jpg", rating: 4.9, area: "Yaba", slug: "move-in-move-out-clean" },
  { name: "Chinedu E.", avatar: "/design/av4.jpg", rating: 4.7, area: "Surulere", slug: "office-workspace-cleaning" },
  { name: "Zainab B.", avatar: "/design/av5.jpg", rating: 4.8, area: "V.I.", slug: "bathroom-tiles" },
];

export const steps: { title: string; body: string; icon: IconName }[] = [
  { title: "Request", body: "Describe the job, add photos and pick a date.", icon: "send" },
  { title: "Chat", body: "Talk to verified providers in the app or call them.", icon: "chat" },
  { title: "Get a quotation", body: "Get an official quotation and approve it. No fixed prices.", icon: "quote" },
  { title: "Pay safely", body: `Pay via ${PAY_NAME}. We hold it until you confirm the job is done.`, icon: "wallet" },
];

export const reviews = [
  { name: "Ada O.", avatar: "/design/cust_ada.jpg", when: "2 days ago", text: "Very thorough and polite. My kitchen has never looked this good!" },
  { name: "Funmi A.", avatar: "/design/av3.jpg", when: "1 week ago", text: "Came on time, sent a clear quote and finished in one visit." },
  { name: "Zainab B.", avatar: "/design/av5.jpg", when: "2 weeks ago", text: "Professional and friendly. The bathroom tiles look brand new." },
];

/**
 * Live mode: ratings and review counts come from the API (real reviews only). The catalog keeps the
 * copy, photos and layout; these numbers are overwritten in place after each load.
 */
export type LiveListing = {
  slug: string;
  rating: number;
  reviews: number;
  provider: { id: string; name?: string; avatarUrl?: string | null };
  title?: string;
  category?: string;
  about?: string;
  includes?: string[];
  areas?: string[];
  image?: string | null;
  gallery?: string[];
  work?: { before: string; after: string; caption: string }[];
};

/** A plain avatar with the person's initials, for providers without a photo (no stock face standing in for them). */
export function initialsAvatar(name: string) {
  const ini = name.split(/\s+/).map((p) => p[0] ?? "").slice(0, 2).join("").toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#E6F6F4"/><text x="48" y="58" font-family="Arial,sans-serif" font-size="34" font-weight="700" fill="#00877A" text-anchor="middle">${ini.replace(/[^A-Z]/g, "")}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Catalog id for a provider that only exists in the API (approved on the admin desk). */
export const liveProviderId = (apiId: string) => `p-${apiId}`;

/** The name and photo a provider has now. */
function applyLivePerson(p: Provider, x: { name?: string; avatarUrl?: string | null }) {
  const before = p.name + p.avatar;
  if (x.name && x.name !== p.name) {
    const [f = x.name, l] = x.name.split(" ");
    Object.assign(p, { name: x.name, short: `${f}${l ? ` ${l[0]}.` : ""}`, avatar: x.avatarUrl || initialsAvatar(x.name) });
  } else if (x.avatarUrl) p.avatar = x.avatarUrl;
  if (before !== p.name + p.avatar) rememberLiveProviders();
}

/**
 * Providers that only exist in the API are kept in the browser between visits, so a reload shows their names at once
 * instead of a stand-in until the API answers. Names and photos only, the same ones their public service pages show.
 */
const SAVED_PROVIDERS = "alihome:providers:v1";
function rememberLiveProviders() {
  if (typeof localStorage === "undefined") return;
  try {
    const rows = providers.filter((p) => p.id.startsWith("p-")).slice(-200).map((p) => ({ id: p.id, name: p.name, avatar: p.avatar.startsWith("data:") ? "" : p.avatar }));
    localStorage.setItem(SAVED_PROVIDERS, JSON.stringify(rows));
  } catch {
    // Storage is full or switched off: the stand-in name shows for a moment after a reload, nothing else changes.
  }
}

/** Called once when the page reads its saved state, before any screen that needs the names is drawn. */
export function restoreLiveProviders() {
  if (typeof localStorage === "undefined") return;
  try {
    const rows = JSON.parse(localStorage.getItem(SAVED_PROVIDERS) || "[]") as { id?: unknown; name?: unknown; avatar?: unknown }[];
    for (const r of Array.isArray(rows) ? rows : []) {
      if (typeof r.id !== "string" || !/^p-[0-9a-f-]{36}$/.test(r.id) || typeof r.name !== "string" || !r.name || providers.some((p) => p.id === r.id)) continue;
      const name = r.name.slice(0, 80);
      const [f = name, l] = name.split(" ");
      // Only photos served by this site's own API are restored; anything else falls back to initials.
      const avatar = typeof r.avatar === "string" && r.avatar.startsWith("/v1/files/") ? r.avatar : initialsAvatar(name);
      providers.push({ id: r.id, name, short: `${f}${l ? ` ${l[0]}.` : ""}`, avatar, rating: 0, since: new Date().getFullYear(), replies: "New on Alihome", jobs: 0 });
    }
  } catch {
    // Unreadable copy: start without it.
  }
}

/** Adds a provider that only exists in the API to the catalog (once). Returns its catalog id. */
export function registerLiveProvider(x: { id: string; name?: string; avatarUrl?: string | null }) {
  const pid = liveProviderId(x.id);
  const known = providers.find((p) => p.id === pid);
  if (known) applyLivePerson(known, x);
  else {
    const name = x.name ?? "Alihome provider";
    const [f = name, l] = name.split(" ");
    providers.push({ id: pid, name, short: `${f}${l ? ` ${l[0]}.` : ""}`, avatar: x.avatarUrl || initialsAvatar(name), rating: 0, since: new Date().getFullYear(), replies: "New on Alihome", jobs: 0 });
    rememberLiveProviders();
  }
  return pid;
}

/** One service fetched on its own (its page is opened before the cached list has it). */
export function applyLiveListing(x: LiveListing) {
  addLiveListing(x);
  const l = listings.find((y) => y.slug === x.slug);
  if (l) Object.assign(l, { hidden: false, rating: x.reviews ? x.rating : 0, reviews: x.reviews });
}

/** The provider's latest words, areas and photos. What the API leaves empty keeps the catalog's copy. */
function updateListing(l: Listing, x: LiveListing) {
  if (x.title) l.title = x.title;
  if (x.about) l.about = x.about;
  if (x.includes?.length) l.includes = x.includes;
  if (x.areas?.length) {
    const same = x.areas.length === l.areas.length && x.areas.every((a) => l.areas.includes(a as Area));
    if (!same) Object.assign(l, { areas: x.areas, areaLabel: x.areas.slice(0, 2).join(", ") });
  }
  const g = x.gallery?.length ? x.gallery : x.image ? [x.image] : null;
  if (g) Object.assign(l, { image: g[0]!, gallery: g, photos: g.length });
  if (x.work) l.work = x.work;
  const p = providers.find((y) => y.id === l.providerId);
  if (p) applyLivePerson(p, x.provider);
}

/**
 * Live mode: a service the static catalog doesn't know (a provider approved on the admin desk) is added from the
 * API's copy, so it can be browsed, opened and booked like the others.
 */
function addLiveListing(x: LiveListing) {
  const known = listings.find((l) => l.slug === x.slug);
  if (known) return updateListing(known, x);
  if (!x.title) return;
  const pid = registerLiveProvider(x.provider);
  const image = x.image || x.gallery?.[0] || "/design/banner_cleaner.jpg";
  const g = x.gallery?.length ? x.gallery : [image];
  const areas = (x.areas ?? []) as Area[];
  const t = x.title.toLowerCase();
  listings.push({
    slug: x.slug,
    title: x.title,
    type: t.includes("office") ? "office" : t.includes("deep") ? "deep" : "home",
    providerId: pid,
    rating: 0,
    reviews: 0,
    areas,
    areaLabel: areas.slice(0, 2).join(", ") || "Lagos",
    image,
    gallery: g,
    photos: g.length,
    availableThisWeek: true,
    about: x.about ?? "",
    includes: x.includes ?? [],
    work: x.work ?? [],
  });
}
// Live mode starts from zero (shown as "New") until the API says otherwise, so no made-up numbers
// flash on first paint or on the server render. The built-in sample services stay out of sight until the API
// lists a service with the same link.
if (LIVE) {
  for (const l of listings) Object.assign(l, { rating: 0, reviews: 0, hidden: true });
  for (const p of providers) Object.assign(p, { rating: 0, jobs: 0 });
}

export function applyLiveListings(live: LiveListing[]) {
  for (const x of live) addLiveListing(x);
  for (const l of listings) l.hidden = !live.some((x) => x.slug === l.slug);
  const totals = new Map<string, { stars: number; count: number }>();
  for (const x of live) {
    const l = listings.find((y) => y.slug === x.slug);
    if (!l) continue;
    l.rating = x.reviews ? x.rating : 0;
    l.reviews = x.reviews;
    const t = totals.get(l.providerId) ?? { stars: 0, count: 0 };
    t.stars += l.rating * x.reviews;
    t.count += x.reviews;
    totals.set(l.providerId, t);
  }
  for (const [id, t] of totals) {
    const p = providers.find((x) => x.id === id);
    if (!p) continue;
    p.rating = t.count ? Math.round((t.stars / t.count) * 10) / 10 : 0;
    // Every review belongs to a finished job, so this never overstates the work done on Alihome.
    p.jobs = t.count;
  }
}
