"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Ic, type IconName } from "@/components/design/ic";
import { InboxLink } from "@/components/design/inbox-link";
import { Photo } from "@/components/design/photo";
import { useIsMobile } from "@/components/device";
import { WebPage } from "@/components/site/web-page";
import { PRO, useActions, useRequireProvider, useStore, useSwitchToCustomer } from "@/lib/store";
import { LIVE } from "@/lib/mode";

const NAV: { href: string; label: string; icon: IconName; count?: "requests" | "messages" | "notes" }[] = [
  { href: "/provider", label: "Dashboard", icon: "chart" },
  { href: "/provider/requests", label: "Job requests", icon: "briefcase", count: "requests" },
  { href: "/provider/jobs", label: "My jobs", icon: "calendar" },
  { href: "/provider/services", label: "My services", icon: "layers" },
  { href: "/provider/messages", label: "Messages", icon: "chat", count: "messages" },
  { href: "/provider/payouts", label: "Earnings & wallet", icon: "wallet" },
  { href: "/provider/notifications", label: "Notifications", icon: "bell", count: "notes" },
  { href: "/provider/profile", label: "Profile & areas", icon: "user" },
  { href: "/provider/support", label: "Support", icon: "flag" },
];

/** The account links under the provider's name. A provider's own: nothing here leads to a customer page. */
const ACCOUNT: { href: string; label: string; icon: IconName }[] = [
  { href: "/provider/profile", label: "Profile & areas", icon: "user" },
  { href: "/provider/services", label: "My services", icon: "layers" },
  { href: "/provider/payouts", label: "Earnings & wallet", icon: "wallet" },
  { href: "/provider/support", label: "Support", icon: "flag" },
];

const PUBLIC = ["/provider/join", "/provider/verification", "/provider/login"];

/**
 * Provider area entry point. Applying, verification status and login are public (shown in the
 * customer site frame on desktop); everything else requires the provider to be signed in.
 */
export function ProviderGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const mobile = useIsMobile();
  if (PUBLIC.some((p) => pathname.startsWith(p))) {
    return mobile ? <>{children}</> : <WebPage>{children}</WebPage>;
  }
  return <Private>{children}</Private>;
}

function Private({ children }: { children: React.ReactNode }) {
  const ok = useRequireProvider();
  if (!ok) return <div className="web" aria-busy="true" />;
  return <ProviderShell>{children}</ProviderShell>;
}

