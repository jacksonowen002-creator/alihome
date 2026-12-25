"use client";

/**
 * Admin screens that load their own data: services to review, support messages, the team, the full activity log,
 * chat monitoring and announcements. Live mode calls /v1/admin/*; demo mode uses the demo database.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { reloadDesk, useAdminDb, useAdminName, useAdminOverview, useAdminReady } from "@/lib/admin-store";
import { ApiError, LIVE, api, sessionUser } from "@/lib/api/client";
import { getProvider } from "@/lib/catalog";
import { scan, SERIOUS } from "@/lib/contact";
import type { Announcement, DB, ProviderService, Ticket, Work } from "@/lib/data/types";
import { uid, useStore } from "@/lib/store";

export type DeskService = { id: string; slug: string; title: string; category: string; about: string; includes: string[]; areas: string[]; photos: string[]; work?: Work[]; status: ProviderService["status"]; reviewNote?: string; updatedAt: string; edited: boolean; provider: { id: string; name: string; avatarUrl: string | null } };
export type DeskTicket = Ticket & { name: string; email: string | null; from: "customer" | "provider" | "visitor" };
export type TeamMember = { id: string; name: string; email: string; since: string; lastSeen: string | null };
export type ChatPerson = { id: string; name: string; avatarUrl: string | null; status: "active" | "blocked" | "suspended"; /** Flagged messages in all their chats. */ flags: number; /** Times an admin warned them about a chat. */ warnings: number };
/** Someone who was warned: how often, the last time, and how many of their messages were flagged since then. */
export type WarnedPerson = { id: string; name: string; role: "customer" | "provider"; status: ChatPerson["status"]; avatarUrl: string | null; warnings: number; lastAt: string; lastNote: string | null; threadId: string | null; flags: number; open: number; since: number };
export type Warning = { id: string; at: string; by: string; reasons: string[]; note: string | null; threadId: string | null };
export type DeskChat = { id: string; customer: ChatPerson; provider: ChatPerson; lastAt: string | null; last: string; total: number; open: number; flagged: number; reasons: string[]; serious: boolean; bookings: number };
export type DeskChatMessage = { id: string; from: "customer" | "provider"; kind: "text" | "image" | "quote" | "system"; text?: string; src?: string; at: string; flag?: { reasons: string[]; outcome: "ok" | "warned" | null; reviewedAt: string | null } };
export type LogLine = { at: string; text: string; by?: string };

