"use client";

/**
 * Live mode: the store actions that go to the API. Each call shows the API's message if it fails, then
 * reloads the data, so the screens always show what the server decided (status, amounts, notifications).
 * Photos are left out until file storage is connected: the API only accepts files from its own storage.
 */
import { ME } from "@/lib/data/seed";
import type { Address, Audience, Complaint, DB, DisputeWant, Message, Review } from "@/lib/data/types";
import { ApiError, api, signOut, type Role } from "./client";
import { apiProviderId, apiThreadId } from "./sync";

type Deps = {
  dispatch: (a: { type: "set"; patch: { signedIn?: boolean; providerSignedIn?: boolean; onboarded?: boolean } }) => void;
  toast: (text: string) => void;
  db: () => DB;
  /** Reloads the data; resolves once the store has it. */
  sync: () => Promise<void> | void;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_PHOTOS = "Photos arrive with file storage (next milestone). Sent without them for now.";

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
  const bookingAction = (path: string) => (id: string) => void post("provider", `/v1/bookings/${id}/${path}`);

  return {
    /* session (the sign-in forms talk to the API, then call these) */
    signIn: () => {
      dispatch({ type: "set", patch: { signedIn: true, onboarded: true } });
      sync();
    },
    signOut: () => {
      dispatch({ type: "set", patch: { signedIn: false } });
      void signOut("customer").finally(sync);
    },
    providerSignIn: () => {
      sessionStorage.removeItem("alihome:provider-logout");
      dispatch({ type: "set", patch: { providerSignedIn: true } });
      sync();
    },
    providerSignOut: () => {
      sessionStorage.setItem("alihome:provider-logout", "1");
      dispatch({ type: "set", patch: { providerSignedIn: false } });
      void signOut("provider").finally(sync);
    },

    /* customer */
    requestQuote: async (q: { slug: string; description: string; photos: string[]; addressId: string; area: string; date: string }) => {
      if (q.photos.length) toast(NO_PHOTOS);
      const r = await post<{ booking: { id: string } }>("customer", "/v1/bookings", { listingSlug: q.slug, description: q.description, photos: [], addressId: q.addressId, date: q.date });
      return r?.booking.id ?? null;
    },
    sendMessage: (tId: string, from: Message["from"], body: { text?: string; src?: string }) => {
      if (body.src) return void toast("Photos in chat arrive with file storage (next milestone).");
      void call(async () => {
        let id = apiThreadId.get(tId);
        // A customer's first message to a provider (no request yet) opens the conversation first.
        if (!id && from === "customer") {
          const providerId = apiProviderId.get(tId.split("__")[1] ?? "");
          if (providerId) id = (await api<{ id: string }>("customer", "POST", "/v1/threads", { providerId })).id;
        }
        if (!id) return void toast("This conversation isn't ready yet. Try again in a moment.");
        apiThreadId.set(tId, id);
        await api(from, "POST", `/v1/threads/${id}/messages`, { text: body.text, clientId: crypto.randomUUID() });
      });
    },
    readThread: (tId: string, who: "customer" | "provider") => {
      const id = apiThreadId.get(tId);
      if (id) void api(who, "POST", `/v1/threads/${id}/read`, {}).then(sync, () => undefined);
    },
    /** Resolves after the answer is saved and the store reloaded (the chat waits for it before opening checkout). */
    respondQuote: (id: string, accept: boolean, addressId?: string) => post("customer", `/v1/bookings/${id}/quotation/respond`, { accept, ...(addressId ? { addressId } : {}) }),
    confirmCompletion: (id: string) => void post("customer", `/v1/bookings/${id}/confirm`),
    pay: (id: string, method: "card" | "transfer" | "ussd") =>
      void (async () => {
        const me = db().customers.find((c) => c.id === ME);
        let email = me?.email || undefined;
        for (let i = 0; i < 2; i++) {
          try {
            const r = await api<{ authorizationUrl: string }>("customer", "POST", "/v1/payments/initialize", { bookingId: id, channel: method, ...(email ? { email } : {}) });
            window.location.assign(r.authorizationUrl);
            return;
          } catch (e) {
            if (e instanceof ApiError && e.code === "email_required" && i === 0) {
              email = window.prompt("Your email address, for the Paystack receipt:")?.trim() || undefined;
              if (email) continue;
            }
            toast(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
            return;
          }
        }
      })(),
    review: (id: string, r: Omit<Review, "at">) => {
      if (r.photos.length) toast(NO_PHOTOS);
      void post("customer", `/v1/bookings/${id}/review`, { stars: r.stars, tags: r.tags, text: r.text, photos: [] });
    },
    cancel: (id: string, reason: string) => void post("customer", `/v1/bookings/${id}/cancel`, { reason }),
    complain: async ({ want, ...c }: Omit<Complaint, "id" | "status" | "at" | "dispute"> & { want?: DisputeWant }) => {
      if (c.photos.length) toast(NO_PHOTOS);
      const r = await post<{ complaint: { id: string; ref: string } }>("customer", "/v1/complaints", { bookingId: c.bookingId, reason: c.reason, details: c.details, photos: [], ...(want ? { want } : {}) });
      // The reference people see in the toast (AH-CP-120).
      return r ? r.complaint.ref : null;
    },
    respondDispute: (id: string, text: string, photos: string[]) => {
      if (photos.length) toast(NO_PHOTOS);
      void post("provider", `/v1/complaints/${id}/response`, { text, photos: [] });
    },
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

    /* provider */
    /** An offer from a chat without a request: the API creates the order already quoted. Resolves null on failure. */
    sendOffer: (tId: string, o: { listingSlug?: string; amount: number; date: string; notes: string; validHours: number }) => {
      const threadId = apiThreadId.get(tId);
      if (!threadId) return void toast("This conversation isn't ready yet. Try again in a moment.");
      return post("provider", "/v1/bookings/offer", { threadId, ...o });
    },
    sendQuotation: (id: string, q: { amount: number; date: string; notes: string; validHours: number }) =>
      void post("provider", `/v1/bookings/${id}/quotation`, { amount: q.amount, date: q.date, notes: q.notes, validHours: q.validHours }),
    declineRequest: (id: string) => void post("provider", `/v1/bookings/${id}/decline`, {}),
    startJob: bookingAction("start"),
    markDone: bookingAction("done"),
    remindPayment: bookingAction("remind-payment"),
    /** New or edited services need the admin's approval, which arrives with the admin desk (milestone 5). */
    saveService: () => toast("Adding and editing services opens with the admin desk (next milestone). Your live services are shown here."),
    withdraw: (amount: number, bankId: string) => void post("provider", "/v1/provider/withdrawals", { amount, bankId }),
  };
}
