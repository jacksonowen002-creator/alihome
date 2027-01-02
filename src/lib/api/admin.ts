"use client";

/**
 * Live mode, admin desk: loads everything the desk shows from /v1/admin/* and maps it to the shapes the admin
 * screens already render (the same DB type as the demo), plus the dashboard figures from the server.
 */
import { applyLiveListings, getListing, liveProviderId, registerLiveProvider, type LiveListing } from "@/lib/catalog";
import { createSeed } from "@/lib/data/seed";
import type { AdminProvider, Booking, Complaint, Customer, DB, Message, Settings, Withdrawal } from "@/lib/data/types";
import { api, uploadPhotos } from "./client";

type Person = { id: string; name: string; avatarUrl: string | null };
type BookingDTO = Omit<Booking, "id"> & { id: string; ref: string; customer: Person; provider: Person; createdAt: string };
type CustomerDTO = { id: string; name: string; phone: string; email: string; avatarUrl: string | null; status: "active" | "blocked" | "suspended"; area: string; since: string };
type ProviderDTO = { id: string; name: string; business: string; phone: string; email: string; avatarUrl: string | null; status: "active" | "blocked" | "suspended"; city: string; areas: string[]; rating: number; reviews: number; since: string; services: { slug: string; title: string; live: boolean }[] };
type ApplicationDTO = { id: string; name: string; business: string; phone: string; email: string; category: string; state: string; city: string; areas: string[]; experience: string; status: "submitted" | "approved" | "rejected"; note: string | null; submittedAt: string; reviewedAt: string | null; documents: ("nin" | "address")[] };
type WithdrawalDTO = { id: string; ref: string; providerId: string; providerName: string; avatarUrl: string | null; bank: string; account?: { bank: string; number: string; holder: string }; amount: number; status: "pending" | "paid" | "rejected" | "credited"; at: string; decidedAt: string | null };
type ComplaintDTO = Complaint & { ref: string; notes: { who: string; at: string; text: string }[] };
type MessageDTO = Omit<Message, "kind"> & { kind: Message["kind"] | "system" };

export type AdminOverview = {
  months: { label: string; bookings: number; gmv: number }[];
  commission: number;
  held: number;
  customers: number;
  activeProviders: number;
  counts: { applications: number; withdrawals: number; complaints: number; refunds: number; services: number; support: number; flagged: number };
  /** Jobs that have been going on far too long: someone has to ask what happened. */
  stuck: { id: string; ref: string; title: string; since: string }[];
  log: { at: string; text: string; by: string }[];
  /** Refunds the payment provider refused or that stopped retrying: the customer is still waiting for the money. */
  refunds: RefundIssue[];
  /** API provider id → the id the desk's bookings use. */
  providerIds: Record<string, string>;
};
export type RefundIssue = { id: string; bookingId: string; bookingRef: string; title: string; customer: string; reference: string; amount: number; state: "failed" | "gave_up"; attempts: number; at: string };
export type AdminLive = { db: DB; overview: AdminOverview };

/** Application rows on the providers screen use this id prefix (their decision goes to another route). */
export const APP_PREFIX = "app:";
/** Phone numbers, emails and account numbers in a review: shown to the admin as flagged. */
const CONTACT = /(\+?234|\b0)[789][01]\d[\s.-]?\d{3}[\s.-]?\d{4}\b|\b\d{10}\b|[\w.+-]+@[\w-]+\.[\w.]+/;

