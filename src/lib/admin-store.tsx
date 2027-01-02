"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { adminApi, loadAdmin, type AdminOverview } from "@/lib/api/admin";
import { ApiError, LIVE, refresh, sessionUser, signOut } from "@/lib/api/client";
import { createSeed } from "@/lib/data/seed";
import type { Banner, Complaint, DB, DisputeDecision, ProviderStatus } from "@/lib/data/types";
import { useActions, useStore } from "@/lib/store";

/**
 * The admin desk's data and actions. Demo mode: the shared demo database and its actions, as before.
 * Live mode: data from /v1/admin (loaded by useAdminSync) and actions that call the API, then reload.
 */

let reload: () => Promise<void> = async () => undefined;
/** Reloads the desk's shared data (counts, lists) after a change made outside useAdminActions. */
export const reloadDesk = () => reload();

/** Locations, categories and banners as last changed here, until the server has them: a reload must not bring back the older copy. */
let unsaved: DB["settings"] | null = null;
/** Settings are saved whole, so saves go one after the other: the last change always arrives last. */
let saving: Promise<unknown> = Promise.resolve();

/** Loads the desk in live mode: restores the admin session, then reloads every 30 seconds while visible. */
export function useAdminSync() {
  const { state, dispatch } = useStore();
  const signedIn = state.hydrated && state.adminSignedIn;
  const busy = useRef<Promise<void> | null>(null);

  const load = useCallback(() => {
    busy.current ??= (async () => {
      try {
        if (!sessionUser("admin") && !(await refresh("admin"))) return;
        const live = await loadAdmin();
        dispatch({ type: "admin", live: unsaved ? { ...live, db: { ...live.db, settings: unsaved } } : live });
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) dispatch({ type: "set", patch: { adminSignedIn: false } });
      } finally {
        busy.current = null;
      }
    })();
    return busy.current;
  }, [dispatch]);

  useEffect(() => {
    if (!LIVE || !signedIn) return;
    // A load that is already under way may have read the data before the change: wait for it, then load again.
    reload = async () => {
      await busy.current;
      await load();
    };
    void load();
    const tick = () => document.visibilityState === "visible" && void load();
    const t = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [signedIn, load]);
}

let empty: DB | null = null;
/** Live mode before the first load: the demo's settings with no people or bookings. */
function emptyDb() {
  if (empty) return empty;
  const seed = createSeed();
  empty = { ...seed, customers: [], bookings: [], threads: [], messages: [], notifications: [], complaints: [], application: null, provider: { ...seed.provider, wallet: [] }, admin: { providers: [], withdrawals: [], blocked: [], history: [], log: [] } };
  return empty;
}

/** The database the admin screens read. */
export function useAdminDb(): DB {
  const { state } = useStore();
  return LIVE ? (state.adminLive?.db ?? emptyDb()) : state.db;
}

/** Live mode: the dashboard figures from the server (null in demo mode or before the first load). */
export function useAdminOverview(): AdminOverview | null {
  return useStore().state.adminLive?.overview ?? null;
}

/** True once the desk has data to show. */
export function useAdminReady() {
  const { state } = useStore();
  return state.hydrated && (!LIVE || !!state.adminLive);
}

/** The signed-in admin's name ("Ernest" in the demo). */
export function useAdminName() {
  useStore();
  return (LIVE ? sessionUser("admin")?.name : null) ?? "Ernest";
}

