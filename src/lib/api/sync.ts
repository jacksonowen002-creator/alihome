"use client";

/**
 * Live mode: loads the signed-in people's data from the API and maps it to the shapes the screens
 * already render (src/lib/data/types.ts). The signed-in customer becomes `ME` and the signed-in provider
 * `PRO`, the ids the screens look for; everyone else keeps their API id. Providers seen by a customer
 * take their catalog id from the listing, so names, photos and ratings come from the catalog as before.
 */
import { applyLiveListings, getListing, getProvider, initialsAvatar, registerLiveProvider, type LiveListing } from "@/lib/catalog";
import { ME, PRO } from "@/lib/data/seed";
import type { Address, Booking, Complaint, Customer, DB, Message, Notification, ProviderAccount, ProviderService, Settings, Thread, WalletTx, Work } from "@/lib/data/types";
import { threadId } from "@/lib/data/view";
import { api, type ApiUser, type Role } from "./client";

type Person = { id: string; name: string; avatarUrl: string | null };
type BookingDTO = Omit<Booking, "id"> & { id: string; ref: string; customer: Person; provider: Person; autoReleaseAt?: string; createdAt: string };
type ThreadDTO = { id: string; bookingId: string | null; lastMessageAt: string | null; other: Person; unread: number };
type MessageDTO = Omit<Message, "kind"> & { kind: Message["kind"] | "system" };
type NotificationDTO = Omit<Notification, "audience">;
type ComplaintDTO = Complaint & { ref: string };
type WalletDTO = { available: number; pending: number; held: number; monthEarned: number; transactions: WalletTx[] };
type BankDTO = { id: string; name: string; bank: string; holder: string };
/** One of the provider's own services, whatever its status. */
export type ServiceDTO = { id: string; slug: string; title: string; category: string; about: string; includes: string[]; areas: string[]; photos: string[]; work?: Work[]; status: ProviderService["status"]; reviewNote?: string; rating: number; reviews: number; updatedAt: string };

/** Frontend thread id → API thread id (sending and reading messages needs the API's). */
export const apiThreadId = new Map<string, string>();
/** Catalog provider id (what the screens use) → API user id, from the live listings. Lets a customer start a chat. */
export const apiProviderId = new Map<string, string>();

export type LiveSlice = Pick<DB, "customers" | "addresses" | "bookings" | "threads" | "messages" | "notifications" | "complaints"> & {
  provider: Partial<ProviderAccount> | null;
  /** Provider ids that have live listings in the API (others can't be booked yet). */
  liveProviders: string[];
  /** The signed-in customer's own provider profile, if the same person has one: it can't be booked or messaged. */
  ownProviders: string[];
  /** Site settings saved on the admin desk (null until the desk saves them, or if the call fails). */
  settings: Settings | null;
  /** The signed-in customer's saved services (null for a visitor: theirs stay on the device). */
  favorites: string[] | null;
  /** The customer's email switches. */
  prefs: { email: boolean; offers: boolean } | null;
};

const TABS = ["active", "completed", "cancelled"] as const;

type AppRole = Exclude<Role, "admin">;

/** Pages of 50 read per tab at most, so one account can't keep the app loading for ever. */
const MAX_PAGES = 20;

/** Every booking in a tab, page by page (most people need one request). */
async function tabFor(role: AppRole, tab: (typeof TABS)[number]) {
  const all: BookingDTO[] = [];
  let before: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res: { items: BookingDTO[]; next: string | null } = await api(role, "GET", `/v1/bookings?tab=${tab}&limit=50${before ? `&before=${encodeURIComponent(before)}` : ""}`);
    all.push(...res.items);
    if (!res.next) break;
    before = res.next;
  }
  return all;
}

async function bookingsFor(role: AppRole) {
  return (await Promise.all(TABS.map((tab) => tabFor(role, tab)))).flat();
}

async function load(role: AppRole) {
  const [bookings, inbox, notifications, complaints] = await Promise.all([
    bookingsFor(role),
    // The whole inbox in one request, however many conversations there are.
    api<{ threads: ThreadDTO[]; messages?: MessageDTO[] }>(role, "GET", "/v1/threads?messages=100"),
    api<{ items: NotificationDTO[] }>(role, "GET", "/v1/notifications").then((r) => r.items),
    api<{ complaints: ComplaintDTO[] }>(role, "GET", "/v1/complaints").then((r) => r.complaints ?? []),
  ]);
  return { bookings, threads: inbox.threads, notifications, complaints, messages: inbox.messages ?? [] };
}