export async function loadAdmin(): Promise<AdminLive> {
  const [base, { customers }, { providers, applications }, { items }, { withdrawals }, { complaints }, listings, settings, { refunds }] = await Promise.all([
    api<Omit<AdminOverview, "refunds" | "providerIds">>("admin", "GET", "/v1/admin/overview"),
    api<{ customers: CustomerDTO[] }>("admin", "GET", "/v1/admin/customers"),
    api<{ providers: ProviderDTO[]; applications: ApplicationDTO[] }>("admin", "GET", "/v1/admin/providers"),
    api<{ items: BookingDTO[] }>("admin", "GET", "/v1/admin/bookings"),
    api<{ withdrawals: WithdrawalDTO[] }>("admin", "GET", "/v1/admin/withdrawals"),
    api<{ complaints: ComplaintDTO[] }>("admin", "GET", "/v1/admin/complaints"),
    api<{ listings: LiveListing[] }>(null, "GET", "/v1/catalog/listings").catch(() => null),
    // Not optional: with the defaults in its place, the next change would overwrite everything saved.
    api<{ settings: Settings | null }>("admin", "GET", "/v1/admin/settings"),
    api<{ refunds: RefundIssue[] }>("admin", "GET", "/v1/admin/refunds"),
  ]);
  const overview: AdminOverview = { ...base, refunds, providerIds: {} };
  if (listings) applyLiveListings(listings.listings);

  // API provider id → the catalog id the screens use (names and photos come from the catalog).
  const provId = new Map<string, string>();
  for (const p of providers) {
    const known = p.services.map((s) => getListing(s.slug)?.providerId).find(Boolean);
    provId.set(p.id, known ?? liveProviderId(p.id));
    if (!known) registerLiveProvider({ id: p.id, name: p.name, avatarUrl: p.avatarUrl });
  }
  overview.providerIds = Object.fromEntries(provId);
  const pid = (apiId: string, person?: Person) => {
    if (!provId.has(apiId) && person) registerLiveProvider(person);
    return provId.get(apiId) ?? liveProviderId(apiId);
  };

  const people: Customer[] = customers.map((c) => ({ id: c.id, name: c.name, phone: c.phone, email: c.email, avatar: c.avatarUrl ?? undefined, state: "Lagos", area: c.area || "—", since: c.since }));
  const bookings: Booking[] = items.map((b) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { customer, provider, createdAt: _at, ...rest } = b;
    const review = b.review ? { ...b.review, flagged: CONTACT.test(b.review.text) } : undefined;
    return { ...rest, customerName: customer.name, providerId: pid(b.providerId, provider), ...(review ? { review } : {}) };
  });

  const admin: AdminProvider[] = [
    ...applications
      .filter((a) => a.status !== "approved")
      .map(
        (a): AdminProvider => ({
          id: `${APP_PREFIX}${a.id}`,
          name: a.name,
          business: a.business,
          phone: a.phone,
          city: a.city,
          areas: a.areas,
          status: a.status === "submitted" ? "pending" : "rejected",
          submittedAt: a.submittedAt,
          decidedAt: a.reviewedAt ?? undefined,
          // Files are loaded when the application is opened (they are large).
          documents: [
            { name: "Government ID", file: a.documents.includes("nin") ? "" : "missing", kind: "id" },
            { name: "Proof of address", file: a.documents.includes("address") ? "" : "missing", kind: "address" },
          ],
          note: a.note ?? `${a.category} · ${a.experience} · ${a.email}`,
        }),
      ),
    ...providers.map(
      (p): AdminProvider => ({
        id: p.id,
        name: p.name,
        business: p.business,
        avatar: p.avatarUrl ?? undefined,
        phone: p.phone || p.email,
        city: p.city,
        areas: p.areas,
        rating: p.rating,
        reviews: p.reviews,
        status: p.status === "active" ? "verified" : "suspended",
        submittedAt: p.since,
        documents: [],
      }),
    ),
  ];
  const ws: Withdrawal[] = withdrawals.map((w) => ({ id: w.id, ref: w.ref, providerId: w.providerId, providerName: w.providerName, avatar: w.avatarUrl ?? undefined, bank: w.bank, account: w.account, amount: w.amount, status: w.status === "credited" ? "paid" : w.status, at: w.at, decidedAt: w.decidedAt ?? undefined }));

  const seed = createSeed();
  const db: DB = {
    ...seed,
    now: new Date().toISOString(),
    customers: people,
    addresses: [],
    bookings,
    threads: [],
    messages: [],
    notifications: [],
    complaints: complaints.map((c) => ({ ...c })),
    favorites: [],
    application: null,
    provider: { ...seed.provider, wallet: [], bank: [], monthEarned: 0 },
    settings: settings.settings ?? seed.settings,
    admin: { providers: admin, withdrawals: ws, blocked: customers.filter((c) => c.status !== "active").map((c) => c.id), history: overview.months.slice(0, -1), log: overview.log.map((l) => ({ at: l.at, text: l.text })) },
  };
  return { db, overview };
}

/** The conversation behind a booking, in the frontend's Message shape. */
export async function loadBookingMessages(bookingId: string): Promise<Message[]> {
  const { messages } = await api<{ messages: MessageDTO[] }>("admin", "GET", `/v1/admin/bookings/${bookingId}/messages`);
  return messages.map((m) => ({ ...m, kind: m.kind === "system" ? "text" : m.kind }));
}

/** One ID document as a file. */
export const loadApplicationDocument = (id: string, kind: "nin" | "address") => api<Blob>("admin", "GET", `/v1/admin/applications/${id}/documents/${kind}`);

/** Admin changes. Each resolves when the server has saved it (callers reload the desk afterwards). */
export const adminApi = {
  setUserStatus: (id: string, status: "active" | "blocked" | "suspended", note?: string) => api("admin", "POST", `/v1/admin/users/${id}/status`, { status, ...(note ? { note } : {}) }),
  decideApplication: (id: string, approve: boolean, note?: string) => api("admin", "POST", `/v1/admin/applications/${id}/decision`, { approve, ...(note ? { note } : {}) }),
  cancelBooking: (id: string, reason: string) => api("admin", "POST", `/v1/admin/bookings/${id}/cancel`, { reason }),
  release: (id: string) => api("admin", "POST", `/v1/admin/bookings/${id}/release`),
  decideWithdrawal: (id: string, status: "paid" | "rejected", note?: string) => api("admin", "POST", `/v1/admin/withdrawals/${id}`, { status, ...(note ? { note } : {}) }),
  updateComplaint: (id: string, body: { status?: Complaint["status"]; note?: string; refund?: number }) => api("admin", "POST", `/v1/admin/complaints/${id}`, body),
  decideDispute: (id: string, type: "release" | "fix" | "partial" | "full", refund: number, note: string, override = false) =>
    api("admin", "POST", `/v1/admin/complaints/${id}/decision`, { type, note, ...(type === "partial" ? { refund } : {}), ...(override ? { override } : {}) }),
  disputeMessage: (id: string, text: string, photos: string[] = []) => api("admin", "POST", `/v1/admin/complaints/${id}/messages`, { text, photos }),
  refund: (paymentId: string, action: "retry" | "done_by_hand") => api("admin", "POST", `/v1/admin/refunds/${paymentId}`, { action }),
  hideReview: (bookingId: string, hidden: boolean) => api("admin", "POST", `/v1/admin/reviews/${bookingId}`, { hidden }),
  /** A picked banner image is uploaded first, so the settings every visitor loads stay small. */
  saveSettings: async (s: Settings) => {
    const images = await uploadPhotos("admin", s.banners.map((b) => b.image));
    return api("admin", "PUT", `/v1/admin/settings`, { ...s, banners: s.banners.map((b, i) => ({ ...b, image: images[i]! })) });
  },
};
