"use client";

import { LIVE } from "@/lib/api/client";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Ic, type IconName } from "@/components/design/ic";
import { adminQueue } from "@/components/admin/admin-shell";
import { PRO, useActions, useStore } from "@/lib/store";

type Item = [label: string, href: string];
const GROUPS: { title: string; icon: IconName; sub: string; items: Item[] }[] = [
  {
    title: "Customer",
    icon: "home",
    sub: "Web 1440 frames · mobile PWA 390 frames on phones",
    items: [
      ["Onboarding (mobile)", "/onboarding"],
      ["Home", "/"],
      ["Log in / sign up", "/welcome"],
      ["Location picker", "/location"],
      ["Cleaning services + filters", "/services"],
      ["Service detail", "/services/standard-home-cleaning"],
      ["Request a quote", "/quote?service=standard-home-cleaning"],
      ["Chat + quotation", "/messages?with=adaeze-okonkwo"],
      ["Quotation", "/bookings/AH-BK-1042/quotation"],
      ["My bookings", "/bookings"],
      ["Booking tracker", "/bookings/AH-BK-1039"],
      ["Payment", "/checkout?booking=AH-BK-1031"],
      ["Rate a provider", "/bookings/AH-BK-1024/review"],
      ["Get help", "/help"],
      ["Notifications", "/notifications"],
      ["Profile", "/account"],
    ],
  },
  {
    title: "Provider",
    icon: "briefcase",
    sub: "Emeka Nwosu · Sparkle Pro Cleaning",
    items: [
      ["Become a provider", "/become-a-provider"],
      ["Apply (new provider)", "/provider/join"],
      ["Verification status", "/provider/verification"],
      ["Provider log in", "/provider/login"],
      ["Dashboard", "/provider"],
      ["Job request + quotation", "/provider/requests?id=AH-BK-1044"],
      ["My jobs", "/provider/jobs"],
      ["Services · add a service", "/provider/services"],
      ["Chat", "/provider/messages"],
      ["Wallet", "/provider/payouts"],
      ["Profile & areas", "/provider/profile"],
    ],
  },
  {
    title: "Admin",
    icon: "chart",
    sub: "Ernest · Super admin (desktop)",
    items: [
      ["Dashboard", "/admin"],
      ["Providers & verification", "/admin/providers"],
      ["Bookings & quotations", "/admin/bookings"],
      ["Payments & withdrawals", "/admin/payments"],
      ["Locations, categories, banners", "/admin/locations"],
      ["Complaints & reviews", "/admin/complaints"],
      ["Customers", "/admin/customers"],
    ],
  },
];

const SCRIPTS: { title: string; steps: string[] }[] = [
  {
    title: "1 · Customer books and pays (5 min)",
    steps: [
      "Sign in as Ada below, open Services and pick Standard home cleaning.",
      "Request a quote with a short description and a photo. You land in the chat.",
      "Within a few seconds Adaeze replies with an official quotation. Tap Accept & pay.",
      "Pay with Paystack (simulated). The job is booked and Alihome holds the money.",
      "Open My bookings → Sofa & upholstery clean (in progress) → Confirm job completed → Yes, release. Then rate Emeka.",
    ],
  },
  {
    title: "2 · Provider quotes a real request (3 min)",
    steps: [
      "Log in to the provider app below and open the dashboard.",
      "Ada Okafor's Deep home cleaning request is waiting. Tap View & quote, enter ₦48,000 and send.",
      "Open Ada's quotation link: the provider's quotation is there. Accept and pay.",
      "Back in My jobs: Start job → Mark as done. The Wallet shows the money as held.",
      "As Ada, confirm the job. The Wallet balance goes up by 90%.",
    ],
  },
  {
    title: "3 · A new provider joins (3 min)",
    steps: [
      "Log out of the provider app, open Become a provider and tap Apply.",
      "Fill in your details, pick areas and upload any two files as documents. Submit.",
      "Open Admin → Providers: the application is at the top. Approve provider.",
      "Back on the verification screen, open your dashboard. The new name is shown.",
    ],
  },
  {
    title: "4 · An unhappy customer (3 min)",
    steps: [
      "As Ada, open My bookings → Sofa & upholstery clean → Not happy? Open a dispute. Pick what would make it right and submit.",
      "In the provider app, open the same job and send Emeka's side with a photo.",
      "Admin → Complaints: the dispute shows both sides. Choose Release payment, Return to fix, Partial refund or Full refund.",
      "Ada and Emeka are notified, and the held money moves to match the decision.",
    ],
  },
  {
    title: "5 · Admin runs the platform (4 min)",
    steps: [
      "Log in as admin below. The dashboard and bell show what needs attention.",
      "Providers → Pending: open Kemi Adebayo, check the documents and Approve. Suspend Tunde Bakare and his listing disappears from Services.",
      "Payments → withdrawal queue: Approve Adaeze's request, then Mark paid. Withdrawals Emeka requests in the provider app land here too.",
      "Complaints: open CMP-117, add a note, record a refund and Resolve. Ada gets a notification.",
      "Locations: pause a banner or turn Plumbing on. The customer home page changes instantly.",
    ],
  },
];

