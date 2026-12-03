"use client";

import { ASK_TO_PAY, REMIND_EVERY_MS } from "@/lib/policy";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { getListing, getProvider } from "@/lib/catalog";
import { ME, PRO, createSeed } from "@/lib/data/seed";
import { canMove, COMMISSION_RATE } from "@/lib/data/rules";
import type { Address, Audience, Banner, Booking, BookingStatus, Complaint, DB, Message, Notification, ProviderApplication, ProviderService, ProviderStatus, Review } from "@/lib/data/types";
import { naira, threadId } from "@/lib/data/view";

/**
 * Client-side store for the frontend milestone. The whole mock database lives here and is
 * persisted to localStorage, so customer and provider screens (desktop and mobile) share one
 * source of truth. Every action below is the place an API call goes once the backend exists.
 */

export type State = {
  hydrated: boolean;
  signedIn: boolean;
  /** Signed in to the provider app (as the demo provider account). */
  providerSignedIn: boolean;
  /** Signed in to the admin desk (Ernest). */
  adminSignedIn: boolean;
  onboarded: boolean;
  location: string;
  area: string;
  notify: { inApp: boolean; email: boolean; offers: boolean };
  db: DB;
};

const initial = (): State => ({ hydrated: false, signedIn: false, providerSignedIn: false, adminSignedIn: false, onboarded: false, location: "Lagos", area: "Lekki", notify: { inApp: true, email: true, offers: false }, db: createSeed() });

type Action = { type: "hydrate"; state: Partial<State> } | { type: "set"; patch: Partial<State> } | { type: "db"; fn: (db: DB) => void } | { type: "reset" };

function reducer(state: State, a: Action): State {
  switch (a.type) {
    case "hydrate":
      return { ...state, ...a.state, hydrated: true };
    case "set":
      return { ...state, ...a.patch };
    case "db": {
      const db = structuredClone(state.db);
      a.fn(db);
      return { ...state, db };
    }
    case "reset":
      return { ...initial(), hydrated: true, signedIn: state.signedIn, providerSignedIn: state.providerSignedIn, adminSignedIn: state.adminSignedIn, onboarded: true, location: state.location, area: state.area };
  }
}

export const STORAGE_KEY = "alihome:v5";
const iso = () => new Date().toISOString();
const rid = (p = "") => `${p}${Math.random().toString(36).slice(2, 9)}`;

/* ---------- db helpers (mutate a draft) ---------- */

function notify(db: DB, audience: Audience, n: Omit<Notification, "id" | "audience" | "at" | "read">) {
  db.notifications.unshift({ id: rid("n"), audience, at: iso(), read: false, ...n });
}
function ensureThread(db: DB, customerId: string, providerId: string, bookingId?: string) {
  const id = threadId(customerId, providerId);
  let t = db.threads.find((x) => x.id === id);
  if (!t) {
    t = { id, customerId, providerId, bookingId, unread: { customer: 0, provider: 0 } };
    db.threads.unshift(t);
  }
  if (bookingId) t.bookingId = bookingId;
  return t;
}
function post(db: DB, tId: string, from: Message["from"], body: Partial<Message>) {
  const t = db.threads.find((x) => x.id === tId)!;
  db.messages.push({ id: rid("m"), threadId: tId, from, kind: "text", at: iso(), ...body });
  if (from === "customer") t.unread.provider += 1;
  else t.unread.customer += 1;
}
const bk = (db: DB, id: string) => db.bookings.find((b) => b.id === id)!;
const log = (db: DB, text: string) => db.admin.log.unshift({ at: iso(), text });
/** Applies a status change only if the state machine allows it (see data/rules.ts). */
function move(b: Booking, to: BookingStatus) {
  if (!canMove(b.status, to)) {
    console.warn(`Blocked transition ${b.id}: ${b.status} → ${to}`);
    return false;
  }
  b.status = to;
  return true;
}
const first = (name: string) => name.split(" ")[0];
const custName = (db: DB, b: Booking) => db.customers.find((c) => c.id === b.customerId)!.name;
const abbrev = (name: string) => `${name.split(" ")[0]} ${name.split(" ")[1]?.[0] ?? ""}.`;

