"use client";

import { ASK_TO_CONFIRM, ASK_TO_PAY, REMIND_EVERY_MS } from "@/lib/policy";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { useIsMobile } from "@/components/device";
import { getListing, getProvider, restoreLiveProviders } from "@/lib/catalog";
import { hintFor, writeHint } from "@/lib/session-hint";
import { ME, PRO, createSeed } from "@/lib/data/seed";
import { onMessageEvent, onTypingEvent, setTypingSocket } from "@/lib/typing";
import { AUTO_RELEASE_DAYS, canMove, COMMISSION_RATE } from "@/lib/data/rules";
import type { Address, Audience, Banner, Booking, BookingStatus, Complaint, DB, DisputeDecision, DisputeWant, Message, Notification, ProviderApplication, ProviderService, ProviderStatus, Review } from "@/lib/data/types";
import { autoReleaseAt, fmtDayTime, naira, threadId } from "@/lib/data/view";
import { ApiError, LIVE, accessToken, canSwitch, onSession, refresh, sessionUser, type Role, signOut, switchAccount } from "@/lib/api/client";
import type { AdminLive } from "@/lib/api/admin";
import { createLiveActions } from "@/lib/api/actions";
import { loadLive, type LiveSlice } from "@/lib/api/sync";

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
  /** Live mode: catalog providers with live listings in the API (the rest can't be booked yet). Null until loaded. */
  liveProviders?: string[] | null;
  /** Live mode: the provider profile that is the signed-in customer's own (same phone or email). */
  ownProviders?: string[];
  /** Live mode: the admin desk's data from /v1/admin (kept in memory only, never in localStorage). */
  adminLive?: AdminLive | null;
};

/** Live mode starts from the demo settings and catalog, without the demo's people, bookings and messages. */
function liveSeed(): DB {
  const db = createSeed();
  const me = db.customers.find((c) => c.id === ME)!;
  return {
    ...db,
    customers: [{ ...me, name: "", phone: "", email: "", avatar: undefined }],
    addresses: [],
    bookings: [],
    threads: [],
    messages: [],
    notifications: [],
    complaints: [],
    favorites: [],
    application: null,
    provider: { ...db.provider, wallet: [], bank: [], monthEarned: 0 },
  };
}

const initial = (): State => ({ hydrated: false, signedIn: false, providerSignedIn: false, adminSignedIn: false, onboarded: false, location: "Lagos", area: "Lekki", notify: { inApp: true, email: true, offers: false }, db: LIVE ? liveSeed() : createSeed(), liveProviders: null });

type Action =
  | { type: "hydrate"; state: Partial<State> }
  | { type: "set"; patch: Partial<State> }
  | { type: "db"; fn: (db: DB) => void }
  | { type: "reset" }
  | { type: "live"; slice: LiveSlice }
  | { type: "admin"; live: AdminLive | null };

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
    case "live": {
      const { provider, liveProviders, ownProviders, settings, favorites, prefs, ...rest } = a.slice;
      const db = { ...state.db, ...rest, provider: provider ? { ...state.db.provider, ...provider } : state.db.provider, settings: settings ?? state.db.settings, favorites: favorites ?? state.db.favorites };
      // Keep a placeholder for the signed-in customer until their account loads (screens look up ME).
      if (!db.customers.some((c) => c.id === ME)) db.customers = [...db.customers, liveSeed().customers[0]];
      return { ...state, db, liveProviders, ownProviders, notify: prefs ? { ...state.notify, ...prefs } : state.notify };
    }
    case "admin":
      return { ...state, adminLive: a.live };
    case "reset":
      return { ...initial(), hydrated: true, signedIn: state.signedIn, providerSignedIn: state.providerSignedIn, adminSignedIn: state.adminSignedIn, onboarded: true, location: state.location, area: state.area };
  }
}

export const STORAGE_KEY = LIVE ? "alihome:live:v1" : "alihome:v6";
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
/** Customer notifications belong to the signed-in demo customer only. */
function notifyCustomer(db: DB, b: Booking, n: Omit<Notification, "id" | "audience" | "at" | "read">) {
  if (b.customerId === ME) notify(db, "customer", n);
}
/**
 * Ends the hold on a payment: `refund` goes back to the customer, Alihome keeps 10% of the rest and the
 * remainder is released to the provider's wallet. Runs once per payment.
 */
