"use client";

import { Photo } from "@/components/design/photo";
import { initials } from "@/lib/data/view";
import { LIVE } from "@/lib/api/client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Ic, type IconName } from "@/components/design/ic";
import { InboxLink } from "@/components/design/inbox-link";
import { LocationModal } from "@/components/site/location-modal";
import { useWho } from "@/components/who";
import { ME, useActions, useStore, useSwitchAccount } from "@/lib/store";

const LINKS = [
  { href: "/services", label: "Services" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/become-a-provider", label: "Become a provider" },
];
/**
 * Live, signed in: the home page sends people to their dashboard, so its "How it works" section can't be reached and
 * an invitation to apply as a provider is no use. The links follow the person instead.
 */
const CUSTOMER_LINKS = [
  { href: "/services", label: "Services" },
  { href: "/bookings", label: "My bookings" },
  { href: "/support", label: "Support" },
];
const PROVIDER_LINKS = [
  { href: "/services", label: "Services" },
  { href: "/provider", label: "Dashboard" },
];

function SearchBox() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  return (
    <form
      role="search"
      className="wsearch"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(q.trim() ? `/services?q=${encodeURIComponent(q.trim())}` : "/services");
      }}
    >
      <Ic n="search" s={18} c="#98A4B5" />
      <label htmlFor="site-search" className="sr-only">
        Search services
      </label>
      <input id="site-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search cleaning, plumbing, AC repair…" />
      <button type="submit" className="go" aria-label="Search">
        <Ic n="arrowRight" s={16} c="#FFFFFF" />
      </button>
    </form>
  );
}

const MENU: [string, string, IconName][] = [
  ["/account", "My account", "user"],
  ["/bookings", "My bookings", "calendar"],
  ["/messages", "Inbox", "chat"],
  ["/notifications", "Notifications", "bell"],
  // Demo only: live, a browser is signed in to one account at a time.
  ...(LIVE ? [] : [["/provider", "Provider app", "briefcase"] as [string, string, IconName]]),
];

