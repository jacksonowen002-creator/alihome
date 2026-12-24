"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Ic, type IconName } from "@/components/design/ic";
import { Verified } from "@/components/design/glyphs";
import { Photo } from "@/components/design/photo";
import { initials } from "@/lib/data/view";
import { ME, PRO, useStore } from "@/lib/store";

/* ---------- screen frame ---------- */

type Tabs = "customer" | "provider";

export function MScreen({
  children,
  tabs,
  bottom,
  bottomNote,
  wash = false,
  label,
}: {
  children: React.ReactNode;
  tabs?: Tabs;
  bottom?: React.ReactNode;
  bottomNote?: string;
  wash?: boolean;
  label?: string;
}) {
  const cls = ["m", tabs ? "has-tabs" : "", bottom ? "has-bottom" : "", bottom && bottomNote ? "has-note" : ""].join(" ");
  return (
    <div className={cls}>
      {wash ? <div className="m-wash" aria-hidden="true" /> : null}
      <main id="main" aria-label={label}>{children}</main>
      {bottom ? (
        <div className="m-fixed m-bottom">
          {bottom}
          {bottomNote ? <p className="note-s">{bottomNote}</p> : null}
        </div>
      ) : null}
      {tabs ? <TabBar kind={tabs} /> : null}
    </div>
  );
}

const CUSTOMER_TABS: { href: string; label: string; icon: IconName; match: (p: string) => boolean }[] = [
  { href: "/", label: "Home", icon: "home", match: (p) => p === "/" || p.startsWith("/services") || p === "/notifications" },
  { href: "/bookings", label: "Bookings", icon: "calendar", match: (p) => p.startsWith("/bookings") || p === "/checkout" },
  { href: "/messages", label: "Chat", icon: "chat", match: (p) => p.startsWith("/messages") },
  { href: "/account", label: "Profile", icon: "user", match: (p) => p.startsWith("/account") || p === "/help" || p === "/support" },
];
const PROVIDER_TABS: typeof CUSTOMER_TABS = [
  { href: "/provider", label: "Jobs", icon: "briefcase", match: (p) => p === "/provider" || p.startsWith("/provider/jobs") || p.startsWith("/provider/requests") },
  { href: "/provider/services", label: "Services", icon: "layers", match: (p) => p.startsWith("/provider/services") },
  { href: "/provider/messages", label: "Chat", icon: "chat", match: (p) => p.startsWith("/provider/messages") },
  { href: "/provider/payouts", label: "Wallet", icon: "wallet", match: (p) => p.startsWith("/provider/payouts") },
  { href: "/provider/profile", label: "Profile", icon: "user", match: (p) => p.startsWith("/provider/profile") || p.startsWith("/provider/notifications") || p.startsWith("/provider/support") },
];

