"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, LIVE, api } from "@/lib/api/client";
import type { Audience, Ticket } from "@/lib/data/types";
import { uid, useStore } from "@/lib/store";

export const SUPPORT_TOPICS = ["Payments and refunds", "My account", "A provider or customer", "Something isn't working", "Other"];

/**
 * Messages to the Alihome team. Signed-in people see theirs with the answers (`as`); a visitor (`as` null) can send
 * one with an email address. Demo mode keeps them in the demo database.
 */
export function useSupport(as: Audience | null) {
  const { state, dispatch, toast } = useStore();
  const [live, setLive] = useState<Ticket[]>([]);
  // A new notification may be the answer.
  const bell = as ? state.db.notifications.filter((n) => n.audience === as).length : 0;

  const load = useCallback(async () => {
    if (!LIVE || !as) return;
    try {
      setLive((await api<{ tickets: Ticket[] }>(as, "GET", "/v1/support")).tickets);
    } catch {
      /* keep what is shown; the next notification tries again */
    }
  }, [as]);
  useEffect(() => void load(), [load, bell]);

  const fail = (e: unknown) => (toast(e instanceof ApiError ? e.message : "Something went wrong. Please try again."), false);
  const name = as === "provider" ? state.db.provider.name : "You";

  return {
    tickets: LIVE ? live : (state.db.tickets ?? []).filter((t) => t.audience === as),
    send: async (m: { topic: string; message: string; name?: string; email?: string }) => {
      if (!LIVE) {
        const at = new Date().toISOString();
        dispatch({ type: "db", fn: (db) => void (db.tickets = [{ id: uid(), ref: `AH-SP-${300 + (db.tickets?.length ?? 0)}`, topic: m.topic, messages: [{ from: "user", name, text: m.message, at }], open: true, at, updatedAt: at, audience: as ?? "customer" }, ...(db.tickets ?? [])]) });
        return true;
      }
      try {
        await api(as, "POST", "/v1/support", m);
        await load();
        return true;
      } catch (e) {
        return fail(e);
      }
    },
    reply: async (id: string, text: string) => {
      if (!LIVE) {
        dispatch({ type: "db", fn: (db) => db.tickets?.forEach((t) => t.id === id && (t.messages.push({ from: "user", name, text, at: new Date().toISOString() }), (t.open = true))) });
        return true;
      }
      try {
        await api(as, "POST", `/v1/support/${id}/messages`, { text });
        await load();
        return true;
      } catch (e) {
        return fail(e);
      }
    },
  };
}