/** Loads one admin list once the desk is signed in, and again after a change. */
function useList<T>(path: string, key: string) {
  const ready = useAdminReady();
  const ov = useAdminOverview();
  const { toast } = useStore();
  const [list, setList] = useState<T[] | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(path);
  latest.current = path;
  const load = useCallback(async () => {
    if (!LIVE) return;
    try {
      const got = (await api<Record<string, T[]>>("admin", "GET", path))[key] ?? [];
      // A slower answer to an earlier search must not replace the current one.
      if (latest.current === path) {
        setList(got);
        setFailed(false);
      }
    } catch (e) {
      setList((l) => l ?? []);
      setFailed(true);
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
  return { list, setList, run, failed };
}

export function useDeskServices() {
  const { state, dispatch } = useStore();
  const { list, run } = useList<DeskService>("/v1/admin/listings", "listings");
  const p = state.db.provider;
  const demo: DeskService[] = p.services.filter((s) => s.status !== "draft").map((s) => ({ id: s.id, slug: s.id, title: s.title, category: s.category, about: s.description, includes: s.includes ?? [], areas: s.areas, photos: s.photos, work: s.work ?? [], status: s.status, reviewNote: s.reviewNote, updatedAt: s.updatedAt, edited: false, provider: { id: p.id, name: p.name, avatarUrl: p.avatar ?? null } }));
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

/** Demo mode: the sample conversations, marked by the same rules as the server. */
function demoChats(db: DB): (DeskChat & { messages: DeskChatMessage[] })[] {
  return db.threads.map((t) => {
    const c = db.customers.find((x) => x.id === t.customerId);
    const messages: DeskChatMessage[] = db.messages
      .filter((m) => m.threadId === t.id)
      .map((m) => {
        const reasons: string[] = m.kind === "text" ? scan(m.text ?? "").reasons : [];
        return { id: m.id, from: m.from, kind: m.kind, text: m.text, src: m.src, at: m.at, ...(reasons.length ? { flag: { reasons, outcome: null, reviewedAt: null } } : {}) };
      });
    const flags = (from: string) => messages.filter((m) => m.from === from && m.flag).length;
    const last = messages.at(-1);
    const reasons = [...new Set(messages.flatMap((m) => m.flag?.reasons ?? []))];
    const n = flags("customer") + flags("provider");
    const p = getProvider(t.providerId);
    return {
      id: t.id,
      customer: { id: t.customerId, name: c?.name ?? "Customer", avatarUrl: c?.avatar ?? null, status: "active", flags: flags("customer"), warnings: 0 },
      provider: { id: t.providerId, name: p.name, avatarUrl: p.avatar ?? null, status: "active", flags: flags("provider"), warnings: 0 },
      lastAt: last?.at ?? null,
      last: last?.kind === "image" ? "Photo" : last?.kind === "quote" ? "Official quotation" : (last?.text ?? ""),
      total: messages.length, open: n, flagged: n, reasons, serious: reasons.some((r) => (SERIOUS as readonly string[]).includes(r)),
      bookings: db.bookings.filter((b) => b.customerId === t.customerId && b.providerId === t.providerId).length,
      messages,
    };
  });
}

/** Chat monitoring: conversations with unchecked flags, or every conversation, searched by name. */
export function useDeskChats(view: "open" | "all", q: string) {
  const { state, toast } = useStore();
  const { list, run, failed } = useList<DeskChat>(`/v1/admin/chats?view=${view}${q ? `&q=${encodeURIComponent(q)}` : ""}`, "chats");
  const demo = demoChats(state.db).filter((c) => c.total && (view === "all" || c.open)).filter((c) => !q || `${c.customer.name} ${c.provider.name}`.toLowerCase().includes(q.toLowerCase()));
  return {
    chats: LIVE ? list : demo,
    failed,
    review: (id: string, input: { outcome: "ok" | "warned"; who?: "customer" | "provider"; note?: string }) =>
      LIVE ? run(() => api("admin", "POST", `/v1/admin/chats/${id}/review`, input)) : (toast("Checking chats works on the live system"), Promise.resolve(false)),
    setStatus: (userId: string, status: "active" | "blocked" | "suspended", note?: string) =>
      LIVE ? run(() => api("admin", "POST", `/v1/admin/users/${userId}/status`, { status, ...(note ? { note } : {}) })) : (toast("This works on the live system"), Promise.resolve(false)),
  };
}

/** Everyone who was warned about a chat, most warnings first. */
export function useDeskWarned(q: string) {
  const { list, failed } = useList<WarnedPerson>(`/v1/admin/chat-warnings${q ? `?q=${encodeURIComponent(q)}` : ""}`, "people");
  return { people: LIVE ? list : [], failed };
}

/** One person's warnings, newest first. `failed` is said on the screen itself: it can be inside a dialog. */
export function useDeskWarnings(userId: string | null, version: unknown) {
  const ready = useAdminReady();
  const [got, setGot] = useState<{ id: string; warnings: Warning[] | null; failed: string } | null>(null);
  useEffect(() => {
    if (!LIVE || !ready || !userId) return;
    let alive = true;
    api<{ warnings: Warning[] }>("admin", "GET", `/v1/admin/chat-warnings/${userId}`).then(
      (r) => alive && setGot({ id: userId, warnings: r.warnings, failed: "" }),
      (e) => alive && setGot({ id: userId, warnings: null, failed: e instanceof ApiError ? e.message : "Couldn't load the warnings. Try again." }),
    );
    return () => void (alive = false);
  }, [userId, ready, version]);
  const mine = userId && got?.id === userId ? got : null;
  return { list: mine?.warnings ?? null, failed: mine?.failed ?? "" };
}

/**
 * The admin's own watch words, and reading old messages again after the list changes.
 * What went wrong comes back as `error`: the screen is a dialog, and a toast would sit behind it.
 */
export function useChatRules(opened: number) {
  const ready = useAdminReady();
  const [words, setWords] = useState<string[] | null>(LIVE ? null : []);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!LIVE || !ready || !opened) return;
    let alive = true;
    setError("");
    api<{ words: string[] }>("admin", "GET", "/v1/admin/chat-rules").then(
      (r) => alive && setWords(r.words),
      (e) => alive && setError(e instanceof ApiError ? e.message : "Couldn't load the watch words. Close this and try again."),
    );
    return () => void (alive = false);
  }, [ready, opened]);
  const call = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    setError("");
    if (!LIVE) return (setError("Watch words work on the live system."), null);
    try {
      return await fn();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work. Try again.");
      return null;
    }
  };
  return {
    words,
    error,
    save: async (next: string[]) => {
      const r = await call(() => api<{ words: string[] }>("admin", "PUT", "/v1/admin/chat-rules", { words: next }));
      if (r) setWords(r.words);
      return r?.words ?? null;
    },
    recheck: async (days: number) => {
      const r = await call(() => api<{ checked: number; flagged: number }>("admin", "POST", "/v1/admin/chat-rules/recheck", { days }));
      if (r) await reloadDesk();
      return r;
    },
  };
}

export type OpenChat = { id: string; customer: { id: string; name: string }; provider: { id: string; name: string }; messages: DeskChatMessage[] };
/** One conversation. Opening it is written to the activity log. */
export function useDeskChat(id: string | null, version: unknown) {
  const ready = useAdminReady();
  const { state, toast } = useStore();
  const [chat, setChat] = useState<OpenChat | null>(null);
  useEffect(() => {
    if (!LIVE || !ready || !id) return;
    let alive = true;
    api<{ chat: OpenChat }>("admin", "GET", `/v1/admin/chats/${id}`).then(
      (r) => alive && setChat(r.chat),
      (e) => alive && toast(e instanceof ApiError ? e.message : "Couldn't open this chat. Try again."),
    );
    return () => void (alive = false);
  }, [id, ready, version, toast]);
  if (!id) return null;
  if (!LIVE) return demoChats(state.db).find((c) => c.id === id) ?? null;
  return chat?.id === id ? chat : null;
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
