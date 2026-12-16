"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useIsMobile } from "@/components/device";
import { Ic } from "@/components/design/ic";
import { Avatar } from "@/components/mobile/kit";
import { LIVE } from "@/lib/mode";
import { getProvider } from "@/lib/catalog";
import type { Audience, DB, Message } from "@/lib/data/types";
import { naira } from "@/lib/data/view";
import { ME, PRO, useStore } from "@/lib/store";

const SHOW_MS = 8000;
/** Older unread messages (e.g. right after signing in) only show in the inbox count. */
const FRESH_MS = 5 * 60_000;
const TICK_MS = 250;

type Item = { threadId: string; name: string; avatar?: string; text: string; href: string; count: number };

function describe(db: DB, m: Message) {
  if (m.kind === "image") return "Sent a photo";
  if (m.kind !== "quote") return m.text ?? "";
  const amount = db.bookings.find((b) => b.id === m.bookingId)?.quotation?.amount;
  return `Sent an official quotation${amount ? ` · ${naira(amount)}` : ""}`;
}

/**
 * Tells the person about a new chat message while they are elsewhere in the app. It stays away when the message is
 * already on screen, waits while it is hovered, focused or the tab is hidden, and the inbox count stays after it goes.
 */
export function MessageBanner() {
  const { state } = useStore();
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

  useEffect(() => {
    if (!ready || !side) return;
    if (!seen.current) {
      seen.current = new Set(db.messages.map((m) => m.id));
      return;
    }
    const known = seen.current;
    const fresh = db.messages.filter((m) => !known.has(m.id));
    if (!fresh.length) return;
    fresh.forEach((m) => known.add(m.id));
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
    const last = news.at(-1);
    if (!last) return;
    const t = db.threads.find((x) => x.id === last.threadId)!;
    const who = side === "customer" ? getProvider(t.providerId) : db.customers.find((c) => c.id === t.customerId);
    const n = news.filter((m) => m.threadId === last.threadId).length;
    left.current = SHOW_MS;
    setItem((was) => ({
      threadId: t.id,
      name: who?.name ?? "New message",
      avatar: who?.avatar,
      text: describe(db, last),
      href: `${base}?with=${side === "customer" ? t.providerId : t.customerId}`,
      count: (was?.threadId === t.id ? was.count : 0) + n,
    }));
  }, [ready, side, db, pathname, mobile]);

  // Gone once the conversation is read (here or on another device), or the person signs out or changes app.
  const unread = item && side ? (db.threads.find((t) => t.id === item.threadId)?.unread[side] ?? 0) : 0;
  const shown = ready && item && unread > 0 ? item : null;
  useEffect(() => {
    if (item && !shown) setItem(null);
  }, [item, shown]);

  useEffect(() => {
    if (!shown) return;
    const t = setInterval(() => {
      const el = box.current;
      // Never behind a dialog: it appears when the dialog closes.
      const modal = !!document.querySelector('[aria-modal="true"]');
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
    <div role="region" aria-label="New messages">
      <div className="sr-only" aria-live="polite">{shown ? `New message from ${shown.name}: ${shown.text}` : ""}</div>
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
          <Link href={shown.href} onClick={() => setItem(null)} className="msg-banner-link" aria-label={`Open the chat with ${shown.name}`}>
            <Avatar src={shown.avatar} name={shown.name} size={44} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="msg-banner-name"><b>{shown.name}</b>{shown.count > 1 ? <span className="badge b-teal">{shown.count} new</span> : null}</span>
              <span className="msg-banner-text">{shown.text}</span>
            </span>
            <span className="msg-banner-cta">Reply</span>
          </Link>
          <button type="button" className="x" aria-label="Dismiss" onClick={dismiss}><Ic n="close" s={16} c="#6B7A90" /></button>
        </div>
      ) : null}
    </div>
  );
}
