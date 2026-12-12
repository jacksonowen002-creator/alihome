"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { apiThreadId } from "@/lib/api/sync";

/**
 * "Typing…" indicator over the realtime connection. Nothing is stored: the server relays
 * `typing` to the other side of the thread, and the indicator fades after a few seconds.
 */
type Side = "customer" | "provider";
type Emitter = { connected?: boolean; emit(ev: string, data: unknown): void };

const SHOW_MS = 4000;
const SEND_EVERY_MS = 2000;
const sockets: Partial<Record<Side, Emitter>> = {};
const until = new Map<string, number>(); // `${localThreadId}|${side}` → time the indicator hides
const lastSent = new Map<string, number>();
const subs = new Set<() => void>();
let version = 0;
const bump = () => {
  version++;
  subs.forEach((f) => f());
};

const localId = (apiId: string) => {
  for (const [local, api] of apiThreadId) if (api === apiId) return local;
};

/** Called by the store when a role's socket connects (or drops, with null). */
export function setTypingSocket(role: Side, s: Emitter | null) {
  if (s) sockets[role] = s;
  else delete sockets[role];
}

/** Incoming `typing` event from the server. */
export function onTypingEvent(p: { threadId?: string; from?: Side }) {
  const id = p?.threadId && localId(p.threadId);
  if (!id || (p.from !== "customer" && p.from !== "provider")) return;
  until.set(`${id}|${p.from}`, Date.now() + SHOW_MS);
  bump();
  setTimeout(bump, SHOW_MS + 50);
}

/** A new message in a thread ends its typing indicator. */
export function onMessageEvent(p: { threadId?: string }) {
  const id = p?.threadId && localId(p.threadId);
  if (!id) return;
  const a = until.delete(`${id}|customer`);
  const b = until.delete(`${id}|provider`);
  if (a || b) bump();
}

/** Tell the other side we are typing (throttled; the server also limits it). */
export function sendTyping(tId: string, me: Side) {
  const api = apiThreadId.get(tId);
  const s = sockets[me];
  if (!api || !s?.connected) return;
  const now = Date.now();
  if (now - (lastSent.get(tId) ?? 0) < SEND_EVERY_MS) return;
  lastSent.set(tId, now);
  s.emit("typing", { threadId: api });
}

/** True while `side` is typing in thread `tId`. */
export function useTyping(tId: string | undefined, side: Side) {
  const v = useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => version,
    () => 0,
  );
  const [now, setNow] = useState(0);
  useEffect(() => setNow(Date.now()), [v]);
  return !!tId && (until.get(`${tId}|${side}`) ?? 0) > now;
}