export async function loadLive(users: { customer: ApiUser | null; provider: ApiUser | null }): Promise<LiveSlice> {
  const { customer, provider } = users;
  const [c, p, addresses, wallet, banks, listings, settings, favorites, services, own] = await Promise.all([
    customer ? load("customer") : null,
    provider ? load("provider") : null,
    customer ? api<{ addresses: Address[] }>("customer", "GET", "/v1/me/addresses").then((r) => r.addresses) : [],
    provider ? api<WalletDTO>("provider", "GET", "/v1/provider/wallet") : null,
    provider ? api<{ accounts: BankDTO[] }>("provider", "GET", "/v1/provider/banks").then((r) => r.accounts) : [],
    api<{ listings: LiveListing[] }>(null, "GET", "/v1/catalog/listings").catch(() => null),
    api<{ settings: Settings | null }>(null, "GET", "/v1/catalog/settings").then((r) => r.settings).catch(() => null),
    customer ? api<{ favorites: string[] }>("customer", "GET", "/v1/me/favorites").then((r) => r.favorites) : null,
    provider ? api<{ listings: ServiceDTO[] }>("provider", "GET", "/v1/provider/listings").then((r) => r.listings) : [],
    // An older server doesn't have this yet: then nothing is marked, and the server still refuses.
    customer ? api<{ providerId: string | null }>("customer", "GET", "/v1/me/own-provider").then((r) => r.providerId).catch(() => null) : null,
  ]);

  // First, so services and providers that only exist in the API are known below.
  const slugs = listings?.listings ?? null;
  if (slugs) applyLiveListings(slugs);

  // API user id → the id the screens use.
  const provIds = new Map<string, string>();
  for (const b of [...(c?.bookings ?? []), ...(p?.bookings ?? [])]) {
    const fromCatalog = getListing(b.listingSlug)?.providerId;
    if (fromCatalog && !provIds.has(b.provider.id)) provIds.set(b.provider.id, fromCatalog);
  }
  // Providers the customer hasn't booked yet (a chat started from a service page) map through their listings.
  for (const l of listings?.listings ?? []) {
    const fromCatalog = getListing(l.slug)?.providerId;
    if (!fromCatalog) continue;
    apiProviderId.set(fromCatalog, l.provider.id);
    if (!provIds.has(l.provider.id)) provIds.set(l.provider.id, fromCatalog);
  }
  if (provider) provIds.set(provider.id, PRO);
  const cid = (id: string) => (customer && id === customer.id ? ME : id);
  // A provider without a service in the list (paused, or just left) keeps their own name, never someone else's.
  const pid = (id: string, person: Person) => {
    const known = provIds.get(id);
    if (known) return known;
    const added = registerLiveProvider(person);
    provIds.set(id, added);
    apiProviderId.set(added, id);
    return added;
  };

  const customers = new Map<string, Customer>();
  if (customer) {
    const home = addresses.find((a) => a.primary) ?? addresses[0];
    customers.set(ME, { id: ME, name: customer.name, phone: customer.phone ?? "", email: customer.email ?? "", avatar: customer.avatarUrl ?? undefined, state: "Lagos", area: home?.area ?? "Lekki", since: customer.since ?? new Date().toISOString() });
  }
  const addPerson = (x: Person, area = "Lagos", since = new Date().toISOString()) => {
    const id = cid(x.id);
    if (!customers.has(id)) customers.set(id, { id, name: x.name, phone: "", email: "", avatar: x.avatarUrl ?? undefined, state: "Lagos", area, since });
  };

  // Bookings: the customer's view first, so a booking seen from both apps keeps the customer's ids.
  const bookings = new Map<string, Booking>();
  for (const b of [...(c?.bookings ?? []), ...(p?.bookings ?? [])]) {
    if (bookings.has(b.id)) continue;
    addPerson(b.customer, b.area, b.createdAt);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { customer: _c, provider: person, createdAt: _at, autoReleaseAt: _r, ...rest } = b;
    bookings.set(b.id, { ...rest, customerId: cid(b.customerId), providerId: pid(b.providerId, person) });
  }

  // Threads: one per conversation, with each side's unread count.
  apiThreadId.clear();
  const threads = new Map<string, Thread>();
  const threadFor = new Map<string, string>(); // API thread id → frontend thread id
  const addThreads = (list: ThreadDTO[], role: AppRole) => {
    for (const t of list) {
      let id = threadFor.get(t.id);
      if (!id) {
        const booking = t.bookingId ? bookings.get(t.bookingId) : undefined;
        const customerId = role === "customer" ? ME : cid(t.other.id);
        const providerId = role === "provider" ? PRO : (booking?.providerId ?? pid(t.other.id, t.other));
        if (role === "provider") addPerson(t.other);
        id = threadId(customerId, providerId);
        threadFor.set(t.id, id);
        apiThreadId.set(id, t.id);
        threads.set(id, { id, customerId, providerId, bookingId: t.bookingId ?? undefined, unread: { customer: 0, provider: 0 } });
      }
      threads.get(id)!.unread[role] = t.unread;
    }
  };
  addThreads(c?.threads ?? [], "customer");
  addThreads(p?.threads ?? [], "provider");

  const messages = new Map<string, Message>();
  for (const m of [...(c?.messages ?? []), ...(p?.messages ?? [])]) {
    const tid = threadFor.get(m.threadId);
    if (!tid || messages.has(m.id)) continue;
    messages.set(m.id, { id: m.id, threadId: tid, from: m.from, kind: m.kind === "system" ? "text" : m.kind, text: m.text, src: m.src, bookingId: m.bookingId, at: m.at });
  }

  const notifications: Notification[] = [
    ...(c?.notifications ?? []).map((n) => ({ ...n, audience: "customer" as const })),
    ...(p?.notifications ?? []).map((n) => ({ ...n, audience: "provider" as const })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const complaints = new Map<string, Complaint>();
  for (const x of [...(c?.complaints ?? []), ...(p?.complaints ?? [])]) if (!complaints.has(x.id)) complaints.set(x.id, x);

  const liveProviders = slugs ? [...new Set(slugs.map((l) => getListing(l.slug)?.providerId).filter((x): x is string => !!x))] : [PRO];

  return {
    customers: [...customers.values()],
    addresses,
    bookings: [...bookings.values()],
    threads: [...threads.values()],
    messages: [...messages.values()].sort((a, b) => a.at.localeCompare(b.at)),
    notifications,
    complaints: [...complaints.values()],
    provider: provider && wallet ? providerProfile(provider, wallet, banks, services) : null,
    liveProviders,
    ownProviders: own && provIds.has(own) ? [provIds.get(own)!] : [],
    settings,
    favorites,
    prefs: customer?.prefs ?? null,
  };
}

/** A service as the provider's screens show it (its id there is the slug). */
const toService = (l: ServiceDTO): ProviderService => ({ id: l.slug, title: l.title, category: l.category, description: l.about, includes: l.includes, photos: l.photos, work: l.work ?? [], areas: l.areas, status: l.status, reviewNote: l.reviewNote, updatedAt: l.updatedAt });

/** The signed-in provider's account: name and services from the API, rating from real reviews. */
function providerProfile(user: ApiUser, wallet: WalletDTO, banks: BankDTO[], services: ServiceDTO[]): Partial<ProviderAccount> {
  const mine = services.filter((l) => l.status === "live" || l.status === "paused");
  const reviews = mine.reduce((n, l) => n + l.reviews, 0);
  const stars = mine.reduce((n, l) => n + l.rating * l.reviews, 0);
  return {
    name: user.name,
    // Emeka (the demo provider) keeps his catalog photo; anyone else shows their own photo or initials.
    avatar: user.avatarUrl || (getProvider(PRO)?.name === user.name ? getProvider(PRO).avatar : initialsAvatar(user.name)),
    business: mine[0]?.category ? `${mine[0].category} services` : "Provider",
    phone: user.phone ?? "",
    email: user.email ?? "",
    emails: user.prefs?.email ?? true,
    available: user.available ?? true,
    days: user.days ?? [true, true, true, true, true, true, true],
    rating: reviews ? Math.round((stars / reviews) * 10) / 10 : 0,
    reviews,
    areas: [...new Set(mine.flatMap((l) => l.areas))],
    services: services.map(toService),
    wallet: wallet.transactions,
    monthEarned: wallet.monthEarned,
    bank: banks.map((x) => ({ id: x.id, name: x.name, holder: x.holder })),
  };
}