/* ---------- context ---------- */

type Ctx = { state: State; dispatch: React.Dispatch<Action>; toast: (t: string) => void };
const StoreContext = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, initial);
  const [toastText, setToastText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let saved: Partial<State> = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch {
      saved = {};
    }
    dispatch({ type: "hydrate", state: saved.db ? saved : { ...saved, db: createSeed() } });
  }, []);

  useEffect(() => {
    if (!state.hydrated) return;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { hydrated, ...rest } = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
  }, [state]);

  // Keep tabs in sync (customer app in one tab, provider app in another).
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        dispatch({ type: "hydrate", state: JSON.parse(e.newValue) });
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useProviderSimulation(state, dispatch);

  const toast = useCallback((text: string) => {
    setToastText(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastText(null), 2800);
  }, []);

  const value = useMemo(() => ({ state, dispatch, toast }), [state, toast]);
  return (
    <StoreContext.Provider value={value}>
      {children}
      {toastText ? (
        <div className="toast" role="status" aria-live="polite">
          {toastText}
        </div>
      ) : null}
    </StoreContext.Provider>
  );
}

/**
 * Stands in for providers other than Emeka (who is driven from the provider app) until the
 * backend exists: a fresh request gets a reply and an official quotation a few seconds later.
 */
function useProviderSimulation(state: State, dispatch: React.Dispatch<Action>) {
  const pending = state.db.bookings
    .filter((b) => b.status === "requested" && b.providerId !== PRO && Date.now() - new Date(b.events[0].at).getTime() < 10 * 6e4)
    .map((b) => b.id)
    .join(",");
  useEffect(() => {
    if (!state.hydrated || !pending) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const id of pending.split(",")) {
      timers.push(
        setTimeout(() => {
          dispatch({
            type: "db",
            fn: (db) => {
              const b = bk(db, id);
              if (b.status !== "requested") return;
              const t = ensureThread(db, b.customerId, b.providerId, b.id);
              post(db, t.id, "provider", { text: `Thanks for the details! I'll send you an official quote for ${b.title.toLowerCase()} now.` });
            },
          });
        }, 2500),
        setTimeout(() => {
          dispatch({
            type: "db",
            fn: (db) => {
              const b = bk(db, id);
              if (b.status !== "requested") return;
              const p = getProvider(b.providerId);
              const base = { deep: 45000, home: 25000, office: 40000 }[getListing(b.listingSlug)?.type ?? "home"];
              const amount = Math.round((base + b.photos.length * 2500) / 500) * 500;
              if (!move(b, "quoted")) return;
              b.quotation = { ref: `AH-QT-${20500 + db.bookings.length}`, amount, scope: b.description.split(".")[0], notes: "Price includes cleaning supplies and equipment.", supplies: `Provided by ${first(p.name)}`, date: b.date, validHours: 48, sentAt: iso(), status: "pending" };
              b.events.push({ type: "quoted", at: iso() });
              const t = ensureThread(db, b.customerId, b.providerId, b.id);
              post(db, t.id, "provider", { kind: "quote", bookingId: b.id });
              notify(db, "customer", { kind: "quote", title: `New quotation from ${first(p.name)}`, body: `${naira(amount)} for ${b.title}. Review and accept.`, href: `/bookings/${b.id}/quotation` });
            },
          });
        }, 5500),
      );
    }
    return () => timers.forEach(clearTimeout);
  }, [state.hydrated, pending, dispatch]);
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside <StoreProvider>");
  return ctx;
}

/** Provider-only screens: send signed-out visitors to the provider login. */
export function useRequireProvider() {
  const { state } = useStore();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (!state.hydrated || state.providerSignedIn) return;
    // After an explicit log out, go to the public provider page instead of the login screen.
    if (sessionStorage.getItem("alihome:provider-logout")) {
      sessionStorage.removeItem("alihome:provider-logout");
      router.replace("/become-a-provider");
    } else router.replace(`/provider/login?next=${encodeURIComponent(pathname + window.location.search)}`);
  }, [state.hydrated, state.providerSignedIn, router, pathname]);
  return state.hydrated && state.providerSignedIn;
}