/** Desktop provider frame (sidebar + top bar). On phones the mobile screens bring their own tab bar. */
export function ProviderShell({ children }: { children: React.ReactNode }) {
  const mobile = useIsMobile();
  const pathname = usePathname();
  const router = useRouter();
  const { state } = useStore();
  const { setProvider, providerSignOut, toast } = useActions();
  const [q, setQ] = useState("");
  const menu = useRef<HTMLElement>(null);
  // Sent here from a customer page (bookings, quote form, checkout): say why, once.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("notice") !== "customer") return;
    toast("You're signed in as a provider. To book a service, choose \"Use a customer account\" in your account menu.");
    router.replace(pathname);
  }, [pathname, router, toast]);
  const logOut = () => {
    providerSignOut();
    toast("Signed out of the provider app");
    router.push("/become-a-provider");
  };
  const toCustomer = useSwitchToCustomer();
  if (mobile) return <>{children}</>;

  const db = state.db;
  const p = db.provider;
  const requests = db.bookings.filter((b) => b.providerId === PRO && b.status === "requested").length;
  const unread = db.threads.filter((t) => t.providerId === PRO).reduce((s, t) => s + t.unread.provider, 0);
  const notes = db.notifications.filter((n) => n.audience === "provider" && !n.read).length;

  return (
    <div className="web pshell app-shell">
      <aside className="pside" aria-label="Provider navigation">
        <div style={{ padding: "0 8px 20px", display: "flex", alignItems: "center", gap: 10 }}>
          <Logo scale={1.05} href="/provider" label="Alihome provider dashboard" />
          <span className="badge b-navy">Provider</span>
        </div>
        <nav style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {NAV.map((n) => {
            const active = n.href === "/provider" ? pathname === "/provider" : pathname.startsWith(n.href);
            const count = !state.hydrated ? 0 : n.count === "requests" ? requests : n.count === "messages" ? unread : n.count === "notes" ? notes : 0;
            return (
              <Link key={n.label} href={n.href} className={`pnav ${active ? "a" : ""}`} aria-current={active ? "page" : undefined}>
                <Ic n={n.icon} s={18} c={active ? "#00877A" : "#6B7A90"} />
                {n.label}
                {count > 0 ? <span className="cnt">{count}</span> : null}
              </Link>
            );
          })}
        </nav>
        <div style={{ marginTop: "auto", padding: 16, borderRadius: 18, background: "linear-gradient(135deg,#0B1F3A,#13406A)", color: "#fff", display: "flex", flexDirection: "column", gap: 10 }}>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}>
            <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{p.available ? "Available" : "Unavailable"}</b>
            <input type="checkbox" role="switch" className="sr-only" checked={p.available} onChange={(e) => { setProvider({ available: e.target.checked }); toast(e.target.checked ? "You're available for new requests" : "New requests are paused"); }} />
            <span className={`sw-t ${p.available ? "" : "off"}`} aria-hidden="true" />
          </label>
          <div style={{ font: "400 12px/16px Plus Jakarta Sans", color: "rgba(255,255,255,.7)" }}>
            {!p.areas.length ? "Customers find you once a service of yours is live." : p.available ? `Customers in ${p.areas.length} areas can send you requests.` : "Customers can't send you requests right now."}
          </div>
        </div>
        <button type="button" className="pnav" style={{ marginTop: 8, color: "#6B7A90" }} onClick={logOut}>
          <Ic n="logout" s={18} c="#6B7A90" />
          Log out
        </button>
      </aside>
      <div className="app-col">
        <header className="ptop">
          <form
            role="search"
            className="tsearch"
            style={{ height: 44, borderRadius: 999, background: "#F4F7FA", display: "flex", alignItems: "center", gap: 10, padding: "0 16px", font: "400 13px/18px Plus Jakarta Sans", color: "#98A4B5", width: 360 }}
            onSubmit={(e) => {
              e.preventDefault();
              const term = q.trim().toLowerCase();
              if (!term) return;
              const hit = db.bookings.find((b) => b.providerId === PRO && (b.id.toLowerCase().includes(term) || b.title.toLowerCase().includes(term) || (db.customers.find((c) => c.id === b.customerId)?.name ?? "").toLowerCase().includes(term)));
              if (hit) router.push(`/provider/requests?id=${hit.id}`);
              else toast(`No jobs match “${q}”`);
            }}
          >
            <Ic n="search" s={18} c="#98A4B5" />
            <label htmlFor="p-search" className="sr-only">Search jobs and customers</label>
            <input id="p-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search jobs, customers…" style={{ color: "#0B1F3A" }} />
          </form>
          <Link href="/provider/notifications" style={{ marginLeft: "auto" }} className="bell" aria-label={`Notifications${notes ? `, ${notes} unread` : ""}`}>
            <Ic n="bell" s={20} c="#0B1F3A" />
            {state.hydrated && notes ? <i /> : null}
          </Link>
          <InboxLink side="provider" />
          <button type="button" className="pmenu-btn" popoverTarget="p-account" aria-label={`Your provider account: ${p.name}, ${p.business}`}>
            <Photo src={p.avatar} alt="" className="avs" style={{ width: 36, height: 36 }} sizes="36px" />
            <span>
              <b style={{ font: "600 13px/18px Plus Jakarta Sans", display: "block" }}>{p.name}</b>
              <span className="small" style={{ fontSize: 11, display: "block" }}>{p.business}</span>
            </span>
            <Ic n="chevronDown" s={16} c="#6B7A90" />
          </button>
          {/* Links, so a plain list in a native popover: it closes on Escape or a click outside, and focus returns to the button. */}
          <nav ref={menu} id="p-account" popover="auto" className="pmenu" aria-label="Your provider account">
            {ACCOUNT.map((a) => (
              <Link key={a.href} href={a.href} className="pnav" onClick={() => menu.current?.hidePopover()}>
                <Ic n={a.icon} s={18} c="#3B4A60" />
                {a.label}
              </Link>
            ))}
            <div className="hr" style={{ margin: "6px 0" }} />
            {/* Live: the two accounts are separate, and one is open at a time. */}
            {LIVE ? (
              <button type="button" className="pnav" onClick={toCustomer}>
                <Ic n="home" s={18} c="#3B4A60" />
                Use a customer account
              </button>
            ) : null}
            <button type="button" className="pnav" style={{ color: "#D13438" }} onClick={logOut}>
              <Ic n="logout" s={18} c="#D13438" />
              Log out
            </button>
          </nav>
        </header>
        <main id="main" className="pcont">{children}</main>
      </div>
    </div>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub: string; children?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
      <div>
        <h1 className="wh2">{title}</h1>
        <p className="p" style={{ marginTop: 2 }}>{sub}</p>
      </div>
      <div style={{ display: "flex", gap: 10 }}>{children}</div>
    </div>
  );
}

/** Mobile screens shown inside the desktop provider content column. */
export function InDesk({ children }: { children: React.ReactNode }) {
  return <div className="in-desk">{children}</div>;
}
