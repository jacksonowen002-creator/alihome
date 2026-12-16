"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useIsMobile } from "@/components/device";
import { Ic, type IconName } from "@/components/design/ic";
import { Avatar } from "@/components/mobile/kit";
import { justActed } from "@/lib/api/client";
import { LIVE } from "@/lib/mode";
import { getProvider } from "@/lib/catalog";
import type { Audience, DB, Message, Notification } from "@/lib/data/types";
import { naira } from "@/lib/data/view";
import { keepPush } from "@/lib/push";
import { armSound, chime } from "@/lib/sound";
import { ME, PRO, useActions, useStore } from "@/lib/store";

const SHOW_MS = 8000;
/** Older unread messages (e.g. right after signing in) only show in the inbox count. */
const FRESH_MS = 5 * 60_000;
const TICK_MS = 250;

type Item =
  | { type: "message"; threadId: string; name: string; avatar?: string; text: string; href: string; count: number }
  | { type: "note"; id: string; icon: IconName; name: string; text: string; href: string; count: number };

const ICON: Record<Notification["kind"], IconName> = { quote: "receipt", message: "chat", booking: "check", payment: "card", offer: "sparkles", review: "starO", request: "send", payout: "wallet", complaint: "flag" };

/** Kinds that also confirm what the person did themselves; right after their own click the toast already says it. */
const OWN = new Set<Notification["kind"]>(["booking", "payment", "payout", "complaint"]);

function describe(db: DB, m: Message) {
  if (m.kind === "image") return "Sent a photo";
  if (m.kind !== "quote") return m.text ?? "";
  const amount = db.bookings.find((b) => b.id === m.bookingId)?.quotation?.amount;
  return `Sent an official quotation${amount ? ` · ${naira(amount)}` : ""}`;
}

/**
 * Tells the person about a new chat message or notification while they are elsewhere in the app, with a chime (which
 * can be switched off). It stays away when the message or page is already on screen, waits while it is hovered, focused or the tab is hidden, and the inbox count stays after it goes.
 */
