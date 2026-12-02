"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, createContext, useContext, useEffect, useRef, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Ic, type IconName } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import type { DB } from "@/lib/data/types";
import { fmtAgo, naira } from "@/lib/data/view";
import { useActions, useRequireAdmin, useStore } from "@/lib/store";

type CountKey = "providers" | "withdrawals" | "complaints" | "reviews";
type Item = { href: string; label: string; icon: IconName; count?: CountKey };
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "MAIN",
    items: [
      { href: "/admin", label: "Dashboard", icon: "chart" },
      { href: "/admin/customers", label: "Customers", icon: "users" },
      { href: "/admin/providers", label: "Providers", icon: "shield", count: "providers" },
      { href: "/admin/locations#categories", label: "Services & categories", icon: "layers" },
      { href: "/admin/locations", label: "Locations", icon: "map" },
    ],
  },
  {
    title: "OPERATIONS",
    items: [
      { href: "/admin/bookings", label: "Bookings", icon: "calendar" },
      { href: "/admin/bookings?view=quotes", label: "Quotations", icon: "quote" },
      { href: "/admin/payments", label: "Payments", icon: "card" },
      { href: "/admin/payments#withdrawals", label: "Withdrawals", icon: "wallet", count: "withdrawals" },
      { href: "/admin/complaints", label: "Complaints", icon: "flag", count: "complaints" },
      { href: "/admin/complaints#reviews", label: "Reviews", icon: "starO", count: "reviews" },
    ],
  },
  { title: "MARKETING", items: [{ href: "/admin/locations#banners", label: "Promo banners", icon: "megaphone" }] },
];