export function TabBar({ kind }: { kind: Tabs }) {
  const pathname = usePathname();
  const { state } = useStore();
  const db = state.db;
  const unread =
    kind === "customer"
      ? db.threads.filter((t) => t.customerId === ME).reduce((s, t) => s + t.unread.customer, 0)
      : db.threads.filter((t) => t.providerId === PRO).reduce((s, t) => s + t.unread.provider, 0);
  const items = kind === "customer" ? CUSTOMER_TABS : PROVIDER_TABS;
  return (
    <nav className="m-fixed m-tabbar" aria-label={kind === "customer" ? "Customer app" : "Provider app"}>
      <div className="tabs">
        {items.map((t) => {
          const a = t.match(pathname);
          return (
            <Link key={t.href} href={t.href} className={`tab ${a ? "a" : ""}`} aria-current={a ? "page" : undefined}>
              <span className="pill" style={{ position: "relative" }}>
                <Ic n={t.icon} s={22} c={a ? "#00A896" : "#6B7A90"} />
                {t.label === "Chat" && unread > 0 && state.hydrated ? (
                  <span style={{ position: "absolute", right: 8, top: 2, minWidth: 16, height: 16, borderRadius: 8, background: "#FFB703", color: "#0B1F3A", font: "700 10px/16px Plus Jakarta Sans", padding: "0 4px", textAlign: "center" }}>{unread}</span>
                ) : null}
              </span>
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/* ---------- app bar ---------- */

export function BackButton({ fallback = "/", label = "Back" }: { fallback?: string; label?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="cbtn"
      aria-label={label}
      onClick={() => (window.history.length > 1 && document.referrer.startsWith(window.location.origin) ? router.back() : router.push(fallback))}
    >
      <Ic n="arrowLeft" s={20} c="#0B1F3A" />
    </button>
  );
}

export function AppBar({ title, back, end }: { title?: string; back?: string | false; end?: React.ReactNode }) {
  return (
    <header className="m-abar">
      {back !== false ? <BackButton fallback={back || "/"} /> : <span style={{ width: 40 }} />}
      {title ? <h1>{title}</h1> : null}
      <div className="end">{end}</div>
    </header>
  );
}

export function IconBtn({ icon, label, onClick, href, teal }: { icon: IconName; label: string; onClick?: () => void; href?: string; teal?: boolean }) {
  const inner = <Ic n={icon} s={18} c={teal ? "#FFFFFF" : "#0B1F3A"} />;
  return href ? (
    <Link href={href} className={`cbtn ${teal ? "t" : ""}`} aria-label={label}>{inner}</Link>
  ) : (
    <button type="button" className={`cbtn ${teal ? "t" : ""}`} aria-label={label} onClick={onClick}>{inner}</button>
  );
}

/* ---------- avatar ---------- */

export function Avatar({ src, name, size = 40, verified = false, online = false }: { src?: string; name: string; size?: number; verified?: boolean; online?: boolean }) {
  return (
    <span style={{ position: "relative", flex: "none", display: "inline-flex" }}>
      {src ? (
        <Photo src={src} alt={name} className="avs" style={{ width: size, height: size }} sizes={`${size}px`} />
      ) : (
        <span className="m-avatar-i" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-label={name}>
          {initials(name)}
        </span>
      )}
      {verified ? (
        <span style={{ position: "absolute", right: -3, bottom: -3 }}>
          <Verified s={Math.max(16, Math.round(size * 0.34))} />
        </span>
      ) : null}
      {online ? <i style={{ position: "absolute", right: 0, bottom: 0, width: 12, height: 12, borderRadius: "50%", background: "#22C55E", border: "2px solid #fff" }} /> : null}
    </span>
  );
}

/* ---------- bits ---------- */

export function Badge({ label, cls, dot = true }: { label: string; cls: string; dot?: boolean }) {
  return (
    <span className={`badge ${cls}`}>
      {dot ? <i /> : null}
      {label}
    </span>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    // A confirmation box opened from inside the sheet takes Escape for itself; the sheet stays.
    const k = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("dialog:modal") && onClose();
    document.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", k);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="m-scrim" onClick={onClose} aria-hidden="true" />
      <div className="m-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="grab" />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <h2 className="h2">{title}</h2>
          <button type="button" className="x" aria-label="Close" onClick={onClose}>
            <Ic n="close" s={18} c="#0B1F3A" />
          </button>
        </div>
        {children}
      </div>
    </>
  );
}

/** Placeholder while the store reads localStorage (private screens render client-only data). */
export function MLoading({ tabs }: { tabs?: Tabs }) {
  return (
    <MScreen tabs={tabs}>
      <div className="m-body" style={{ paddingTop: 20 }} aria-busy="true">
        {[64, 160, 120, 120].map((h, i) => (
          <div key={i} className="m-card" style={{ height: h, opacity: 0.6 }} />
        ))}
      </div>
    </MScreen>
  );
}

export function Empty({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="m-empty">
      <div className="ibox" style={{ width: 56, height: 56, borderRadius: 18 }}>
        <Ic n={icon} s={24} c="#00A896" />
      </div>
      <b style={{ font: "700 16px/22px Plus Jakarta Sans" }}>{title}</b>
      <p className="p" style={{ fontSize: 13 }}>{body}</p>
      {action}
    </div>
  );
}

export function Row({ icon, title, sub, href, onClick, danger }: { icon: IconName; title: string; sub?: string; href?: string; onClick?: () => void; danger?: boolean }) {
  const body = (
    <>
      <span className="ibox" style={{ width: 40, height: 40, borderRadius: 12, background: danger ? "#FDECEC" : undefined }}>
        <Ic n={icon} s={18} c={danger ? "#D13438" : "#00A896"} />
      </span>
      <span style={{ flex: 1, textAlign: "left" }}>
        <b style={{ display: "block", font: "600 14px/20px Plus Jakarta Sans", color: danger ? "#D13438" : undefined }}>{title}</b>
        {sub ? <span className="small">{sub}</span> : null}
      </span>
      <Ic n="chevronRight" s={18} c="#98A4B5" />
    </>
  );
  const style = { display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", width: "100%" } as const;
  return href ? <Link href={href} style={style}>{body}</Link> : <button type="button" style={style} onClick={onClick}>{body}</button>;
}