export function MessageBanner() {
  const { state } = useStore();
  const { readNotification } = useActions();
  const pathname = usePathname();
  const mobile = useIsMobile();
  const side: Audience | null = pathname.startsWith("/admin") ? null : pathname.startsWith("/provider") ? "provider" : "customer";
  const signedIn = side === "customer" ? state.signedIn : side === "provider" ? state.providerSignedIn : false;
  // Live: wait for the first load, so messages that were already there don't count as new.
  const ready = state.hydrated && signedIn && (!LIVE || !!state.liveProviders);
  const { db } = state;

  const seen = useRef<Set<string> | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const left = useRef(SHOW_MS);
  const hover = useRef(false);
  const cameFrom = useRef<HTMLElement | null>(null);
  const [item, setItem] = useState<Item | null>(null);
  const banners = state.notify.inApp !== false;

  useEffect(() => armSound(), []);
  useEffect(() => {
    if (LIVE && ready && side) void keepPush(side).catch(() => undefined);
  }, [ready, side]);
  // Another person or the other app: what they already had doesn't count as new.
  useEffect(() => {
    if (!ready) seen.current = null;
  }, [ready, side]);

  useEffect(() => {
    if (!ready || !side) return;
    if (!seen.current) {
      seen.current = new Set([...db.messages, ...db.notifications].map((m) => m.id));
      return;
    }
    const known = seen.current;
    const fresh = db.messages.filter((m) => !known.has(m.id));
    const freshNotes = db.notifications.filter((n) => !known.has(n.id));
    if (!fresh.length && !freshNotes.length) return;
    [...fresh, ...freshNotes].forEach((m) => known.add(m.id));
    const base = side === "provider" ? "/provider/messages" : "/messages";
    const open = new URLSearchParams(window.location.search).get("with");
    const news = fresh.filter((m) => {
      const t = db.threads.find((x) => x.id === m.threadId);
      if (!t || m.from === side || !t.unread[side] || Date.now() - new Date(m.at).getTime() > FRESH_MS) return false;
      if (side === "customer" ? t.customerId !== ME : t.providerId !== PRO) return false;
      const other = side === "customer" ? t.providerId : t.customerId;
      // In the inbox the conversation list already shows it; on a phone only the list or that chat is visible.
      return !(pathname === base && (!mobile || !open || open === other));
    });
    // Newest first in the list. The page it points to may already show it (the notification list itself always does).
    const notes = freshNotes.filter(
      (n) => n.audience === side && !n.read && Date.now() - new Date(n.at).getTime() < FRESH_MS && !(OWN.has(n.kind) && justActed()) && !(n.kind === "message" && /\/messages/.test(n.href)) && !pathname.endsWith("/notifications"),
    );
    const note = notes[0];
    // A quotation arrives as a chat card and a notification: one banner, the notification's.
    if (note) {
      chime(note.id);
      if (!banners) return;
      left.current = SHOW_MS;
      setItem({ type: "note", id: note.id, icon: ICON[note.kind], name: note.title, text: note.body, href: note.href, count: notes.length });
      return;
    }
    const last = news.at(-1);
    if (!last) return;
    chime(last.id);
    if (!banners) return;
    const t = db.threads.find((x) => x.id === last.threadId)!;
    const who = side === "customer" ? getProvider(t.providerId) : db.customers.find((c) => c.id === t.customerId);
    const n = news.filter((m) => m.threadId === last.threadId).length;
    left.current = SHOW_MS;
    setItem((was) => ({
      type: "message",
      threadId: t.id,
      name: who?.name ?? "New message",
      avatar: who?.avatar,
      text: describe(db, last),
      href: `${base}?with=${side === "customer" ? t.providerId : t.customerId}`,
      count: (was?.type === "message" && was.threadId === t.id ? was.count : 0) + n,
    }));
  }, [ready, side, db, pathname, mobile, banners]);

  // Gone once the conversation is read (here or on another device), or the person signs out or changes app.
  const unread = !item || !side ? 0 : item.type === "note" ? db.notifications.filter((n) => n.id === item.id && n.audience === side && !n.read).length : (db.threads.find((t) => t.id === item.threadId)?.unread[side] ?? 0);
  const shown = ready && item && unread > 0 ? item : null;
  useEffect(() => {
    if (item && !shown) setItem(null);
  }, [item, shown]);

  useEffect(() => {
    if (!shown) return;
    const t = setInterval(() => {
      const el = box.current;
      // Never behind a dialog: it appears when the dialog closes.
      const modal = !!document.querySelector('[aria-modal="true"], dialog[open]');
      if (el) el.style.visibility = modal ? "hidden" : "";
      if (modal || hover.current || document.visibilityState !== "visible" || el?.contains(document.activeElement)) return;
      left.current -= TICK_MS;
      if (left.current <= 0) setItem(null);
    }, TICK_MS);
    return () => clearInterval(t);
  }, [shown]);

  // Closing it with the keyboard puts the focus back where it was.
  const dismiss = () => {
    if (box.current?.contains(document.activeElement)) cameFrom.current?.focus();
    setItem(null);
  };

  const visible = !!shown;
  useEffect(() => {
    // The top layer keeps it above sticky bars; browsers without popovers show it as a fixed box.
    if (visible) box.current?.showPopover?.();
    else hover.current = false;
  }, [visible]);

  return (
    <div role="region" aria-label="New messages and notifications">
      <div className="sr-only" aria-live="polite">{shown ? (shown.type === "note" ? `${shown.name}. ${shown.text}` : `New message from ${shown.name}: ${shown.text}`) : ""}</div>
      {shown ? (
        <div
          ref={box}
          popover="manual"
          className="msg-banner"
          onPointerEnter={(e) => { if (e.pointerType === "mouse") hover.current = true; }}
          onPointerLeave={() => { hover.current = false; }}
          onFocus={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) cameFrom.current = e.relatedTarget as HTMLElement | null; }}
          onKeyDown={(e) => e.key === "Escape" && dismiss()}
        >
          <Link href={shown.href} onClick={() => { if (shown.type === "note") readNotification(shown.id); setItem(null); }} className="msg-banner-link" aria-label={shown.type === "note" ? `Open: ${shown.name}` : `Open the chat with ${shown.name}`}>
            {shown.type === "note" ? <span className="ibox" style={{ width: 44, height: 44, borderRadius: 14, flex: "none" }}><Ic n={shown.icon} s={20} c="#00A896" /></span> : <Avatar src={shown.avatar} name={shown.name} size={44} />}
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="msg-banner-name"><b>{shown.name}</b>{shown.count > 1 ? <span className="badge b-teal">{shown.count} new</span> : null}</span>
              <span className="msg-banner-text">{shown.text}</span>
            </span>
            <span className="msg-banner-cta">{shown.type === "note" ? "Open" : "Reply"}</span>
          </Link>
          <button type="button" className="x" aria-label="Dismiss" onClick={dismiss}><Ic n="close" s={16} c="#6B7A90" /></button>
        </div>
      ) : null}
    </div>
  );
}