function settle(db: DB, b: Booking, refund: number) {
  const p = b.payment;
  if (!p || p.status !== "held") return;
  const rest = p.amount - refund;
  p.commission = Math.round(rest * COMMISSION_RATE);
  p.status = rest > 0 ? "released" : "refunded";
  p.settledAt = iso();
  if (refund) {
    p.refunded = refund;
    b.events.push({ type: "refunded", at: iso() });
    notifyCustomer(db, b, { kind: "payment", title: `Refund of ${naira(refund)}`, body: `${b.title} · the refund goes back to the card or account you paid with.`, href: `/bookings/${b.id}` });
  }
  if (rest <= 0) return;
  b.events.push({ type: "released", at: iso() });
  if (b.providerId === PRO) {
    const net = rest - p.commission;
    db.provider.wallet.unshift({ id: `tx-${b.id}`, kind: "earning", title: `${b.title} · ${abbrev(custName(db, b))}`, ref: b.id, amount: net, gross: rest, commission: p.commission, at: iso(), status: "credited" });
    db.provider.monthEarned += net;
    notify(db, "provider", { kind: "payout", title: `+${naira(net)} released`, body: `${b.title} for ${custName(db, b)}. Your 90% is in your wallet.`, href: "/provider/payouts" });
  }
}
/** Releases the money of a job marked done that the customer neither confirmed nor disputed. */
function releaseUnconfirmed(db: DB, b: Booking, by: "admin" | "auto") {
  if (b.status !== "in_progress" || !b.providerDoneAt || b.payment?.status !== "held" || !move(b, "completed")) return;
  b.events.push({ type: "confirmed", at: iso(), note: by === "auto" ? "Released automatically" : "Released by Alihome" });
  settle(db, b, 0);
  log(db, `Payment for ${b.id} released ${by === "auto" ? `automatically after ${AUTO_RELEASE_DAYS} days` : "by admin"}`);
  notifyCustomer(db, b, { kind: "payment", title: by === "auto" ? "Payment released automatically" : "Payment released by Alihome", body: `${b.title} was marked done and not disputed.`, href: `/bookings/${b.id}` });
}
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
    // First, so the saved bookings and chats below find the people they name.
    if (LIVE) restoreLiveProviders();
    dispatch({ type: "hydrate", state: saved.db ? saved : { ...saved, db: LIVE ? liveSeed() : createSeed() } });
  }, []);

  useEffect(() => {
    if (!state.hydrated) return;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { hydrated, adminLive, ...rest } = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
  }, [state]);

  // Who is signed in, for the middleware and the first paint of the navbar. A layout effect, so it is written before
  // any page effect that moves on after signing in or out asks the server for the next page.
  useLayoutEffect(() => {
    if (LIVE && state.hydrated) writeHint(hintFor(state));
  }, [state.hydrated, state.signedIn, state.providerSignedIn, state.adminSignedIn]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // Demo mode only: stand-ins for other providers and for the server's 3-day release.
  useProviderSimulation(LIVE ? { ...state, hydrated: false } : state, dispatch);
  useAutoRelease(LIVE ? { ...state, hydrated: false } : state, dispatch);
  useLiveSync(state.hydrated, state.signedIn, state.providerSignedIn, dispatch);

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

/** Live mode: asks for a fresh copy of the signed-in people's data (after an action, or a realtime event). */
let liveSync: () => Promise<void> = async () => undefined;
export const syncLive = () => liveSync();

/** The two apps that sync people's data and keep a realtime connection (the admin desk loads its own). */
type AppRole = Exclude<Role, "admin">;
const ROLES: AppRole[] = ["customer", "provider"];
const REALTIME_EVENTS = ["message:new", "booking:updated", "notification:new", "thread:read"];

/**
 * Live mode: restores the sessions from the refresh cookies, loads the data, and keeps it fresh through the
 * realtime connection (long-polling through the site's own origin) with a slow poll as a safety net.
 */
function useLiveSync(hydrated: boolean, signedIn: boolean, providerSignedIn: boolean, dispatch: React.Dispatch<Action>) {
  const inflight = useRef<Promise<void> | null>(null);
  const queued = useRef<Promise<void> | null>(null);
  const flags = useRef({ signedIn, providerSignedIn });
  flags.current = { signedIn, providerSignedIn };

  /**
   * Loads the latest data. Resolves once the store holds data fetched after the call, so an action can
   * wait for its own change (e.g. accept a quote, then open checkout). Overlapping calls share one follow-up run.
   */
  const sync = useCallback((): Promise<void> => {
    if (inflight.current) {
      return (queued.current ??= inflight.current.then(() => {
        queued.current = null;
        return syncRef.current();
      }));
    }
    const run = (async () => {
      try {
        const slice = await loadLive({ customer: sessionUser("customer"), provider: sessionUser("provider") });
        dispatch({ type: "live", slice });
      } catch {
        // Offline or the API is down: keep showing the last data; the next poll tries again.
      } finally {
        inflight.current = null;
      }
    })();
    inflight.current = run;
    return run;
  }, [dispatch]);
  const syncRef = useRef(sync);
  syncRef.current = sync;

  useEffect(() => {
    if (!LIVE) return;
    liveSync = sync;
    // A session that ends (expired, signed out elsewhere) signs that app out here too.
    return onSession((role, user) => {
      if (!user) dispatch({ type: "set", patch: role === "customer" ? { signedIn: false } : role === "provider" ? { providerSignedIn: false } : { adminSignedIn: false } });
    });
  }, [sync, dispatch]);

  // After storage is read: bring back the sessions the flags say we had, then load.
  useEffect(() => {
    if (!LIVE || !hydrated) return;
    // Left over from when both could be signed in at once: keep the one for the page that is open.
    if (flags.current.signedIn && flags.current.providerSignedIn) {
      const drop: AppRole = window.location.pathname.startsWith("/provider") ? "customer" : "provider";
      flags.current = { signedIn: drop !== "customer", providerSignedIn: drop !== "provider" };
      dispatch({ type: "set", patch: flags.current });
      void signOut(drop).catch(() => undefined);
    }
    const want = ROLES.filter((r) => (r === "customer" ? flags.current.signedIn : flags.current.providerSignedIn) && !sessionUser(r));
    void Promise.all(want.map((r) => refresh(r).catch(() => null))).then(() => sync());
  }, [hydrated, sync, dispatch]);

  // Poll every 20 seconds while the tab is visible, and right away when it comes back.
  useEffect(() => {
    if (!LIVE || !hydrated) return;
    const tick = () => document.visibilityState === "visible" && void sync();
    const t = setInterval(tick, 20_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [hydrated, sync]);

  // Realtime: one connection per signed-in app; any event triggers a (debounced) reload.
  useEffect(() => {
    if (!LIVE || !hydrated) return;
    type Sock = { close(): void };
    const socks: Partial<Record<AppRole, Sock>> = {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    const kick = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void sync(), 250);
    };
    const connect = async (role: AppRole) => {
      if (socks[role] || !(await accessToken(role)) || !alive) return;
      const { io } = await import("socket.io-client");
      if (socks[role] || !alive) return;
      const s = io({
        path: "/realtime",
        addTrailingSlash: false,
        // The site's proxy carries plain HTTP only, so long-polling (no WebSocket upgrade).
        transports: ["polling"],
        auth: (cb) => void accessToken(role).then((token) => cb({ token })),
      });
      for (const ev of REALTIME_EVENTS) s.on(ev, kick);
      s.on("typing", onTypingEvent);
      s.on("message:new", onMessageEvent);
      setTypingSocket(role, s);
      s.on("auth:expired", () => {
        s.disconnect();
        s.connect();
      });
      socks[role] = s;
    };
    const drop = (role: AppRole) => {
      socks[role]?.close();
      setTypingSocket(role, null);
      delete socks[role];
    };
    const off = onSession((role, user) => (role === "admin" ? undefined : user ? void connect(role) : drop(role)));
    for (const r of ROLES) if (sessionUser(r)) void connect(r);
    return () => {
      alive = false;
      off();
      ROLES.forEach(drop);
      clearTimeout(timer);
    };
  }, [hydrated, sync]);
}

/** Stands in for the backend's scheduled job that releases unconfirmed payments after AUTO_RELEASE_DAYS. */
function useAutoRelease(state: State, dispatch: React.Dispatch<Action>) {
  const { hydrated, db } = state;
  useEffect(() => {
    if (!hydrated) return;
    const check = () => {
      const now = new Date().toISOString();
      const due = db.bookings.filter((b) => (autoReleaseAt(b) ?? "9") <= now).map((b) => b.id);
      if (due.length) dispatch({ type: "db", fn: (d) => due.forEach((id) => releaseUnconfirmed(d, bk(d, id), "auto")) });
    };
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, [hydrated, db, dispatch]);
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
    const out = sessionStorage.getItem("alihome:provider-logout");
    if (out) {
      sessionStorage.removeItem("alihome:provider-logout");
      // "customer": they asked to use a customer account and have to log in to it (see useSwitchToCustomer).
      // "to:<page>": they moved to their customer account without logging in again (see useSwitchAccount).
      router.replace(out.startsWith("to:") ? out.slice(3) : out === "customer" ? "/welcome?as=customer" : "/become-a-provider");
    } else router.replace(`/provider/login?next=${encodeURIComponent(pathname + window.location.search)}`);
  }, [state.hydrated, state.providerSignedIn, router, pathname]);
  return state.hydrated && state.providerSignedIn;
}

const onSessionChange = (changed: () => void) => onSession(() => changed());
/** Just moved to the provider account: its pages open without the "you're signed in as a provider" note. */
const SWITCHED = "alihome:switched";

/**
 * Live: move to the person's other account (a customer to their provider account, a provider to their customer
 * account) without logging in again. `can` says whether this session may: the server needs an account of the other
 * kind on the phone or email the log in code was sent to, and makes the customer account when a provider has none.
 * One account stays open in the browser, as before: the one they moved to.
 */
export function useSwitchAccount(from: AppRole) {
  const can = useSyncExternalStore(onSessionChange, () => LIVE && canSwitch(from), () => false);
  const { state, toast } = useStore();
  const { signIn, providerSignIn } = useActions();
  const router = useRouter();
  const mobile = useIsMobile();
  const admin = state.adminSignedIn;
  const [busy, setBusy] = useState(false);
  const go = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const user = await switchAccount(from);
      // Written before the next page is asked for, so the server sends the page of the account now open.
      writeHint(hintFor({ signedIn: user.role === "customer", providerSignedIn: user.role === "provider", adminSignedIn: admin }));
      if (user.role === "provider") {
        sessionStorage.setItem(SWITCHED, String(Date.now()));
        providerSignIn();
        toast("You're in your provider account");
        router.push("/provider");
      } else {
        // On a provider page its guard does the move (it runs after this and would win); a public page stays open.
        const home = mobile ? "/" : "/bookings";
        const leave = window.location.pathname.startsWith("/provider");
        if (leave) sessionStorage.setItem("alihome:provider-logout", `to:${home}`);
        signIn({});
        toast("You're in your customer account");
        if (leave) router.push(home);
      }
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't switch accounts. Please try again.");
    } finally {
      setBusy(false);
    }
  }, [busy, from, admin, mobile, signIn, providerSignIn, toast, router]);
  return { can, busy, go };
}

