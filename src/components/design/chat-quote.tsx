"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { Sheet } from "@/components/mobile/kit";
import { getListing, listings, type Listing } from "@/lib/catalog";
import type { Booking } from "@/lib/data/types";
import { useUnavailableProviders } from "@/lib/live";

/** The services this provider takes requests for now. Empty when they are paused. */
export function useProviderServices(providerId: string): Listing[] {
  const off = useUnavailableProviders();
  return off.has(providerId) ? [] : listings.filter((l) => l.providerId === providerId && !l.hidden);
}

/** A request already on its way: asking for another quote would only confuse both sides. */
const pending = (b?: Booking) => !!b && ["requested", "quoted", "awaiting_payment"].includes(b.status);

export function ServiceLinks({ services, onPick }: { services: Listing[]; onPick?: () => void }) {
  return (
    <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 4 }}>
      {services.map((l) => (
        <li key={l.slug}>
          <Link href={`/quote?service=${l.slug}`} onClick={onPick} className="pnav" style={{ height: "auto", minHeight: 56, padding: "8px 10px", gap: 12 }}>
            <Photo src={l.image} alt="" className="ph" style={{ width: 44, height: 44, borderRadius: 12, flex: "none" }} sizes="44px" />
            <span style={{ flex: 1, minWidth: 0, textAlign: "left", font: "600 14px/20px Plus Jakarta Sans", color: "#0B1F3A" }}>{l.title}</span>
            <Ic n="chevronRight" s={16} c="#98A4B5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Request a quote" inside a chat: goes straight to the form for this provider. With several services it asks which one,
 * unless the chat was opened from a service page (`from`). Hidden while a request is open.
 */
export function ChatQuote({ providerId, from, booking, mobile = false }: { providerId: string; from?: string | null; booking?: Booking; mobile?: boolean }) {
  const services = useProviderServices(providerId);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || mobile) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open, mobile]);

  if (!services.length || pending(booking)) return null;
  const one = services.length === 1 ? services[0] : services.find((l) => l.slug === from && getListing(l.slug));
  const label = mobile ? "Get quote" : "Request a quote";
  const style = { height: mobile ? 36 : 42, padding: mobile ? "0 14px" : "0 18px", flex: "none" } as const;
  if (one) return <Link href={`/quote?service=${one.slug}`} className="btn p" style={style}>{mobile ? null : <Ic n="send" s={16} c="#FFFFFF" />}{label}</Link>;
  return (
    <div ref={ref} style={{ position: "relative", flex: "none" }}>
      <button type="button" className="btn p" style={style} aria-haspopup={mobile ? "dialog" : "true"} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {mobile ? null : <Ic n="send" s={16} c="#FFFFFF" />}
        {label}
        {mobile ? null : <Ic n="chevronDown" s={14} c="#FFFFFF" />}
      </button>
      {mobile ? (
        // Outside the sticky chat header, or the message box would cover the sheet.
        open ? createPortal(<Sheet open onClose={() => setOpen(false)} title="Which service?"><ServiceLinks services={services} onPick={() => setOpen(false)} /></Sheet>, document.body) : null
      ) : open ? (
        <div className="wcard fade-in" style={{ position: "absolute", right: 0, top: 50, width: 320, maxHeight: 360, overflowY: "auto", padding: 10, zIndex: 20, boxShadow: "0 16px 40px rgba(11,31,58,.14)" }}>
          <div className="small" style={{ padding: "4px 10px 8px", fontWeight: 600 }}>Which service?</div>
          <ServiceLinks services={services} onPick={() => setOpen(false)} />
        </div>
      ) : null}
    </div>
  );
}
