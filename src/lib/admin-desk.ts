"use client";

/**
 * Admin screens that load their own data: services to review, support messages, the team, the full activity log,
 * flagged chat messages and announcements. Live mode calls /v1/admin/*; demo mode uses the demo database.
 */
import { useCallback, useEffect, useState } from "react";
import { reloadDesk, useAdminDb, useAdminName, useAdminOverview, useAdminReady } from "@/lib/admin-store";
import { ApiError, LIVE, api, sessionUser } from "@/lib/api/client";
import type { Announcement, ProviderService, Ticket } from "@/lib/data/types";
import { uid, useStore } from "@/lib/store";

export type DeskService = { id: string; slug: string; title: string; category: string; about: string; includes: string[]; areas: string[]; photos: string[]; status: ProviderService["status"]; reviewNote?: string; updatedAt: string; edited: boolean; provider: { id: string; name: string; avatarUrl: string | null } };
export type DeskTicket = Ticket & { name: string; email: string | null; from: "customer" | "provider" | "visitor" };
export type TeamMember = { id: string; name: string; email: string; since: string; lastSeen: string | null };
export type Flagged = { id: string; text?: string; at: string; from: string; senderName: string; customerId: string; /** As the desk's bookings have it. */ providerId: string };
export type LogLine = { at: string; text: string; by?: string };

/** Loads one admin list once the desk is signed in, and again after a change. */
function useList<T>(path: string, key: string) {
  const ready = useAdminReady();
  const ov = useAdminOverview();
  const { toast } = useStore();
  const [list, setList] = useState<T[] | null>(null);
  const load = useCallback(async () => {
    if (!LIVE) return;
    try {
      setList((await api<Record<string, T[]>>("admin", "GET", path))[key] ?? []);
    } catch (e) {
      setList((l) => l ?? []);
      toast(e instanceof ApiError ? e.message : "Couldn't load this page. Try again.");
    }
  }, [path, key, toast]);
  // The desk reloads every 30 seconds; this list follows it.
  useEffect(() => {
    if (LIVE && ready) void load();
  }, [ready, ov, load]);
  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      return true;
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "That didn't work. Try again.");
      return false;
    } finally {
      await Promise.all([load(), reloadDesk()]);
    }
  };
  return { list, setList, run };
}

export function useDeskServices() {
  const { state, dispatch } = useStore();
  const { list, run } = useList<DeskService>("/v1/admin/listings", "listings");
  const p = state.db.provider;
  const demo: DeskService[] = p.services.filter((s) => s.status !== "draft").map((s) => ({ id: s.id, slug: s.id, title: s.title, category: s.category, about: s.description, includes: s.includes ?? [], areas: s.areas, photos: s.photos, status: s.status, reviewNote: s.reviewNote, updatedAt: s.updatedAt, edited: false, provider: { id: p.id, name: p.name, avatarUrl: p.avatar ?? null } }));
  return {
    services: LIVE ? list : demo,
    decide: (id: string, approve: boolean, note?: string) =>
      LIVE
        ? run(() => api("admin", "POST", `/v1/admin/listings/${id}/decision`, { approve, ...(note ? { note } : {}) }))
        : (dispatch({ type: "db", fn: (db) => db.provider.services.forEach((s) => s.id === id && Object.assign(s, { status: approve ? "live" : "rejected", reviewNote: approve ? undefined : note })) }), Promise.resolve(true)),
  };
}

export function useDeskTickets() {
  const { state, dispatch } = useStore();
  const { list, run } = useList<DeskTicket>("/v1/admin/tickets", "tickets");
  const demo: DeskTicket[] = (state.db.tickets ?? []).map((t) => ({ ...t, name: t.audience === "provider" ? state.db.provider.name : (state.db.customers[0]?.name ?? "Customer"), email: null, from: t.audience }));
  return {
    tickets: LIVE ? list : demo,
    update: (id: string, input: { text?: string; open?: boolean }) =>
      LIVE
        ? run(() => api("admin", "POST", `/v1/admin/tickets/${id}`, input))
        : (dispatch({
            type: "db",
            fn: (db) =>
              db.tickets?.forEach((t) => {
                if (t.id !== id) return;
                const at = new Date().toISOString();
                if (input.text) {
                  t.messages.push({ from: "admin", name: "Ernest · Alihome", text: input.text, at });
                  db.notifications.unshift({ id: uid(), audience: t.audience, kind: "message", title: `Alihome replied to ${t.ref}`, body: input.text, at, read: false, href: t.audience === "provider" ? "/provider/support" : "/support" });
                }
                if (input.open !== undefined) t.open = input.open;
                t.updatedAt = at;
              }),
          }),
          Promise.resolve(true)),
  };
}

export function useDeskTeam() {
  const name = useAdminName();
  const { toast } = useStore();
  const { list, run } = useList<TeamMember>("/v1/admin/team", "team");
  const me = LIVE ? sessionUser("admin")?.id : "demo";
  const demoOnly = () => (toast("Adding and removing admins works on the live system"), Promise.resolve(false));
  return {
    me,
    team: LIVE ? list : [{ id: "demo", name, email: "ernest@alihome.ng", since: "2026-01-05T09:00:00.000Z", lastSeen: null }],
    add: (input: { name: string; email: string }) => (LIVE ? run(() => api("admin", "POST", "/v1/admin/team", input)) : demoOnly()),
    remove: (id: string) => (LIVE ? run(() => api("admin", "DELETE", `/v1/admin/team/${id}`)) : demoOnly()),
  };
}

export function useDeskLog(): LogLine[] | null {
  const db = useAdminDb();
  const { list } = useList<LogLine>("/v1/admin/log", "log");
  return LIVE ? list : db.admin.log;
}

export function useFlagged(): Flagged[] | null {
  const { list } = useList<Flagged>("/v1/admin/flagged-messages", "messages");
  const ids = useAdminOverview()?.providerIds;
  return LIVE ? (list?.map((m) => ({ ...m, providerId: ids?.[m.providerId] ?? m.providerId })) ?? null) : [];
}

export function useAnnounce() {
  const { dispatch, toast } = useStore();
  return async (a: Announcement): Promise<number | null> => {
    if (!LIVE) {
      const audience = a.to === "providers" ? ("provider" as const) : ("customer" as const);
      dispatch({ type: "db", fn: (db) => void db.notifications.unshift({ id: uid(), audience, kind: "offer", title: a.title, body: a.body, href: a.href, at: new Date().toISOString(), read: false }) });
      return 1;
    }
    try {
      const r = await api<{ sent: number }>("admin", "POST", "/v1/admin/announcements", a);
      await reloadDesk();
      return r.sent;
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "That didn't work. Try again.");
      return null;
    }
  };
}