/** Admin-only screens. */
export function useRequireAdmin() {
  const { state } = useStore();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (state.hydrated && !state.adminSignedIn) router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
  }, [state.hydrated, state.adminSignedIn, router, pathname]);
  return state.hydrated && state.adminSignedIn;
}

/** Customer-only screens: once storage is read, send guests to sign in and come back. */
export function useRequireUser() {
  const { state } = useStore();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (state.hydrated && !state.signedIn) router.replace(`/welcome?next=${encodeURIComponent(pathname + window.location.search)}`);
  }, [state.hydrated, state.signedIn, router, pathname]);
  return state.hydrated && state.signedIn ? state.db.customers.find((c) => c.id === ME)! : null;
}

/* ---------- actions ---------- */

export type QuoteInput = { slug: string; description: string; photos: string[]; addressId: string; area: string; date: string };

export function useActions() {
  const { state, dispatch, toast } = useStore();
  const dbRef = useRef(state.db);
  dbRef.current = state.db;

  return useMemo(() => {
    const run = (fn: (db: DB) => void) => dispatch({ type: "db", fn });
    return {
      toast,
      /* session */
      signIn: (u: { name?: string; phone?: string; email?: string }) => {
        run((db) => {
          const me = db.customers.find((c) => c.id === ME)!;
          if (u.name) me.name = u.name;
          if (u.phone) me.phone = u.phone;
          if (u.email) me.email = u.email;
        });
        dispatch({ type: "set", patch: { signedIn: true, onboarded: true } });
      },
      signOut: () => dispatch({ type: "set", patch: { signedIn: false } }),
      providerSignIn: () => {
        sessionStorage.removeItem("alihome:provider-logout");
        dispatch({ type: "set", patch: { providerSignedIn: true } });
      },
      providerSignOut: () => {
        sessionStorage.setItem("alihome:provider-logout", "1");
        dispatch({ type: "set", patch: { providerSignedIn: false } });
      },

      /* provider application (new providers) */
      saveApplication: (patch: Partial<ProviderApplication>) =>
        run((db) => {
          db.application = { name: "", business: "", phone: "", email: "", category: "Cleaning", state: "Lagos", city: "Lagos Island", areas: [], experience: "1–3 years", documents: {}, status: "draft", ...db.application, ...patch };
        }),
      submitApplication: () =>
        run((db) => {
          if (!db.application) return;
          db.application.status = "submitted";
          db.application.submittedAt = iso();
          log(db, `New provider application from ${db.application.name}`);
        }),
      /** Admin decision on the pending application. Approval turns it into the live provider account. */
      reviewApplication: (approve: boolean, note?: string) =>
        run((db) => {
          const a = db.application;
          if (!a || a.status !== "submitted") return;
          a.status = approve ? "approved" : "rejected";
          a.reviewedAt = iso();
          a.note = note;
          log(db, `Application from ${a.name} ${approve ? "approved" : "rejected"}`);
          if (approve) {
            Object.assign(db.provider, { name: a.name, business: a.business, phone: a.phone, city: a.city, areas: a.areas, verification: "approved" });
            db.provider.documents = db.provider.documents.map((d) => ({ ...d, file: d.id === "nin" ? a.documents.nin : a.documents.address, status: "approved" as const }));
            notify(db, "provider", { kind: "booking", title: "You're verified", body: "Your profile is live. Customers in your areas can now request quotes.", href: "/provider" });
          }
        }),
      setOnboarded: () => dispatch({ type: "set", patch: { onboarded: true } }),
      setLocation: (location: string, area: string) => dispatch({ type: "set", patch: { location, area } }),
      setNotify: (notify: State["notify"]) => dispatch({ type: "set", patch: { notify } }),
      setAddresses: (list: Address[]) => run((db) => void (db.addresses = list)),
      resetDemo: () => dispatch({ type: "reset" }),
      updateProfile: (p: { name?: string; phone?: string; email?: string }) => run((db) => void Object.assign(db.customers.find((c) => c.id === ME)!, p)),

      /* customer */
      toggleFavorite: (slug: string) =>
        run((db) => {
          db.favorites = db.favorites.includes(slug) ? db.favorites.filter((s) => s !== slug) : [...db.favorites, slug];
        }),
      requestQuote: (q: QuoteInput) => {
        const l = getListing(q.slug)!;
        const max = Math.max(...dbRef.current.bookings.map((b) => Number(b.id.split("-").pop())));
        const id = `AH-BK-${max + 1}`;
        run((db) => {
          const a = db.addresses.find((x) => x.id === q.addressId) ?? db.addresses[0];
          const p = getProvider(l.providerId);
          db.bookings.unshift({ id, customerId: ME, providerId: l.providerId, listingSlug: l.slug, title: l.title, description: q.description, photos: q.photos, address: { label: a.label, line: a.line, short: a.short }, area: q.area, date: q.date, status: "requested", events: [{ type: "requested", at: iso() }] });
          const t = ensureThread(db, ME, l.providerId, id);
          post(db, t.id, "customer", { text: `Hi ${first(p.name)}, ${q.description}` });
          for (const src of q.photos.slice(0, 2)) post(db, t.id, "customer", { kind: "image", src });
          if (l.providerId === PRO) {
            const me = db.customers.find((c) => c.id === ME)!;
            notify(db, "provider", { kind: "request", title: `New request from ${me.name}`, body: `${l.title} · ${a.short}${q.photos.length ? ` · ${q.photos.length} photos` : ""}`, href: `/provider/requests?id=${id}` });
          }
        });
        return id;
      },
      sendMessage: (tId: string, from: Message["from"], body: { text?: string; src?: string }) => {
        run((db) => {
          post(db, tId, from, body.src ? { kind: "image", src: body.src } : { text: body.text });
          const t = db.threads.find((x) => x.id === tId)!;
          const cust = db.customers.find((c) => c.id === t.customerId)!;
          if (from === "customer" && t.providerId === PRO) notify(db, "provider", { kind: "message", title: `${cust.name} sent a message`, body: body.text ? `“${body.text}”` : "Sent a photo", href: `/provider/messages?with=${t.customerId}` });
          if (from === "provider") notify(db, "customer", { kind: "message", title: `${first(getProvider(t.providerId).name)} sent ${body.src ? "you a photo" : "a message"}`, body: body.text ? `“${body.text}”` : "Tap to view", href: `/messages?with=${t.providerId}` });
        });
        const t = dbRef.current.threads.find((x) => x.id === tId);
        if (from === "customer" && t && t.providerId !== PRO) {
          setTimeout(() => run((db) => post(db, tId, "provider", { text: `Thanks! ${first(getProvider(t.providerId).name)} here, noted. I'll get back to you shortly.` })), 1800);
        }
      },
      readThread: (tId: string, who: "customer" | "provider") =>
        run((db) => {
          const t = db.threads.find((x) => x.id === tId);
          if (t && t.unread[who]) t.unread[who] = 0;
        }),
      respondQuote: (id: string, accept: boolean) =>
        run((db) => {
          const b = bk(db, id);
          if (!b.quotation || b.quotation.status !== "pending") return;
          if (!move(b, accept ? "scheduled" : "declined")) return;
          b.quotation.status = accept ? "accepted" : "declined";
          b.date = b.quotation.date;
          b.events.push({ type: accept ? "accepted" : "declined", at: iso() });
          const t = ensureThread(db, b.customerId, b.providerId, b.id);
          post(db, t.id, "customer", { text: accept ? `I've accepted quotation ${b.quotation.ref}. See you on the day!` : `I've declined quotation ${b.quotation.ref}, thank you.` });
          if (accept) notify(db, "customer", { kind: "booking", title: "Booking confirmed", body: `${b.id} is scheduled for ${new Date(b.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}.`, href: `/bookings/${b.id}` });
          if (b.providerId === PRO) notify(db, "provider", { kind: "booking", title: accept ? `${custName(db, b)} accepted your quote` : `${custName(db, b)} declined your quote`, body: `${b.title} · ${naira(b.quotation.amount)}`, href: accept ? "/provider/jobs" : `/provider/requests?id=${b.id}` });
        }),
      confirmCompletion: (id: string) =>
        run((db) => {
          const b = bk(db, id);
          if (!move(b, "awaiting_payment")) return;
          b.events.push({ type: "confirmed", at: iso() });
          if (b.providerId === PRO) notify(db, "provider", { kind: "booking", title: `${custName(db, b)} confirmed the job`, body: `${b.title} · payment of ${naira(b.quotation!.amount)} is on its way`, href: "/provider/jobs?tab=pay" });
        }),
      pay: (id: string, method: "card" | "transfer" | "ussd") =>
        run((db) => {
          const b = bk(db, id);
          const amount = b.quotation!.amount;
          const commission = Math.round(amount * COMMISSION_RATE);
          if (!move(b, "completed")) return;
          b.payment = { ref: `PSK_${Math.random().toString(16).slice(2, 10)}`, amount, commission, method, at: iso() };
          b.events.push({ type: "paid", at: iso() });
          const p = getProvider(b.providerId);
          notify(db, "customer", { kind: "payment", title: "Payment received", body: `${naira(amount)} paid to ${p.name} via Paystack. Receipt sent to your email.`, href: `/bookings/${b.id}` });
          if (b.providerId === PRO) {
            const c = custName(db, b);
            db.provider.wallet.unshift({ id: `tx-${b.id}`, kind: "earning", title: `${b.title} · ${abbrev(c)}`, ref: b.id, amount: amount - commission, gross: amount, commission, at: iso(), status: "credited" });
            db.provider.monthEarned += amount - commission;
            notify(db, "provider", { kind: "payout", title: `+${naira(amount - commission)} credited`, body: `${c} paid ${naira(amount)} for ${b.title}. Your 90% is in your wallet.`, href: "/provider/payouts" });
          }
        }),
      review: (id: string, r: Omit<Review, "at">) =>
        run((db) => {
          const b = bk(db, id);
          b.review = { ...r, at: iso() };
          b.events.push({ type: "reviewed", at: iso() });
          if (b.providerId === PRO) notify(db, "provider", { kind: "review", title: `New ${r.stars}-star review`, body: `${custName(db, b)}: “${r.text.slice(0, 80)}”`, href: "/provider" });
        }),
      cancel: (id: string, reason: string) =>
        run((db) => {
          const b = bk(db, id);
          if (!move(b, "cancelled")) return;
          b.cancelReason = reason;
          b.events.push({ type: "cancelled", at: iso(), note: reason });
          if (b.quotation?.status === "pending") b.quotation.status = "declined";
          if (b.providerId === PRO) notify(db, "provider", { kind: "booking", title: `${custName(db, b)} cancelled a booking`, body: `${b.title} · ${reason}`, href: "/provider/jobs" });
        }),
      complain: (c: Omit<Complaint, "id" | "status" | "at">) => {
        const id = `CMP-${Math.max(118, ...dbRef.current.complaints.map((x) => Number(x.id.split("-").pop()))) + 1}`;
        run((db) => {
          db.complaints.unshift({ ...c, id, status: "open", at: iso(), notes: [] });
          log(db, `New complaint ${id} on ${c.bookingId}`);
          notify(db, "customer", { kind: "complaint", title: `Complaint ${id} received`, body: "Our support team replies by email and in-app within 24 hours.", href: "/help" });
        });
        return id;
      },
      readNotification: (id: string) =>
        run((db) => {
          const n = db.notifications.find((x) => x.id === id);
          if (n) n.read = true;
        }),
      readAll: (aud: Audience) => run((db) => db.notifications.forEach((n) => n.audience === aud && (n.read = true))),
      saveAddress: (a: Address) =>
        run((db) => {
          const i = db.addresses.findIndex((x) => x.id === a.id);
          if (i >= 0) db.addresses[i] = a;
          else db.addresses.push(a);
        }),
      removeAddress: (id: string) =>
        run((db) => {
          db.addresses = db.addresses.filter((a) => a.id !== id);
          if (!db.addresses.some((a) => a.primary) && db.addresses[0]) db.addresses[0].primary = true;
        }),
      setDefaultAddress: (id: string) => run((db) => db.addresses.forEach((a) => (a.primary = a.id === id))),

      /* provider (Emeka) */
      sendQuotation: (id: string, q: { amount: number; date: string; notes: string; validHours: number }) =>
        run((db) => {
          const b = bk(db, id);
          if (!move(b, "quoted")) return;
          b.quotation = { ref: `AH-QT-${20500 + db.bookings.length}`, amount: q.amount, scope: b.description.split(".")[0], notes: q.notes, supplies: "Provided by Emeka", date: q.date, validHours: q.validHours, sentAt: iso(), status: "pending" };
          b.events.push({ type: "quoted", at: iso() });
          const t = ensureThread(db, b.customerId, PRO, b.id);
          post(db, t.id, "provider", { kind: "quote", bookingId: b.id });
          notify(db, "customer", { kind: "quote", title: "New quotation from Emeka", body: `${naira(q.amount)} for ${b.title}. Review and accept.`, href: `/bookings/${b.id}/quotation` });
        }),
      declineRequest: (id: string) =>
        run((db) => {
          const b = bk(db, id);
          if (!move(b, "declined")) return;
          b.events.push({ type: "declined", at: iso(), note: "Provider unavailable" });
          notify(db, "customer", { kind: "booking", title: "Emeka can't take this job", body: `${b.title} · try another verified provider.`, href: "/services" });
        }),
      startJob: (id: string) =>
        run((db) => {
          const b = bk(db, id);
          if (!move(b, "in_progress")) return;
          b.events.push({ type: "on_the_way", at: iso() }, { type: "started", at: iso() });
          notify(db, "customer", { kind: "booking", title: "Job started", body: `Emeka started your ${b.title}.`, href: `/bookings/${b.id}` });
        }),
      markDone: (id: string) =>
        run((db) => {
          const b = bk(db, id);
          b.providerDoneAt = iso();
          b.events.push({ type: "provider_done", at: iso() });
          notify(db, "customer", { kind: "booking", title: "Emeka marked the job done", body: `Check the work, then confirm and pay ${naira(b.quotation!.amount)} in Alihome. Never pay in cash.`, href: `/bookings/${b.id}` });
        }),
      /** Provider asks the customer to pay in Alihome. One reminder per booking every 24 hours. */
      remindPayment: (id: string) =>
        run((db) => {
          const b = bk(db, id);
          const due = b.status === "awaiting_payment";
          if (!due && !(b.status === "in_progress" && b.providerDoneAt)) return;
          if (b.payRemindedAt && Date.now() - new Date(b.payRemindedAt).getTime() < REMIND_EVERY_MS) return;
          b.payRemindedAt = iso();
          post(db, ensureThread(db, b.customerId, b.providerId, b.id).id, "provider", { text: ASK_TO_PAY });
          notify(db, "customer", { kind: "payment", title: "Payment reminder", body: `${due ? "Pay" : "Confirm the job, then pay"} ${naira(b.quotation!.amount)} for ${b.title} in Alihome. Never pay in cash.`, href: due ? `/checkout?booking=${b.id}` : `/bookings/${b.id}` });
        }),
      /** Admin: settle the provider's oldest pending withdrawal (approve-and-pay or reject). */
      settleWithdrawal: (status: "paid" | "rejected") =>
        run((db) => {
          const t = [...db.provider.wallet].reverse().find((x) => x.kind === "withdrawal" && x.status === "pending");
          if (!t) return;
          t.status = status;
          notify(db, "provider", { kind: "payout", title: status === "paid" ? "Withdrawal paid" : "Withdrawal rejected", body: status === "paid" ? `${naira(-t.amount)} was sent to your bank.` : `${naira(-t.amount)} is back in your wallet.`, href: "/provider/payouts" });
        }),
      /* ---------- admin desk ---------- */
      adminSignIn: () => dispatch({ type: "set", patch: { adminSignedIn: true } }),
      adminSignOut: () => dispatch({ type: "set", patch: { adminSignedIn: false } }),
      /** Verify, reject, suspend or reactivate a provider in the directory. */
      setProviderStatus: (id: string, status: ProviderStatus, note?: string) =>
        run((db) => {
          const p = db.admin.providers.find((x) => x.id === id);
          if (p) {
            p.status = status;
            p.decidedAt = iso();
            if (note !== undefined) p.note = note;
          }
          if (id === PRO) {
            db.provider.verification = status === "verified" ? "approved" : status === "pending" ? "submitted" : "draft";
            if (status === "suspended") db.provider.available = false;
            notify(db, "provider", {
              kind: "booking",
              title: status === "suspended" ? "Your account is suspended" : status === "verified" ? "Your account is active" : "Account update",
              body: status === "suspended" ? note || "Contact support to resolve the issue." : "Customers can send you requests again.",
              href: "/provider/profile",
            });
          }
          log(db, `${p?.name ?? id} → ${status}`);
        }),
      settleWithdrawalById: (id: string, status: "approved" | "paid" | "rejected") =>
        run((db) => {
          const w = db.admin.withdrawals.find((x) => x.id === id);
          if (w) {
            w.status = status;
            w.decidedAt = iso();
            log(db, `Withdrawal ${id} (${naira(w.amount)}, ${w.providerName}) → ${status}`);
            return;
          }
          const t = db.provider.wallet.find((x) => x.id === id && x.kind === "withdrawal");
          if (!t) return;
          if (status === "approved") {
            log(db, `Withdrawal ${id} (${naira(-t.amount)}, ${db.provider.name}) approved`);
            notify(db, "provider", { kind: "payout", title: "Withdrawal approved", body: `${naira(-t.amount)} will reach ${t.title.replace("To ", "")} shortly.`, href: "/provider/payouts" });
            return;
          }
          t.status = status;
          log(db, `Withdrawal ${id} (${naira(-t.amount)}, ${db.provider.name}) → ${status}`);
          notify(db, "provider", { kind: "payout", title: status === "paid" ? "Withdrawal paid" : "Withdrawal rejected", body: status === "paid" ? `${naira(-t.amount)} was sent to your bank.` : `${naira(-t.amount)} is back in your wallet.`, href: "/provider/payouts" });
        }),
      setCustomerBlocked: (id: string, blocked: boolean) =>
        run((db) => {
          db.admin.blocked = blocked ? [...new Set([...db.admin.blocked, id])] : db.admin.blocked.filter((x) => x !== id);
          log(db, `Customer ${db.customers.find((c) => c.id === id)?.name ?? id} ${blocked ? "blocked" : "unblocked"}`);
        }),
      adminCancelBooking: (id: string, reason: string) =>
        run((db) => {
          const b = bk(db, id);
          if (!move(b, "cancelled")) return;
          b.cancelReason = reason;
          b.events.push({ type: "cancelled", at: iso(), note: reason });
          if (b.quotation?.status === "pending") b.quotation.status = "declined";
          if (b.customerId === ME) notify(db, "customer", { kind: "booking", title: `${b.id} was cancelled by Alihome`, body: reason, href: `/bookings/${b.id}` });
          if (b.providerId === PRO) notify(db, "provider", { kind: "booking", title: `${b.id} was cancelled by Alihome`, body: reason, href: "/provider/jobs" });
          log(db, `Booking ${id} cancelled by admin`);
        }),
      setComplaint: (id: string, patch: Partial<Pick<Complaint, "status" | "refund">>, note?: string) =>
        run((db) => {
          const c = db.complaints.find((x) => x.id === id);
          if (!c) return;
          Object.assign(c, patch);
          if (note) c.notes = [...(c.notes ?? []), { who: "Ernest", at: iso(), text: note }];
          const b = db.bookings.find((x) => x.id === c.bookingId);
          if (patch.status && b?.customerId === ME) {
            const label = { open: "reopened", investigating: "being investigated", refund_recorded: "refunded", resolved: "resolved" }[patch.status];
            notify(db, "customer", { kind: "complaint", title: `Complaint ${id} ${label}`, body: patch.refund ? `A refund of ${naira(patch.refund)} was recorded for ${c.bookingId}.` : `Your complaint about ${c.bookingId} is ${label}.`, href: "/help" });
          }
          if (patch.status) log(db, `Complaint ${id} → ${patch.status}`);
        }),
      setReviewHidden: (bookingId: string, hidden: boolean) =>
        run((db) => {
          const b = bk(db, bookingId);
          if (b.review) b.review.hidden = hidden;
          log(db, `Review on ${bookingId} ${hidden ? "hidden" : "restored"}`);
        }),
      setStateLive: (name: string, live: boolean) =>
        run((db) => {
          const st = db.settings.states.find((x) => x.name === name);
          if (st) st.live = live;
          log(db, `${name} ${live ? "is live" : "hidden"}`);
        }),
      addState: (name: string) => run((db) => void db.settings.states.push({ name, live: false, areas: [] })),
      setAreas: (state: string, areas: string[]) =>
        run((db) => {
          const st = db.settings.states.find((x) => x.name === state);
          if (st) st.areas = areas;
        }),
      setCategoryLive: (name: string, live: boolean) =>
        run((db) => {
          const c = db.settings.categories.find((x) => x.name === name);
          if (c) c.live = live;
          log(db, `Category ${name} ${live ? "live" : "hidden"}`);
        }),
      addCategory: (name: string) => run((db) => void db.settings.categories.push({ name, icon: "grid", live: false })),
      saveBanner: (b: Banner) =>
        run((db) => {
          const i = db.settings.banners.findIndex((x) => x.id === b.id);
          if (i >= 0) db.settings.banners[i] = b;
          else db.settings.banners.push(b);
        }),
      removeBanner: (id: string) => run((db) => void (db.settings.banners = db.settings.banners.filter((x) => x.id !== id))),
      setProvider: (patch: Partial<DB["provider"]>) => run((db) => void Object.assign(db.provider, patch)),
      saveService: (s: ProviderService) =>
        run((db) => {
          const i = db.provider.services.findIndex((x) => x.id === s.id);
          if (i >= 0) db.provider.services[i] = s;
          else db.provider.services.unshift(s);
        }),
      withdraw: (amount: number, bankId: string) =>
        run((db) => {
          const bank = db.provider.bank.find((x) => x.id === bankId)!;
          const id = `WD-0${200 + db.provider.wallet.filter((t) => t.kind === "withdrawal").length}`;
          db.provider.wallet.unshift({ id, kind: "withdrawal", title: `To ${bank.name}`, ref: id, amount: -amount, at: iso(), status: "pending" });
          log(db, `Withdrawal request ${id} from ${db.provider.name}: ${naira(amount)}`);
          notify(db, "provider", { kind: "payout", title: "Withdrawal under review", body: `${naira(amount)} to ${bank.name} is waiting for admin approval.`, href: "/provider/payouts" });
        }),
    };
  }, [dispatch, toast]);
}

/* ---------- selectors ---------- */

export function useDB() {
  return useStore().state.db;
}

export function walletSummary(db: DB) {
  const w = db.provider.wallet;
  const available = w.filter((t) => t.status !== "rejected").reduce((s, t) => s + t.amount, 0);
  const pending = -w.filter((t) => t.kind === "withdrawal" && t.status === "pending").reduce((s, t) => s + t.amount, 0);
  return { available, pending, month: db.provider.monthEarned };
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export { ME, PRO };