export function DemoHub() {
  const { state } = useStore();
  const a = useActions();
  const db = state.db;
  const app = db.application;
  const unreadC = db.notifications.filter((n) => n.audience === "customer" && !n.read).length;
  const requests = db.bookings.filter((b) => b.providerId === PRO && b.status === "requested").length;

  const card = { background: "#fff", borderRadius: 20, padding: 20, boxShadow: "0 1px 2px rgba(11,31,58,.04),0 8px 24px rgba(11,31,58,.06)" } as const;

  return (
    <main style={{ minHeight: "100dvh", background: "#F7F9FB", padding: "28px 20px 64px" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 }}>
        <header style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <Logo scale={1.1} />
          <span className="badge b-navy">Phase 1 · frontend demo</span>
          <p className="small" style={{ marginLeft: "auto", fontSize: 13 }}>{LIVE ? "Live system: accounts and data come from the Alihome server. The admin desk still uses sample data until milestone 5." : "All data is sample data stored in this browser. Open a phone or narrow the window to see the mobile app."}</p>
        </header>

        <section style={{ ...card, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 16 }} aria-label="Demo accounts">
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>{LIVE ? "Customer" : "Customer · Ada Okafor"}</b>
            <span className="small">{state.hydrated ? (state.signedIn ? `Signed in · ${unreadC} unread notifications` : "Signed out") : "…"}</span>
            {state.signedIn ? (
              <button type="button" className="btn o" onClick={() => { a.signOut(); a.toast("Customer signed out"); }}>Sign out</button>
            ) : (
              LIVE ? <Link href="/welcome" className="btn p">Sign in</Link> : <button type="button" className="btn p" onClick={() => { a.signIn({}); a.toast("Signed in as Ada"); }}>Sign in as Ada</button>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>Provider · {db.provider.name}</b>
            <span className="small">{state.hydrated ? (state.providerSignedIn ? `Signed in · ${requests} new request${requests === 1 ? "" : "s"}` : "Signed out") : "…"}</span>
            {state.providerSignedIn ? (
              <button type="button" className="btn o" onClick={() => { a.providerSignOut(); a.toast("Provider signed out"); }}>Log out</button>
            ) : (
              LIVE ? <Link href="/provider/login" className="btn p">Log in as provider</Link> : <button type="button" className="btn p" onClick={() => { a.providerSignIn(); a.toast(`Provider app: signed in as ${db.provider.name}`); }}>Log in as provider</button>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>Admin · Ernest</b>
            <span className="small">{state.hydrated ? (state.adminSignedIn ? `Signed in · ${adminQueue(db).items.length} item${adminQueue(db).items.length === 1 ? "" : "s"} waiting` : "Signed out · ernest@alihome.ng") : "…"}</span>
            {state.adminSignedIn ? (
              <div style={{ display: "flex", gap: 8 }}>
                <Link href="/admin" className="btn p" style={{ flex: 1 }}>Open admin</Link>
                <button type="button" className="btn o" onClick={() => { a.adminSignOut(); a.toast("Admin signed out"); }}>Log out</button>
              </div>
            ) : (
              <button type="button" className="btn p" onClick={() => { a.adminSignIn(); a.toast("Admin desk: signed in as Ernest"); }}>Log in as admin</button>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>New provider application</b>
            <span className="small">{app ? `${app.name || "Draft"} · ${app.status}` : "None yet"}</span>
            <Link href={app && app.status !== "draft" ? "/provider/verification" : "/become-a-provider"} className="btn o">{app && app.status !== "draft" ? "View status" : "Start one"}</Link>
          </div>
          {!LIVE ? (<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>Sample data</b>
            <span className="small">Restore bookings, chats, wallet and remove the application.</span>
            <button type="button" className="btn d" onClick={() => { a.resetDemo(); a.toast("Demo data restored"); }}>Reset demo data</button>
          </div>) : null}
        </section>

        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16 }} aria-label="Demo scripts">
          {SCRIPTS.map((s) => (
            <div key={s.title} style={card}>
              <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>{s.title}</b>
              <ol style={{ margin: "12px 0 0", paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8 }}>
                {s.steps.map((st) => <li key={st} className="p" style={{ fontSize: 13, lineHeight: "19px" }}>{st}</li>)}
              </ol>
            </div>
          ))}
        </section>

        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16 }} aria-label="All screens">
          {GROUPS.map((g) => (
            <div key={g.title} style={card}>
              <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12 }}>
                <span className="ibox" style={{ width: 40, height: 40, borderRadius: 12 }}><Ic n={g.icon} s={18} c="#00A896" /></span>
                <div>
                  <b style={{ font: "700 16px/22px Plus Jakarta Sans" }}>{g.title}</b>
                  <div className="small">{g.sub}</div>
                </div>
              </div>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {g.items.map(([label, href]) => (
                  <li key={href} style={{ borderTop: "1px solid #EEF2F6" }}>
                    <Link href={href} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 2px", font: "500 14px/20px Plus Jakarta Sans" }}>
                      <span style={{ flex: 1 }}>{label}</span>
                      <code style={{ font: "400 11px/14px ui-monospace,monospace", color: "#98A4B5" }}>{href.split("?")[0]}</code>
                      <Ic n="chevronRight" s={14} c="#98A4B5" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