/** Items waiting for an admin decision, used for sidebar counts and the bell. */
export function adminQueue(db: DB) {
  const providers = db.admin.providers.filter((p) => p.status === "pending").length + (db.application?.status === "submitted" ? 1 : 0);
  const emekaPending = db.provider.wallet.filter((t) => t.kind === "withdrawal" && t.status === "pending");
  const withdrawals = db.admin.withdrawals.filter((w) => w.status === "pending" || w.status === "approved").length + emekaPending.length;
  const complaints = db.complaints.filter((c) => c.status === "open" || c.status === "investigating").length;
  const reviews = db.bookings.filter((b) => b.review?.flagged && !b.review.hidden).length;
  const items: { icon: IconName; text: string; sub: string; href: string; at: string }[] = [
    ...(db.application?.status === "submitted" ? [{ icon: "shield" as IconName, text: `New provider application: ${db.application.name}`, sub: db.application.areas.join(", "), href: "/admin/providers", at: db.application.submittedAt ?? "" }] : []),
    ...db.admin.providers.filter((p) => p.status === "pending").map((p) => ({ icon: "shield" as IconName, text: `${p.name} is waiting for verification`, sub: `${p.areas.join(", ")} · 2 documents`, href: `/admin/providers?review=${encodeURIComponent(p.name)}`, at: p.submittedAt })),
    ...emekaPending.map((t) => ({ icon: "wallet" as IconName, text: `Withdrawal ${naira(-t.amount)} · ${db.provider.name}`, sub: t.title, href: "/admin/payments#withdrawals", at: t.at })),
    ...db.admin.withdrawals.filter((w) => w.status === "pending").map((w) => ({ icon: "wallet" as IconName, text: `Withdrawal ${naira(w.amount)} · ${w.providerName}`, sub: w.bank, href: "/admin/payments#withdrawals", at: w.at })),
    ...db.complaints.filter((c) => c.status === "open").map((c) => ({ icon: "flag" as IconName, text: `Complaint ${c.id}: ${c.reason}`, sub: c.bookingId, href: `/admin/complaints?id=${c.id}`, at: c.at })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return { counts: { providers, withdrawals, complaints, reviews } as Record<CountKey, number>, items };
}

/** Global admin search query, read by the table screens to filter rows. */
const SearchCtx = createContext("");
export const useAdminSearch = () => useContext(SearchCtx);

/** /admin/login is public; everything else needs the admin session. */
export function AdminGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/admin/login")) return <>{children}</>;
  return <Private>{children}</Private>;
}

function Private({ children }: { children: React.ReactNode }) {
  const ok = useRequireAdmin();
  if (!ok) return <div className="adm" aria-busy="true" style={{ minHeight: "100vh", height: "auto" }} />;
  return <AdminShell>{children}</AdminShell>;
}

function Bell() {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { items } = adminQueue(state.db);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button type="button" className="bell" aria-label={`Notifications: ${items.length} items need attention`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Ic n="bell" s={20} c="#0B1F3A" />
        {items.length ? <i /> : null}
      </button>
      {open ? (
        <div className="wcard fade-in" role="menu" style={{ position: "absolute", right: 0, top: 50, width: 380, padding: 8, zIndex: 30, boxShadow: "0 16px 40px rgba(11,31,58,.16)" }}>
          <div style={{ padding: "8px 12px", display: "flex", justifyContent: "space-between" }}>
            <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>Needs your attention</b>
            <span className="badge b-amber">{items.length}</span>
          </div>
          {items.length === 0 ? <p className="small" style={{ padding: 12 }}>All caught up.</p> : null}
          {items.slice(0, 8).map((n, i) => (
            <Link key={i} role="menuitem" href={n.href} onClick={() => setOpen(false)} className="pnav" style={{ height: "auto", padding: "10px 12px", alignItems: "flex-start" }}>
              <span className="ibox" style={{ width: 32, height: 32, borderRadius: 10 }}><Ic n={n.icon} s={16} c="#00A896" /></span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ display: "block", font: "600 13px/18px Plus Jakarta Sans", color: "#0B1F3A" }}>{n.text}</b>
                <span className="small">{n.sub}</span>
              </span>
              <span className="small">{n.at ? fmtAgo(n.at) : ""}</span>
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state } = useStore();
  const { adminSignOut, toast } = useActions();
  const [q, setQ] = useState("");
  const { counts } = adminQueue(state.db);
  useEffect(() => setQ(""), [pathname]);

  return (
    <SearchCtx.Provider value={q}>
      <div className="adm" style={{ minHeight: "max(100vh, 1024px)", height: "auto" }}>
        <aside className="side" aria-label="Admin navigation">
          <div style={{ padding: "0 8px 18px" }}>
            <Logo scale={1.05} word="#FFFFFF" accent="#2DD4BF" href="/admin" label="Alihome admin dashboard" />
          </div>
          <nav style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {GROUPS.map((g) => (
              <div key={g.title} style={{ display: "contents" }}>
                <div className="ngrp">{g.title}</div>
                {g.items.map((n) => {
                  const active = !n.href.includes("#") && !n.href.includes("?") && pathname === n.href;
                  const count = n.count ? counts[n.count] : 0;
                  return (
                    <Link key={n.label} href={n.href} className={`nav ${active ? "a" : ""}`} aria-current={active ? "page" : undefined}>
                      <Ic n={n.icon} s={18} c={active ? "#2DD4BF" : "rgba(255,255,255,.6)"} />
                      {n.label}
                      {count ? <span className="cnt">{count}</span> : null}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
          <div style={{ marginTop: "auto", display: "flex", alignItems: "center", gap: 10, padding: 12, borderRadius: 14, background: "rgba(255,255,255,.06)" }}>
            <Photo src="/design/av2.jpg" alt="" className="avs" style={{ width: 36, height: 36 }} sizes="36px" />
            <div style={{ flex: 1 }}>
              <b style={{ font: "600 13px/18px Plus Jakarta Sans" }}>Ernest</b>
              <div style={{ font: "400 11px/14px Plus Jakarta Sans", color: "rgba(255,255,255,.55)" }}>Super admin</div>
            </div>
            <button type="button" aria-label="Log out" onClick={() => { adminSignOut(); toast("Signed out of the admin desk"); router.push("/admin/login"); }}>
              <Ic n="logout" s={16} c="rgba(255,255,255,.6)" />
            </button>
          </div>
        </aside>
        <div className="main">
          <header className="topb">
            <label className="tsearch">
              <Ic n="search" s={18} c="#98A4B5" />
              <span className="sr-only">Search this page</span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search bookings, providers, customers…" style={{ color: "#0B1F3A" }} />
            </label>
            <Link href="/admin/locations" style={{ marginLeft: "auto" }} className="chip" aria-label="Live states and areas">
              <Ic n="pin" s={16} c="#00A896" />
              {state.db.settings.states.filter((s) => s.live).map((s) => s.name).join(", ") || "No live state"}
              <Ic n="chevronDown" s={14} c="#6B7A90" />
            </Link>
            <Bell />
          </header>
          <main id="main" className="content">{children}</main>
        </div>
      </div>
    </SearchCtx.Provider>
  );
}

/** Admin sign-in (email + password). Demo: any password of 6+ characters. */
function LoginForm() {
  const { adminSignIn, toast } = useActions();
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next")?.startsWith("/admin") && params.get("next") !== "/admin/login" ? params.get("next")! : "/admin";
  const [email, setEmail] = useState("ernest@alihome.ng");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  return (
    <main className="adm" style={{ minHeight: "100vh", height: "auto", alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg,#0B1F3A 0%,#12395B 60%,#0E5A5A 100%)" }}>
      <form
        className="wcard"
        style={{ width: 440, padding: 40, display: "flex", flexDirection: "column", gap: 18, boxShadow: "0 30px 80px rgba(0,0,0,.3)" }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!/^[^\s@]+@alihome\.ng$/i.test(email.trim())) return setErr("Use your @alihome.ng staff email.");
          if (password.length < 6) return setErr("Enter your password (6+ characters).");
          adminSignIn();
          toast("Welcome back, Ernest");
          router.push(next);
        }}
        noValidate
      >
        <Logo scale={1.2} href={null} />
        <div>
          <h1 className="h2" style={{ fontSize: 24 }}>Admin desk</h1>
          <p className="p" style={{ marginTop: 4 }}>Sign in to manage providers, bookings, payments and complaints.</p>
        </div>
        <div>
          <label className="lbl" htmlFor="ad-email">Staff email</label>
          <div className={`inp ${err && err.includes("email") ? "err" : ""}`}><Ic n="mail" s={18} c="#6B7A90" /><input id="ad-email" type="email" autoComplete="username" value={email} onChange={(e) => { setEmail(e.target.value); setErr(""); }} /></div>
        </div>
        <div>
          <label className="lbl" htmlFor="ad-pass">Password</label>
          <div className={`inp ${err && err.includes("password") ? "err" : ""}`}><Ic n="lock" s={18} c="#6B7A90" /><input id="ad-pass" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => { setPassword(e.target.value); setErr(""); }} placeholder="••••••••" /></div>
        </div>
        {err ? <p className="err-text" role="alert" style={{ marginTop: -8 }}>{err}</p> : null}
        <button type="submit" className="btn p l pbtn">Sign in</button>
        <p className="small" style={{ textAlign: "center" }}>Demo: any password with 6+ characters.</p>
      </form>
    </main>
  );
}

export function AdminLogin() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

export function AdminHead({ title, sub, children }: { title: string; sub: string; children?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
      <div>
        <h1 className="ptitle">{title}</h1>
        <p className="p" style={{ marginTop: 2 }}>{sub}</p>
      </div>
      <div style={{ display: "flex", gap: 10 }}>{children}</div>
    </div>
  );
}

/** Rows match when any of their text includes the global search query. */
export function matches(q: string, ...fields: (string | number | undefined)[]) {
  const n = q.trim().toLowerCase();
  return !n || fields.some((f) => String(f ?? "").toLowerCase().includes(n));
}

/** Download rows as CSV (used by every "Export" button). */
export function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Initials avatar for people without a photo. */
export function Who({ name, src, size = 32 }: { name: string; src?: string; size?: number }) {
  return src ? (
    <Photo src={src} alt="" className="avs" style={{ width: size, height: size }} sizes={`${size}px`} />
  ) : (
    <span className="m-avatar-i" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-hidden="true">
      {name.split(" ").map((x) => x[0]).join("").slice(0, 2)}
    </span>
  );
}