function UserMenu({ name, avatar }: { name: string; avatar?: string }) {
  const { signOut, toast } = useActions();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Live: someone who also has a provider account on the phone or email they logged in with.
  const toProvider = useSwitchAccount("customer");

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${name}`}
        onClick={() => setOpen((v) => !v)}
        style={{ display: "flex", gap: 10, alignItems: "center", padding: "4px 14px 4px 4px", border: "1px solid #E6EBF1", borderRadius: 999, background: "#fff" }}
      >
        {avatar ? <Photo src={avatar} alt="" className="avs" style={{ width: 36, height: 36 }} sizes="36px" /> : LIVE ? <span className="avs" style={{ width: 36, height: 36, display: "grid", placeItems: "center", background: "#E6F6F4", color: "#00877A", fontWeight: 700, fontSize: 13 }} aria-hidden="true">{initials(name || "?")}</span> : <span className="avs" style={{ width: 36, height: 36, backgroundImage: "url(/design/cust_ada.jpg)" }} aria-hidden="true" />}
        <b style={{ font: "600 14px/20px Plus Jakarta Sans" }}>{name.split(" ")[0]}</b>
        <Ic n="chevronDown" s={16} c="#6B7A90" />
      </button>
      {open ? (
        <div
          role="menu"
          className="wcard fade-in"
          style={{ position: "absolute", right: 0, top: 52, width: 220, padding: 8, boxShadow: "0 16px 40px rgba(11,31,58,.14)", zIndex: 30, display: "flex", flexDirection: "column" }}
        >
          {MENU.map(([href, label, icon]) => (
            <Link key={href} role="menuitem" href={href} onClick={() => setOpen(false)} className="pnav" style={{ height: 40 }}>
              <Ic n={icon} s={18} c="#3B4A60" />
              {label}
            </Link>
          ))}
          <div className="hr" style={{ margin: "6px 0" }} />
          {toProvider.can ? (
            <button type="button" role="menuitem" className="pnav" style={{ height: 40 }} disabled={toProvider.busy} onClick={() => void toProvider.go()}>
              <Ic n="briefcase" s={18} c="#3B4A60" />
              {toProvider.busy ? "Switching…" : "Switch to provider"}
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="pnav"
            style={{ height: 40, color: "#D13438" }}
            onClick={() => {
              signOut();
              toast("You are signed out");
              router.push("/");
            }}
          >
            <Ic n="logout" s={18} c="#D13438" />
            Log out
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Customer web nav (76px). Guest shows Log in / Get started; signed in shows bell, chat and the avatar menu. */
export function SiteNav() {
  const { state } = useStore();
  const pathname = usePathname();
  const router = useRouter();
  const me = state.hydrated && state.signedIn ? state.db.customers.find((c) => c.id === ME) : null;
  const provider = LIVE && state.hydrated && state.providerSignedIn;
  const unread = state.db.notifications.filter((n) => n.audience === "customer" && !n.read).length;
  const [locOpen, setLocOpen] = useState(pathname === "/location");
  // Until the saved session is read, the server's hint says who to expect, so "Log in" doesn't flash at a signed-in person.
  const who = useWho();
  const expected = !LIVE || state.hydrated ? null : who.includes("c") ? "customer" : who.includes("p") ? "provider" : null;
  const role = me ? "customer" : provider ? "provider" : expected;
  const links = !LIVE || !role ? LINKS : role === "customer" ? CUSTOMER_LINKS : PROVIDER_LINKS;

  return (
    <header className="wnav">
      <Logo scale={1.1} href={LIVE && me ? "/bookings" : provider ? "/provider" : "/"} />
      <button type="button" className="chip" onClick={() => setLocOpen(true)} aria-label={`Location: ${state.location}. Change location`}>
        <Ic n="pin" s={16} c="#00A896" />
        {state.location}
        <Ic n="chevronDown" s={14} c="#6B7A90" />
      </button>
      <Suspense fallback={<div className="wsearch" />}>
        <SearchBox />
      </Suspense>
      <nav className="links" aria-label="Main">
        {links.map((l) => {
          // The frames highlight Services on the landing and on the catalog pages.
          const active = l.href === "/services" ? pathname === "/" || pathname === "/location" || pathname.startsWith("/services") : pathname.startsWith(l.href);
          return (
            <Link key={l.href} href={l.href} className={active ? "a" : ""} aria-current={active ? "page" : undefined}>
              {l.label}
            </Link>
          );
        })}
      </nav>
      <div style={{ marginLeft: "auto", display: "flex", gap: 12, alignItems: "center" }}>
        {me ? (
          <>
            <Link href="/notifications" className="bell" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
              <Ic n="bell" s={20} c="#0B1F3A" />
              {unread ? <i /> : null}
            </Link>
            <InboxLink side="customer" />
            <UserMenu name={me.name} avatar={me.avatar} />
          </>
        ) : provider || expected === "provider" ? (
          <Link href="/provider" className="btn p pbtn" style={{ height: 44 }}>
            My dashboard
          </Link>
        ) : expected === "customer" ? (
          // The account menu's place, kept free for the moment it takes to read the saved session.
          <div aria-hidden="true" style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <span className="bell" />
            <span className="bell" />
            <span style={{ width: 118, height: 46, border: "1px solid #E6EBF1", borderRadius: 999, background: "#fff" }} />
          </div>
        ) : (
          <>
            <Link href="/welcome" className="btn o" style={{ height: 44 }}>
              Log in
            </Link>
            <Link href="/welcome?mode=signup" className="btn p pbtn" style={{ height: 44 }}>
              Get started
            </Link>
          </>
        )}
      </div>
      {locOpen ? (
        <LocationModal
          onClose={() => {
            setLocOpen(false);
            if (pathname === "/location") router.replace(me ? "/services" : "/");
          }}
        />
      ) : null}
    </header>
  );
}