/**
 * Live: a provider who wants to book something needs a customer account. Moves straight to it when the session
 * allows (see useSwitchAccount). Otherwise ends the provider session and opens the customer log in, which then opens
 * (or creates) the customer account instead of going back to the dashboard.
 */
export function useSwitchToCustomer() {
  const { providerSignOut } = useActions();
  const router = useRouter();
  const { can, go } = useSwitchAccount("provider");
  return useCallback(() => {
    if (can) return void go();
    providerSignOut();
    // On a provider page its guard does the move (it runs after this and would win); elsewhere the push does.
    sessionStorage.setItem("alihome:provider-logout", "customer");
    router.push("/welcome?as=customer");
  }, [can, go, providerSignOut, router]);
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
    if (!state.hydrated || state.signedIn) return;
    // A provider's browser: the customer pages aren't theirs. The dashboard says why they landed there.
    if (LIVE && state.providerSignedIn) {
      // Moved to the provider account a moment ago (useSwitchAccount): no note needed.
      const moved = Date.now() - Number(sessionStorage.getItem(SWITCHED)) < 5000;
      return void router.replace(moved ? "/provider" : "/provider?notice=customer");
    }
    // Just after an explicit log out, go home instead of asking them to sign in again. (Only for a few seconds: a
    // log out on a public page leaves the mark behind, and a later visit here should still offer the sign-in.)
    const left = Number(sessionStorage.getItem("alihome:customer-logout"));
    if (left && Date.now() - left < 5000) {
      router.replace("/");
    } else router.replace(`/welcome?next=${encodeURIComponent(pathname + window.location.search)}`);
  }, [state.hydrated, state.signedIn, state.providerSignedIn, router, pathname]);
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
    const demo = {
      toast,
      /* session */
      signIn: (u: { name?: string; phone?: string; email?: string }) => {
        run((db) => {
          const me = db.customers.find((c) => c.id === ME)!;
          if (u.name) me.name = u.name;
          if (u.phone) me.phone = u.phone;
          if (u.email) me.email = u.email;
        });
        sessionStorage.removeItem("alihome:customer-logout");
        dispatch({ type: "set", patch: { signedIn: true, onboarded: true } });
      },
      signOut: () => {
        sessionStorage.setItem("alihome:customer-logout", String(Date.now()));
        dispatch({ type: "set", patch: { signedIn: false } });
      },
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
            notify(db, "provider", { kind: "booking", title: "You're verified", body: "One step left: add photos and details to your service and send it for review. Customers see you once it's approved.", href: "/provider/services" });
          }
        }),
      setOnboarded: () => dispatch({ type: "set", patch: { onboarded: true } }),
      setLocation: (location: string, area: string) => dispatch({ type: "set", patch: { location, area } }),
      setNotify: (notify: State["notify"]) => dispatch({ type: "set", patch: { notify } }),
      resetDemo: () => dispatch({ type: "reset" }),
      /* account (customer or provider app) */
      updateProfile: async (as: Audience, p: { name?: string; avatar?: string | null }): Promise<boolean> => {
        run((db) => {
          const who = as === "provider" ? db.provider : db.customers.find((c) => c.id === ME)!;
          if (p.name) who.name = p.name;
          if (p.avatar) who.avatar = p.avatar;
        });
        return true;
      },
      /** Demo: any 6-digit code works, like the demo sign-in. */
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      requestContact: async (as: Audience, t: { phone: string } | { email: string }): Promise<boolean> => true,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      verifyContact: async (as: Audience, t: { phone: string } | { email: string }, code: string): Promise<boolean> => {
        run((db) => void Object.assign(as === "provider" ? db.provider : db.customers.find((c) => c.id === ME)!, t));
        return true;
      },
      signOutAll: async (as: Audience): Promise<boolean> => {
        dispatch({ type: "set", patch: as === "provider" ? { providerSignedIn: false } : { signedIn: false } });
        return true;
      },
      deleteAccount: async (as: Audience): Promise<boolean> => {
        dispatch({ type: "reset" });
        dispatch({ type: "set", patch: as === "provider" ? { providerSignedIn: false } : { signedIn: false } });
        return true;
      },

      /* customer */
      toggleFavorite: (slug: string) =>
        run((db) => {
          db.favorites = db.favorites.includes(slug) ? db.favorites.filter((s) => s !== slug) : [...db.favorites, slug];
        }),
      /** Resolves to the new booking id, or null if it failed (live mode shows why). */
      requestQuote: async (q: QuoteInput): Promise<string | null> => {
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
          if (from === "provider" && t.customerId === ME) notify(db, "customer", { kind: "message", title: `${first(getProvider(t.providerId).name)} sent ${body.src ? "you a photo" : "a message"}`, body: body.text ? `“${body.text}”` : "Tap to view", href: `/messages?with=${t.providerId}` });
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
      // `addressId` is used by live offers from chat (the API sets the job address); the demo keeps the booking's.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      respondQuote: (id: string, accept: boolean, addressId?: string) =>
        run((db) => {
          const b = bk(db, id);
          if (!b.quotation || b.quotation.status !== "pending") return;
          if (!move(b, accept ? "awaiting_payment" : "declined")) return;
          b.quotation.status = accept ? "accepted" : "declined";
          b.date = b.quotation.date;
          b.events.push({ type: accept ? "accepted" : "declined", at: iso() });
          const t = ensureThread(db, b.customerId, b.providerId, b.id);
          post(db, t.id, "customer", { text: accept ? `I've accepted quotation ${b.quotation.ref}. Paying in Alihome now.` : `I've declined quotation ${b.quotation.ref}, thank you.` });
          if (accept) notify(db, "customer", { kind: "payment", title: "Pay to book your job", body: `Pay ${naira(b.quotation.amount)} for ${b.title}. Alihome holds it until you confirm the job is done.`, href: `/checkout?booking=${b.id}` });
          if (b.providerId === PRO) notify(db, "provider", { kind: "booking", title: accept ? `${custName(db, b)} accepted your quote` : `${custName(db, b)} declined your quote`, body: accept ? `${b.title} · ${naira(b.quotation.amount)} · waiting for payment` : `${b.title} · ${naira(b.quotation.amount)}`, href: accept ? "/provider/jobs?tab=pay" : `/provider/requests?id=${b.id}` });
        }),
      confirmCompletion: async (id: string): Promise<boolean> => {
        run((db) => {
          const b = bk(db, id);
          if (b.payment?.status !== "held" || !move(b, "completed")) return;
          const c = db.complaints.find((x) => x.bookingId === id && x.dispute && !x.dispute.decision);
          if (c?.dispute) {
            c.dispute.decision = { type: "release", refund: 0, note: "The customer confirmed the work and closed the dispute.", at: iso(), by: "customer" };
            c.status = "resolved";
            log(db, `Dispute ${c.id} closed by the customer`);
          }
          b.events.push({ type: "confirmed", at: iso() });
          settle(db, b, 0);
          notifyCustomer(db, b, { kind: "payment", title: "Payment released", body: `You confirmed ${b.title}. ${naira(b.payment.amount)} was released for ${getProvider(b.providerId).name}.`, href: `/bookings/${b.id}` });
        });
        return true;
      },
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      pay: (id: string, method: "card" | "transfer" | "ussd", _receipt?: string): void | Promise<boolean> =>
        run((db) => {
          const b = bk(db, id);
          const amount = b.quotation!.amount;
          if (!move(b, "scheduled")) return;
          b.payment = { ref: `PSK_${Math.random().toString(16).slice(2, 10)}`, amount, commission: Math.round(amount * COMMISSION_RATE), method, at: iso(), status: "held" };
          b.events.push({ type: "paid", at: iso() });
          const p = getProvider(b.providerId);
          notify(db, "customer", { kind: "payment", title: "Payment received", body: `Your job with ${p.name} is booked. Alihome holds ${naira(amount)} until you confirm the work.`, href: `/bookings/${b.id}` });
          if (b.providerId === PRO) {
            notify(db, "provider", { kind: "payment", title: `${custName(db, b)} paid, job booked`, body: `${b.title} · ${naira(amount)} is held by Alihome and released when the customer confirms, or ${AUTO_RELEASE_DAYS} days after you mark the job done.`, href: "/provider/jobs" });
          }
        }),
      review: async (id: string, r: Omit<Review, "at">): Promise<boolean> => {
        run((db) => {
          const b = bk(db, id);
          b.review = { ...r, at: iso() };
          b.events.push({ type: "reviewed", at: iso() });
          if (b.providerId === PRO) notify(db, "provider", { kind: "review", title: `New ${r.stars}-star review`, body: `${custName(db, b)}: “${r.text.slice(0, 80)}”`, href: "/provider" });
        });
        return true;
      },
      cancel: async (id: string, reason: string): Promise<boolean> => {
        run((db) => {
          const b = bk(db, id);
          if (!move(b, "cancelled")) return;
          b.cancelReason = reason;
          b.events.push({ type: "cancelled", at: iso(), note: reason });
          if (b.quotation?.status === "pending") b.quotation.status = "declined";
          settle(db, b, b.payment?.amount ?? 0);
          if (b.providerId === PRO) notify(db, "provider", { kind: "booking", title: `${custName(db, b)} cancelled a booking`, body: `${b.title} · ${reason}`, href: "/provider/jobs" });
        });
        return true;
      },
      /** The provider can't do the job after all. A paid booking is refunded in full. */
      cancelJob: async (id: string, reason: string): Promise<boolean> => {
        run((db) => {
          const b = bk(db, id);
          if (!move(b, "cancelled")) return;
          b.cancelReason = reason;
          b.reschedule = undefined;
          b.events.push({ type: "cancelled", at: iso(), note: `By the provider: ${reason}` });
          if (b.quotation?.status === "pending") b.quotation.status = "declined";
          const paid = b.payment?.amount ?? 0;
          settle(db, b, paid);
          notifyCustomer(db, b, { kind: "booking", title: `${first(getProvider(b.providerId).name)} cancelled your booking`, body: `${b.title} · ${reason}${paid ? " · You get all your money back." : ""}`, href: `/bookings/${b.id}` });
        });
        return true;
      },
      /** One side proposes a new time for a booked job; it moves only when the other side accepts. */
      reschedule: async (as: Audience, id: string, date: string, note: string): Promise<boolean> => {
        run((db) => {
          const b = bk(db, id);
          if (b.status !== "scheduled") return;
          b.reschedule = { by: as, date, note, at: iso() };
          b.events.push({ type: "reschedule", at: iso(), note: `New time proposed: ${fmtDayTime(date)}` });
          const n = { kind: "booking" as const, body: `${b.title} · to ${fmtDayTime(date)}${note ? ` · ${note}` : ""}` };
          if (as === "provider") notifyCustomer(db, b, { ...n, title: `${first(getProvider(b.providerId).name)} asks to move your job`, href: `/bookings/${b.id}` });
          else if (b.providerId === PRO) notify(db, "provider", { ...n, title: `${custName(db, b)} asks to move a job`, href: `/provider/requests?id=${b.id}` });
        });
        return true;
      },
      answerReschedule: async (as: Audience, id: string, accept: boolean): Promise<boolean> => {
        run((db) => {
          const b = bk(db, id);
          const r = b.reschedule;
          if (!r || (accept && r.by === as)) return;
          if (accept) b.date = r.date;
          b.reschedule = undefined;
          b.events.push({ type: "reschedule", at: iso(), note: accept ? `Moved to ${fmtDayTime(r.date)}` : r.by === as ? "New time withdrawn" : "Booked time kept" });
          if (r.by === as) return;
          const n = { kind: "booking" as const, title: accept ? "New time accepted" : "The booked time stays", body: `${b.title} · ${fmtDayTime(b.date)}` };
          if (as === "provider") notifyCustomer(db, b, { ...n, href: `/bookings/${b.id}` });
          else if (b.providerId === PRO) notify(db, "provider", { ...n, href: `/provider/requests?id=${b.id}` });
        });
        return true;
      },
      /** With `want`, on a job whose payment is held, the complaint opens a dispute and the money stays held. */
      complain: async ({ want, ...c }: Omit<Complaint, "id" | "status" | "at" | "dispute"> & { want?: DisputeWant }): Promise<string | null> => {
        const id = `CMP-${Math.max(118, ...dbRef.current.complaints.map((x) => Number(x.id.split("-").pop()))) + 1}`;
        run((db) => {
          const b = bk(db, c.bookingId);
          const dispute = want && b.payment?.status === "held" && b.status === "in_progress" && move(b, "disputed") ? { want, respondBy: new Date(Date.now() + 48 * 3_600_000).toISOString(), thread: [] } : undefined;
          db.complaints.unshift({ ...c, id, status: "open", at: iso(), notes: [], dispute });
          log(db, `New ${dispute ? "dispute" : "complaint"} ${id} on ${c.bookingId}`);
          if (dispute) {
            b.events.push({ type: "disputed", at: iso() });
            notify(db, "customer", { kind: "complaint", title: `Dispute ${id} opened`, body: `${naira(b.payment!.amount)} stays with Alihome until we decide. The provider has been asked to respond.`, href: `/bookings/${b.id}` });
            if (b.providerId === PRO) notify(db, "provider", { kind: "complaint", title: `${custName(db, b)} opened a dispute`, body: `${b.title} · ${c.reason}. Payment stays held. Give your side.`, href: `/provider/requests?id=${b.id}` });
          } else notify(db, "customer", { kind: "complaint", title: `Complaint ${id} received`, body: "Our support team replies by email and in-app within 24 hours.", href: "/help" });
        });
        return id;
      },
      /** Provider's side of an open dispute (one response). */
      respondDispute: (id: string, text: string, photos: string[]) =>
        run((db) => {
          const c = db.complaints.find((x) => x.id === id);
          if (!c?.dispute || c.dispute.decision || c.dispute.response) return;
          c.dispute.response = { text, photos, at: iso() };
          c.dispute.respondBy = undefined;
          const b = bk(db, c.bookingId);
          log(db, `${getProvider(b.providerId).name} responded to dispute ${id}`);
          notifyCustomer(db, b, { kind: "complaint", title: "The provider responded", body: `Dispute ${id} is with the Alihome team for a decision.`, href: `/bookings/${b.id}` });
        }),
      /** A message in an open dispute's conversation (the provider's first one is their side). */
      disputeMessage: async (id: string, as: "customer" | "provider", text: string, photos: string[]): Promise<boolean> => {
        let ok = false;
        run((db) => {
          const c = db.complaints.find((x) => x.id === id);
          if (!c?.dispute || c.dispute.decision) return;
          const b = bk(db, c.bookingId);
          const at = iso();
          const name = as === "customer" ? custName(db, b) : getProvider(b.providerId).name;
          c.dispute.thread = [...(c.dispute.thread ?? []), { id: uid(), from: as, name, text, photos, at }];
          if (as === "provider" && !c.dispute.response) {
            c.dispute.response = { text, photos, at };
            c.dispute.respondBy = undefined;
          }
          ok = true;
          log(db, `${name} wrote on dispute ${id}`);
          if (as === "provider") notifyCustomer(db, b, { kind: "complaint", title: `${name} on dispute ${id}`, body: text.slice(0, 90), href: `/bookings/${b.id}` });
          else if (b.providerId === PRO) notify(db, "provider", { kind: "complaint", title: `${name} on dispute ${id}`, body: text.slice(0, 90), href: `/provider/requests?id=${b.id}` });
        });
        return ok;
      },
      /** Admin (demo): a message to both parties in a dispute. */
      adminDisputeMessage: (id: string, text: string) =>
        run((db) => {
          const c = db.complaints.find((x) => x.id === id);
          if (!c?.dispute || c.dispute.decision) return;
          const b = bk(db, c.bookingId);
          c.dispute.thread = [...(c.dispute.thread ?? []), { id: uid(), from: "admin", name: "Ernest · Alihome", text, photos: [], at: iso() }];
          if (c.status === "open") c.status = "investigating";
          notifyCustomer(db, b, { kind: "complaint", title: `Alihome on dispute ${id}`, body: text.slice(0, 90), href: `/bookings/${b.id}` });
          if (b.providerId === PRO) notify(db, "provider", { kind: "complaint", title: `Alihome on dispute ${id}`, body: text.slice(0, 90), href: `/provider/requests?id=${b.id}` });
        }),
      /** Admin decision on an open dispute. `refund` is used for a partial refund only. */
      resolveDispute: (id: string, type: DisputeDecision, partial: number, note: string) =>
        run((db) => {
          const c = db.complaints.find((x) => x.id === id);
          const b = c && bk(db, c.bookingId);
          if (!c?.dispute || c.dispute.decision || !b?.payment || b.status !== "disputed") return;
          const total = b.payment.amount;
          const refund = type === "full" ? total : type === "partial" ? Math.round(partial) : 0;
          if (type === "partial" && !(refund > 0 && refund < total)) return;
          if (!move(b, type === "fix" ? "in_progress" : type === "full" ? "cancelled" : "completed")) return;
          if (type === "fix") {
            b.providerDoneAt = undefined;
            b.payRemindedAt = undefined;
            b.events.push({ type: "fix_agreed", at: iso() });
          } else {
            if (type === "full") b.cancelReason = "Dispute decided: full refund";
            settle(db, b, refund);
          }
          c.dispute.decision = { type, refund, note, at: iso(), by: "admin" };
          c.status = "resolved";
          c.refund = refund || undefined;
          const what = { release: "Payment released to the provider", fix: "The provider will return to fix the work. Payment stays held", partial: `${naira(refund)} refunded, the rest released to the provider`, full: `Full refund of ${naira(total)}` }[type];
          c.notes = [...(c.notes ?? []), { who: "Ernest", at: iso(), text: `Decision: ${what}. ${note}` }];
          log(db, `Dispute ${id} decided: ${what}`);
          notifyCustomer(db, b, { kind: "complaint", title: `Dispute ${id} decided`, body: `${what}. ${note}`, href: `/bookings/${b.id}` });
          if (b.providerId === PRO) notify(db, "provider", { kind: "complaint", title: `Dispute ${id} decided`, body: `${what}. ${note}`, href: `/provider/requests?id=${b.id}` });
        }),
      /** Admin: the provider marked the job done but the customer never confirmed. */
      adminRelease: (id: string) =>
        run((db) => {
          releaseUnconfirmed(db, bk(db, id), "admin");
        }),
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
      /** Offers from chat need the API (they create a real order); the demo explains that. */
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      sendOffer: (tId: string, o: { listingSlug?: string; amount: number; date: string; notes: string; validHours: number }): Promise<unknown> | void =>
        toast("Offers from chat work on the live site."),
      sendQuotation: async (id: string, q: { amount: number; date: string; notes: string; validHours: number }): Promise<boolean> => {
        run((db) => {
          const b = bk(db, id);
          // A quotation the customer hasn't answered can be replaced by a new one.
          if (b.status !== "quoted" && !move(b, "quoted")) return;
          b.quotation = { ref: `AH-QT-${20500 + b.events.length * 100 + db.bookings.length}`, amount: q.amount, scope: b.description.split(".")[0], notes: q.notes, supplies: "Provided by Emeka", date: q.date, validHours: q.validHours, sentAt: iso(), status: "pending" };
          b.events.push({ type: "quoted", at: iso() });
          const t = ensureThread(db, b.customerId, PRO, b.id);
          post(db, t.id, "provider", { kind: "quote", bookingId: b.id });
          notifyCustomer(db, b, { kind: "quote", title: "New quotation from Emeka", body: `${naira(q.amount)} for ${b.title}. Review and accept.`, href: `/bookings/${b.id}/quotation` });
        });
        return true;
      },
      declineRequest: async (id: string): Promise<boolean> => {
        run((db) => {
          const b = bk(db, id);
          if (!move(b, "declined")) return;
          b.events.push({ type: "declined", at: iso(), note: "Provider unavailable" });
          notifyCustomer(db, b, { kind: "booking", title: "Emeka can't take this job", body: `${b.title} · try another verified provider.`, href: "/services" });
        });
        return true;
      },
      startJob: async (id: string): Promise<boolean> => {
        run((db) => {
          const b = bk(db, id);
          if (!move(b, "in_progress")) return;
          b.events.push({ type: "on_the_way", at: iso() }, { type: "started", at: iso() });
          notifyCustomer(db, b, { kind: "booking", title: "Job started", body: `Emeka started your ${b.title}.`, href: `/bookings/${b.id}` });
        });
        return true;
      },
      markDone: async (id: string): Promise<boolean> => {
        run((db) => {
          const b = bk(db, id);
          if (b.status !== "in_progress" || b.providerDoneAt) return;
          b.payRemindedAt = undefined;
          b.providerDoneAt = iso();
          b.events.push({ type: "provider_done", at: iso() });
          notifyCustomer(db, b, { kind: "booking", title: "Emeka marked the job done", body: `Check the work. Confirm to release ${naira(b.quotation!.amount)}, or open a dispute by ${fmtDayTime(autoReleaseAt(b)!)}. After that it is released automatically.`, href: `/bookings/${b.id}` });
        });
        return true;
      },
      /** Provider asks the customer to pay (quote accepted) or to confirm (job marked done). One reminder per booking every 24 hours. */
      remindPayment: async (id: string): Promise<boolean> => {
        run((db) => {
          const b = bk(db, id);
          const due = b.status === "awaiting_payment";
          if (!due && !(b.status === "in_progress" && b.providerDoneAt)) return;
          if (b.payRemindedAt && Date.now() - new Date(b.payRemindedAt).getTime() < REMIND_EVERY_MS) return;
          b.payRemindedAt = iso();
          post(db, ensureThread(db, b.customerId, b.providerId, b.id).id, "provider", { text: due ? ASK_TO_PAY : ASK_TO_CONFIRM });
          notifyCustomer(db, b, { kind: "payment", title: due ? "Payment reminder" : "Confirm your job", body: due ? `Pay ${naira(b.quotation!.amount)} in Alihome to book ${b.title}. Never pay in cash.` : `${b.title} is marked done. Confirm it, or open a dispute if you're not happy.`, href: due ? `/checkout?booking=${b.id}` : `/bookings/${b.id}` });
        });
        return true;
      },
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
          settle(db, b, b.payment?.amount ?? 0);
          if (b.customerId === ME) notify(db, "customer", { kind: "booking", title: `${b.id} was cancelled by Alihome`, body: reason, href: `/bookings/${b.id}` });
          if (b.providerId === PRO) notify(db, "provider", { kind: "booking", title: `${b.id} was cancelled by Alihome`, body: reason, href: "/provider/jobs" });
          log(db, `Booking ${id} cancelled by admin`);
        }),
      setComplaint: (id: string, patch: Partial<Pick<Complaint, "status" | "refund">>, note?: string) =>
        run((db) => {
          const c = db.complaints.find((x) => x.id === id);
          if (!c) return;
          // An open dispute closes only through resolveDispute, because money is held on it.
          if (c.dispute && !c.dispute.decision && (patch.status === "resolved" || patch.status === "refund_recorded")) return;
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
      /** Resolves to the status it was saved with, or null if it failed. */
      saveService: async (s: ProviderService): Promise<ProviderService["status"] | null> => {
        run((db) => {
          const i = db.provider.services.findIndex((x) => x.id === s.id);
          if (i >= 0) db.provider.services[i] = s;
          else db.provider.services.unshift(s);
        });
        return s.status;
      },
      setServiceStatus: async (id: string, status: "live" | "paused" | "deleted"): Promise<boolean> => {
        run((db) => {
          if (status === "deleted") db.provider.services = db.provider.services.filter((x) => x.id !== id);
          else for (const s of db.provider.services) if (s.id === id) s.status = status;
        });
        return true;
      },
      withdraw: async (amount: number, bankId: string): Promise<boolean> => {
        run((db) => {
          const bank = db.provider.bank.find((x) => x.id === bankId)!;
          const id = `WD-0${200 + db.provider.wallet.filter((t) => t.kind === "withdrawal").length}`;
          db.provider.wallet.unshift({ id, kind: "withdrawal", title: `To ${bank.name}`, ref: id, amount: -amount, at: iso(), status: "pending" });
          log(db, `Withdrawal request ${id} from ${db.provider.name}: ${naira(amount)}`);
          notify(db, "provider", { kind: "payout", title: "Withdrawal under review", body: `${naira(amount)} to ${bank.name} is waiting for admin approval.`, href: "/provider/payouts" });
        });
        return true;
      },
    };
    if (!LIVE) return demo;
    // Live mode: these go to the API; everything else (admin desk, profile edits) still runs on demo data.
    const live: Partial<typeof demo> = createLiveActions({ dispatch, toast, db: () => dbRef.current, sync: syncLive });
    return { ...demo, ...live };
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
  const held = db.bookings.filter((b) => b.providerId === PRO && b.payment?.status === "held").reduce((s, b) => s + b.payment!.amount - b.payment!.commission, 0);
  return { available, pending, held, month: db.provider.monthEarned };
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export { ME, PRO };
