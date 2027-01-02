"use client";

/**
 * Live mode: the store actions that go to the API. Each call shows the API's message if it fails, then
 * reloads the data, so the screens always show what the server decided (status, amounts, notifications).
 * Picked photos are uploaded first; the API only accepts photos from its own storage.
 */
import { ME } from "@/lib/data/seed";
import type { Address, Audience, Complaint, DB, DisputeWant, Message, ProviderService, Review, Work } from "@/lib/data/types";
import { requested } from "@/lib/pixels";
import { ApiError, api, dropSession, sessionUser, setSessionUser, signOut, uploadPhotos, type ApiUser, type Role, type Target } from "./client";
import { apiProviderId, apiThreadId } from "./sync";

type Deps = {
  dispatch: (a: { type: "set"; patch: { signedIn?: boolean; providerSignedIn?: boolean; onboarded?: boolean; notify?: { inApp: boolean; email: boolean; offers: boolean } } } | { type: "db"; fn: (db: DB) => void }) => void;
  toast: (text: string) => void;
  db: () => DB;
  /** Reloads the data; resolves once the store has it. */
  sync: () => Promise<void> | void;
};

/** Uploads the before and after photos picked on this device; ones already on the server keep their address. */
async function uploadWork(work: Work[]): Promise<Work[]> {
  const urls = await uploadPhotos("provider", work.flatMap((w) => [w.before, w.after]));
  return work.map((w, i) => ({ before: urls[i * 2]!, after: urls[i * 2 + 1]!, caption: w.caption.trim() }));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createLiveActions({ dispatch, toast, db, sync }: Deps) {
  /** Runs an API call; on failure shows the reason and resolves null. Always reloads afterwards. */
  async function call<T>(fn: () => Promise<T>): Promise<T | null> {
    try {
      return await fn();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
      return null;
    } finally {
      // Callers that await an action see the store already updated with its result.
      await sync();
    }
  }
  const post = <T = unknown>(role: Role, path: string, body: unknown = {}) => call(() => api<T>(role, "POST", path, body));
  /** Saves a profile change and keeps the new account for the next sync. */
  const patchMe = (role: Audience, body: unknown) =>
    call(async () => {
      const { user } = await api<{ user: ApiUser }>(role, "PATCH", "/v1/me", body);
      setSessionUser(role, user);
      return true;
    });
  const patchDb = (fn: (db: DB) => void) => dispatch({ type: "db", fn });
  /** Offline or already ended is fine: the screens follow the flags above. */
  const endSession = (role: Audience) => signOut(role).catch(() => undefined);
  /** Resolves true once saved; the screens say "done" only then. */
  const saved = async (p: Promise<unknown>) => (await p) !== null;
  const bookingAction = (path: string) => (id: string) => saved(post("provider", `/v1/bookings/${id}/${path}`));

  return {
    /* session (the sign-in forms talk to the API, then call these) */
    // One account at a time: signing in as a customer ends the provider session in this browser, and the other way round.
    signIn: () => {
      sessionStorage.removeItem("alihome:customer-logout");
      dispatch({ type: "set", patch: { signedIn: true, providerSignedIn: false, onboarded: true } });
      void endSession("provider").finally(sync);
    },
    signOut: () => {
      // Read by the page guard: after a log out the person goes home, not to the sign-in form.
      sessionStorage.setItem("alihome:customer-logout", String(Date.now()));
      dispatch({ type: "set", patch: { signedIn: false } });
      void signOut("customer").finally(sync);
    },
    providerSignIn: () => {
      sessionStorage.removeItem("alihome:provider-logout");
      dispatch({ type: "set", patch: { providerSignedIn: true, signedIn: false } });
      void endSession("customer").finally(sync);
    },
    providerSignOut: () => {
      sessionStorage.setItem("alihome:provider-logout", "1");
      dispatch({ type: "set", patch: { providerSignedIn: false } });
      void signOut("provider").finally(sync);
    },

    /* customer */
    requestQuote: async (q: { slug: string; description: string; photos: string[]; addressId: string; area: string; date: string }) => {
      const r = await call(async () => api<{ booking: { id: string } }>("customer", "POST", "/v1/bookings", { listingSlug: q.slug, description: q.description, photos: await uploadPhotos("customer", q.photos), addressId: q.addressId, date: q.date }));
      if (r) requested(r.booking.id, q.slug);
      return r?.booking.id ?? null;
    },
    sendMessage: (tId: string, from: Message["from"], body: { text?: string; src?: string }) => {
      void call(async () => {
        let id = apiThreadId.get(tId);
        // A customer's first message to a provider (no request yet) opens the conversation first.
        if (!id && from === "customer") {
          const providerId = apiProviderId.get(tId.split("__")[1] ?? "");
          if (providerId) id = (await api<{ id: string }>("customer", "POST", "/v1/threads", { providerId })).id;
        }
        if (!id) return void toast("This conversation isn't ready yet. Try again in a moment.");
        apiThreadId.set(tId, id);
        const clientId = crypto.randomUUID();
        await api(from, "POST", `/v1/threads/${id}/messages`, body.src ? { photo: (await uploadPhotos(from, [body.src]))[0], clientId } : { text: body.text, clientId });
      });
    },
    readThread: (tId: string, who: "customer" | "provider") => {
      const id = apiThreadId.get(tId);
      if (id) void api(who, "POST", `/v1/threads/${id}/read`, {}).then(sync, () => undefined);
    },
    /** Resolves after the answer is saved and the store reloaded (the chat waits for it before opening checkout). */
    respondQuote: (id: string, accept: boolean, addressId?: string) => {
      // The quotation on screen: the API refuses if the provider changed the price meanwhile.
      const quotationRef = db().bookings.find((b) => b.id === id)?.quotation?.ref;
      return post("customer", `/v1/bookings/${id}/quotation/respond`, { accept, ...(addressId ? { addressId } : {}), ...(accept && quotationRef ? { quotationRef } : {}) });
    },
    confirmCompletion: (id: string) => saved(post("customer", `/v1/bookings/${id}/confirm`)),
    /** Opens the payment provider's page. Resolves false when that didn't work (the reason is shown). `receipt`: for accounts without an email. */
    pay: async (id: string, method: "card" | "transfer" | "ussd", receipt?: string) => {
      const email = db().customers.find((c) => c.id === ME)?.email || receipt?.trim();
      const r = await call(() => api<{ authorizationUrl: string }>("customer", "POST", "/v1/payments/initialize", { bookingId: id, channel: method, ...(email ? { email } : {}) }));
      if (!r) return false;
      window.location.assign(r.authorizationUrl);
      return true;
    },
    review: (id: string, r: Omit<Review, "at">) => saved(call(async () => api("customer", "POST", `/v1/bookings/${id}/review`, { stars: r.stars, tags: r.tags, text: r.text, photos: await uploadPhotos("customer", r.photos) }))),
    cancel: (id: string, reason: string) => saved(post("customer", `/v1/bookings/${id}/cancel`, { reason })),
    /** Before the job starts. A paid booking is refunded in full, whoever cancels. */
    cancelJob: async (id: string, reason: string) => !!(await post("provider", `/v1/bookings/${id}/cancel`, { reason })),
    reschedule: async (as: Audience, id: string, date: string, note: string) => !!(await post(as, `/v1/bookings/${id}/reschedule`, { date, note })),
    answerReschedule: async (as: Audience, id: string, accept: boolean) => !!(await post(as, `/v1/bookings/${id}/reschedule/respond`, { accept })),
    complain: async ({ want, ...c }: Omit<Complaint, "id" | "status" | "at" | "dispute"> & { want?: DisputeWant }) => {
      const r = await call(async () => api<{ complaint: { id: string; ref: string } }>("customer", "POST", "/v1/complaints", { bookingId: c.bookingId, reason: c.reason, details: c.details, photos: await uploadPhotos("customer", c.photos.slice(0, 4)), ...(want ? { want } : {}) }));
      // The reference people see in the toast (AH-CP-120).
      return r ? r.complaint.ref : null;
    },
    respondDispute: (id: string, text: string, photos: string[]) => void call(async () => api("provider", "POST", `/v1/complaints/${id}/response`, { text, photos: await uploadPhotos("provider", photos.slice(0, 4)) })),
    /** A message in a dispute's conversation. Resolves true once it's saved. */
    disputeMessage: async (id: string, as: "customer" | "provider", text: string, photos: string[]) => !!(await call(async () => api(as, "POST", `/v1/complaints/${id}/messages`, { text, photos: await uploadPhotos(as, photos.slice(0, 4)) }))),
    readNotification: (id: string) => {
      const n = db().notifications.find((x) => x.id === id);
      if (n && !n.read) void api(n.audience, "POST", `/v1/notifications/${id}/read`, {}).then(sync, () => undefined);
    },
    readAll: (aud: Audience) => void api(aud, "POST", "/v1/notifications/read-all", {}).then(sync, () => undefined),
    saveAddress: (a: Address) =>
      void post("customer", "/v1/me/addresses", { ...(UUID.test(a.id) ? { id: a.id } : {}), label: a.label, line: a.line, short: a.short, area: a.area, icon: a.icon, primary: a.primary }),
    removeAddress: (id: string) => void call(() => api("customer", "DELETE", `/v1/me/addresses/${id}`)),
    setDefaultAddress: (id: string) => {
      const a = db().addresses.find((x) => x.id === id);
      if (a) void post("customer", "/v1/me/addresses", { id, label: a.label, line: a.line, short: a.short, area: a.area, icon: a.icon, primary: true });
    },

    /** Visitors keep theirs on the device; signed in, they are saved to the account. */
    toggleFavorite: (slug: string) => {
      const on = !db().favorites.includes(slug);
      patchDb((d) => void (d.favorites = on ? [...d.favorites, slug] : d.favorites.filter((s) => s !== slug)));
      if (sessionUser("customer")) void call(() => api("customer", on ? "PUT" : "DELETE", `/v1/me/favorites/${slug}`));
    },

    /* account (both apps) */
    updateProfile: async (as: Audience, p: { name?: string; avatar?: string | null }) =>
      !!(await call(async () => {
        const avatarUrl = p.avatar ? (await uploadPhotos(as, [p.avatar]))[0] : p.avatar;
        const { user } = await api<{ user: ApiUser }>(as, "PATCH", "/v1/me", { ...(p.name ? { name: p.name } : {}), ...(avatarUrl !== undefined ? { avatarUrl } : {}) });
        setSessionUser(as, user);
        return true;
      })),
    requestContact: async (as: Audience, t: Target) => !!(await call(() => api(as, "POST", "/v1/me/contact/request", t))),
    verifyContact: async (as: Audience, t: Target, code: string) =>
      !!(await call(async () => {
        const { user } = await api<{ user: ApiUser }>(as, "POST", "/v1/me/contact/verify", { ...t, code });
        setSessionUser(as, user);
        return true;
      })),
    setNotify: (notify: { inApp: boolean; email: boolean; offers: boolean }) => {
      dispatch({ type: "set", patch: { notify } });
      void patchMe("customer", { prefs: { email: notify.email, offers: notify.offers } });
    },
    signOutAll: async (as: Audience) => {
      const ok = await call(() => api(as, "POST", "/v1/me/logout-all"));
      if (ok) dropSession(as);
      return !!ok;
    },
    deleteAccount: async (as: Audience) => {
      const ok = await call(() => api(as, "POST", "/v1/me/delete", { confirm: "DELETE" }));
      if (ok) dropSession(as);
      return !!ok;
    },

    /* provider */
    /** Availability, working days and the email switch are saved; the rest of the account comes from the API. */
    setProvider: (patch: Partial<DB["provider"]>) => {
      if (patch.days && !patch.days.some(Boolean)) return toast("Keep at least one working day, or switch availability off.");
      patchDb((d) => void Object.assign(d.provider, patch));
      const body = { ...(patch.available !== undefined ? { available: patch.available } : {}), ...(patch.days ? { days: patch.days } : {}), ...(patch.emails !== undefined ? { prefs: { email: patch.emails } } : {}) };
      if (Object.keys(body).length) void patchMe("provider", body);
    },
    /** An offer from a chat without a request: the API creates the order already quoted. Resolves null on failure. */
    sendOffer: (tId: string, o: { listingSlug?: string; amount: number; date: string; notes: string; validHours: number }) => {
      const threadId = apiThreadId.get(tId);
      if (!threadId) return void toast("This conversation isn't ready yet. Try again in a moment.");
      return post("provider", "/v1/bookings/offer", { threadId, ...o });
    },
    sendQuotation: async (id: string, q: { amount: number; date: string; notes: string; validHours: number }) =>
      !!(await post("provider", `/v1/bookings/${id}/quotation`, { amount: q.amount, date: q.date, notes: q.notes, validHours: q.validHours })),
    declineRequest: (id: string) => saved(post("provider", `/v1/bookings/${id}/decline`, {})),
    startJob: bookingAction("start"),
    markDone: bookingAction("done"),
    remindPayment: bookingAction("remind-payment"),
    /** A new service goes to the admin for review; an approved one is updated at once. Resolves to its status, null on failure. */
    saveService: async (s: ProviderService) => {
      const known = db().provider.services.some((x) => x.id === s.id);
      const r = await call(async () =>
        api<{ status: ProviderService["status"] }>("provider", "POST", "/v1/provider/listings", { ...(known ? { slug: s.id } : {}), title: s.title, category: s.category, about: s.description, includes: s.includes ?? [], areas: s.areas, photos: await uploadPhotos("provider", s.photos), work: await uploadWork(s.work ?? []), submit: s.status !== "draft" }),
      );
      return r?.status ?? null;
    },
    setServiceStatus: async (id: string, status: "live" | "paused" | "deleted") => !!(await post("provider", `/v1/provider/listings/${encodeURIComponent(id)}/status`, { status })),
    withdraw: (amount: number, bankId: string) => saved(post("provider", "/v1/provider/withdrawals", { amount, bankId })),
  };
}