export function useAdminActions() {
  const demo = useActions();
  const { state, dispatch } = useStore();
  const settingsRef = useRef(state.adminLive?.db.settings);
  settingsRef.current = state.adminLive?.db.settings;

  return useMemo(() => {
    const { toast } = demo;
    /** Runs an API change, reports a refusal, and reloads the desk. Resolves true when it was saved. */
    const call = async (fn: () => Promise<unknown>) => {
      try {
        await fn();
        return true;
      } catch (e) {
        toast(e instanceof ApiError ? e.message : "That didn't work. Try again.");
        return false;
      } finally {
        await reload();
      }
    };
    /** Settings: change a copy, show it right away, and save it. */
    const settings = (fn: (s: DB["settings"]) => void) => {
      const cur = unsaved ?? settingsRef.current;
      if (!cur) return;
      const next = structuredClone(cur);
      fn(next);
      const live = state.adminLive;
      if (live) dispatch({ type: "admin", live: { ...live, db: { ...live.db, settings: next } } });
      unsaved = next;
      const settled = () => void (unsaved === next && (unsaved = null));
      saving = saving.then(async () => {
        await call(() =>
          adminApi.saveSettings(next).catch((e) => {
            settled(); // refused: the reload shows what is really saved
            throw e;
          }),
        );
        settled();
      });
    };

    if (!LIVE) {
      return {
        toast,
        signOut: async () => demo.adminSignOut(),
        setProviderStatus: async (id: string, status: ProviderStatus, note?: string) => (demo.setProviderStatus(id, status, note), true),
        decideApplication: async (_id: string, approve: boolean, note?: string) => (demo.reviewApplication(approve, note), true),
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        settleWithdrawal: async (id: string, status: "approved" | "paid" | "rejected", note?: string) => (demo.settleWithdrawalById(id, status), true),
        setCustomerBlocked: async (id: string, blocked: boolean) => (demo.setCustomerBlocked(id, blocked), true),
        cancelBooking: async (id: string, reason: string) => (demo.adminCancelBooking(id, reason), true),
        release: async (id: string) => (demo.adminRelease(id), true),
        setComplaint: async (id: string, patch: Partial<Pick<Complaint, "status" | "refund">>, note?: string) => (demo.setComplaint(id, patch, note), true),
        setReviewHidden: async (bookingId: string, hidden: boolean) => (demo.setReviewHidden(bookingId, hidden), true),
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        resolveDispute: async (id: string, type: DisputeDecision, partial: number, note: string, override = false) => (demo.resolveDispute(id, type, partial, note), true),
        disputeMessage: async (id: string, text: string) => (demo.adminDisputeMessage(id, text), true),
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        refund: async (paymentId: string, action: "retry" | "done_by_hand") => true,
        setStateLive: demo.setStateLive,
        addState: demo.addState,
        setAreas: demo.setAreas,
        setCategoryLive: demo.setCategoryLive,
        addCategory: demo.addCategory,
        saveBanner: demo.saveBanner,
        removeBanner: demo.removeBanner,
      };
    }

    return {
      toast,
      signOut: async () => {
        await signOut("admin").catch(() => undefined);
        demo.adminSignOut();
        dispatch({ type: "admin", live: null });
      },
      /** verified = active, suspended = suspended (hidden from search, signed out). */
      setProviderStatus: (id: string, status: ProviderStatus, note?: string) => call(() => adminApi.setUserStatus(id, status === "suspended" ? "suspended" : "active", note)),
      decideApplication: (id: string, approve: boolean, note?: string) => call(() => adminApi.decideApplication(id, approve, note)),
      /** Live payouts go straight from pending to paid (after the bank transfer) or rejected. */
      settleWithdrawal: (id: string, status: "approved" | "paid" | "rejected", note?: string) => call(() => adminApi.decideWithdrawal(id, status === "rejected" ? "rejected" : "paid", note)),
      setCustomerBlocked: (id: string, blocked: boolean) => call(() => adminApi.setUserStatus(id, blocked ? "blocked" : "active")),
      cancelBooking: (id: string, reason: string) => call(() => adminApi.cancelBooking(id, reason)),
      release: (id: string) => call(() => adminApi.release(id)),
      setComplaint: (id: string, patch: Partial<Pick<Complaint, "status" | "refund">>, note?: string) =>
        call(() => adminApi.updateComplaint(id, { ...(patch.status ? { status: patch.status } : {}), ...(patch.refund ? { refund: patch.refund } : {}), ...(note ? { note } : {}) })),
      setReviewHidden: (bookingId: string, hidden: boolean) => call(() => adminApi.hideReview(bookingId, hidden)),
      /** override: decide before the provider's deadline (both parties agree). */
      resolveDispute: (id: string, type: DisputeDecision, partial: number, note: string, override = false) => call(() => adminApi.decideDispute(id, type, Math.round(partial), note, override)),
      disputeMessage: (id: string, text: string) => call(() => adminApi.disputeMessage(id, text)),
      refund: (paymentId: string, action: "retry" | "done_by_hand") => call(() => adminApi.refund(paymentId, action)),
      setStateLive: (name: string, live: boolean) => settings((s) => s.states.forEach((x) => x.name === name && (x.live = live))),
      addState: (name: string) => settings((s) => void s.states.push({ name, live: false, areas: [] })),
      setAreas: (st: string, areas: string[]) => settings((s) => s.states.forEach((x) => x.name === st && (x.areas = areas))),
      setCategoryLive: (name: string, live: boolean) => settings((s) => s.categories.forEach((x) => x.name === name && (x.live = live))),
      addCategory: (name: string) => settings((s) => void s.categories.push({ name, icon: "grid", live: false })),
      saveBanner: (b: Banner) =>
        settings((s) => {
          const i = s.banners.findIndex((x) => x.id === b.id);
          if (i >= 0) s.banners[i] = b;
          else s.banners.push(b);
        }),
      removeBanner: (id: string) => settings((s) => void (s.banners = s.banners.filter((x) => x.id !== id))),
    };
  }, [demo, state.adminLive, dispatch]);
}
