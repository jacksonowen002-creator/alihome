"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DeclineButton } from "@/components/design/decline-button";
import { Ic, type IconName } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { PageHead } from "@/components/provider/provider-shell";
import { ServiceSetup } from "@/components/provider/service-setup";
import { customerOf, fmtDay, fmtTime, initials, naira, PROVIDER_STATUS, rate } from "@/lib/data/view";
import { PRO, useActions, useStore, walletSummary } from "@/lib/store";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function CustAvatar({ src, name, size }: { src?: string; name: string; size: number }) {
  return src ? (
    <Photo src={src} alt="" className="avs" style={{ width: size, height: size }} sizes={`${size}px`} />
  ) : (
    <span className="m-avatar-i" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-hidden="true">{initials(name)}</span>
  );
}

/** Desktop provider frame 01 — dashboard. */
export function ProviderDashboard() {
  const { state } = useStore();
  const { setProvider } = useActions();
  const [greet, setGreet] = useState("Good morning");
  useEffect(() => {
    const h = new Date().getHours();
    setGreet(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");
  }, []);
  const db = state.db;
  const p = db.provider;
  const jobs = db.bookings.filter((b) => b.providerId === PRO);
  const open = jobs.filter((b) => b.status === "requested" || b.status === "quoted").sort((a, b) => b.events[0].at.localeCompare(a.events[0].at));
  const upcoming = jobs.filter((b) => b.status === "scheduled" || b.status === "in_progress" || b.status === "disputed").sort((a, b) => a.date.localeCompare(b.date));
  const w = walletSummary(db);
  const newOnes = open.filter((b) => b.status === "requested");
  const byArea = Object.entries(newOnes.reduce<Record<string, number>>((m, b) => ((m[b.area] = (m[b.area] ?? 0) + 1), m), {})).map(([a, n]) => `${n} in ${a}`).join(", ");

  const stats: { label: string; value: string; sub: string; icon: IconName; bg: string; fg: string; href: string }[] = [
    { label: "New requests", value: String(newOnes.length), sub: byArea || "No new requests", icon: "send", bg: "#FFF4D6", fg: "#C98A00", href: "/provider/requests" },
    { label: "Active jobs", value: String(upcoming.length), sub: upcoming[0] ? `Next: ${fmtDay(upcoming[0].date)} ${fmtTime(upcoming[0].date)}` : "Nothing scheduled", icon: "briefcase", bg: "#E6F6F4", fg: "#00A896", href: "/provider/jobs" },
    { label: "Wallet balance", value: naira(w.available), sub: `${naira(w.held)} held until jobs are confirmed`, icon: "wallet", bg: "#EAF1FC", fg: "#2D6CDF", href: "/provider/payouts" },
    { label: "Rating", value: rate(p.rating), sub: `${p.reviews} reviews`, icon: "starO", bg: "#FFF4D6", fg: "#C98A00", href: "/provider/profile" },
  ];

  return (
    <>
      <PageHead title={`${greet}, ${p.name.split(" ")[0]}`} sub="Here are your new requests and upcoming jobs.">
        <Link href="/provider/services" className="btn p pbtn" style={{ height: 44 }}><Ic n="plus" s={16} c="#FFFFFF" />Add service</Link>
      </PageHead>
      <ServiceSetup />
      <div style={{ display: "flex", gap: 16 }}>
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="wcard shadow" style={{ flex: 1, padding: 20, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="small" style={{ fontSize: 13, fontWeight: 500 }}>{s.label}</span>
              <div className="ibox" style={{ width: 36, height: 36, borderRadius: 12, background: s.bg }}><Ic n={s.icon} s={18} c={s.fg} /></div>
            </div>
            <b style={{ font: "800 28px/34px Plus Jakarta Sans", letterSpacing: "-.02em" }}>{state.hydrated ? s.value : "–"}</b>
            <div className="small">{s.sub}</div>
          </Link>
        ))}
      </div>
      <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
        <section className="wcard shadow" style={{ flex: 1, minWidth: 0 }} aria-labelledby="jr-h">
          <div className="sh">
            <h2 id="jr-h" style={{ font: "600 18px/24px Plus Jakarta Sans" }}>Job requests</h2>
            <Link href="/provider/requests" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>View all</Link>
          </div>
          {open.length === 0 ? <p className="p" style={{ padding: "20px 0" }}>No open requests. New ones show up here.</p> : null}
          {open.slice(0, 5).map((b) => {
            const c = customerOf(db, b);
            const st = b.status === "quoted" ? PROVIDER_STATUS.quoted : PROVIDER_STATUS.requested;
            return (
              <div key={b.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 0", borderBottom: "1px solid #EEF2F6" }}>
                <CustAvatar src={c.avatar} name={c.name} size={44} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{b.title}</b>
                  <div className="small" style={{ fontSize: 13, whiteSpace: "nowrap" }}>{c.name} · {b.address.short}</div>
                  <div className="r" style={{ marginTop: 4, gap: 14 }}>
                    <span className="r"><Ic n="calendar" s={14} c="#6B7A90" />{fmtDay(b.date)}</span>
                    {b.photos.length ? <span className="r"><Ic n="image" s={14} c="#6B7A90" />{b.photos.length} photo{b.photos.length > 1 ? "s" : ""}</span> : null}
                  </div>
                </div>
                <span className={`badge ${st.badge}`}><i />{st.label}</span>
                {b.status === "requested" ? <DeclineButton className="btn o" style={{ height: 38 }} id={b.id} title={b.title} customer={c.name} done={`Declined ${b.title} for ${c.name}`}>Decline</DeclineButton> : null}
                <Link href={`/provider/requests?id=${b.id}`} className="btn p" style={{ height: 38 }}>{b.status === "requested" ? "View & quote" : "View quote"}</Link>
              </div>
            );
          })}
        </section>
        <div style={{ width: 360, flex: "none", display: "flex", flexDirection: "column", gap: 20 }}>
          <section className="wcard shadow" aria-labelledby="up-h">
            <div className="sh" style={{ marginBottom: 6 }}>
              <h2 id="up-h" style={{ font: "600 18px/24px Plus Jakarta Sans" }}>Upcoming jobs</h2>
              <Link href="/provider/jobs" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>My jobs</Link>
            </div>
            {upcoming.length === 0 ? <p className="p" style={{ padding: "12px 0" }}>No upcoming jobs.</p> : null}
            {upcoming.slice(0, 4).map((b) => {
              const c = customerOf(db, b);
              const today = new Date(b.date).toDateString() === new Date().toDateString();
              const st = PROVIDER_STATUS[b.status];
              return (
                <Link key={b.id} href={`/provider/requests?id=${b.id}`} style={{ display: "flex", gap: 14, alignItems: "center", padding: "12px 0", borderBottom: "1px solid #EEF2F6" }}>
                  <div style={{ width: 58, height: 58, borderRadius: 16, background: "#F4F7FA", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flex: "none" }}>
                    <b style={{ font: "800 13px/16px Plus Jakarta Sans" }}>{today ? "Today" : fmtDay(b.date).replace(",", "").split(" ").slice(0, 2).join(" ")}</b>
                    <span className="small" style={{ fontSize: 10 }}>{fmtTime(b.date)}</span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{b.title}</b>
                    <div className="small">{c.name} · {b.address.short}</div>
                    <div style={{ marginTop: 4 }}><span className={`badge ${st.badge}`}><i />{st.label}</span></div>
                  </div>
                </Link>
              );
            })}
          </section>
          <section className="wcard shadow" style={{ display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="av-h">
            <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}>
              <h2 id="av-h" style={{ font: "600 18px/24px Plus Jakarta Sans" }}>Availability</h2>
              <input type="checkbox" role="switch" className="sr-only" checked={p.available} onChange={(e) => setProvider({ available: e.target.checked })} aria-labelledby="av-h" />
              <span className={`sw-t ${p.available ? "" : "off"}`} aria-hidden="true" />
            </label>
            <div style={{ display: "flex", gap: 6 }} role="group" aria-label="Working days">
              {DAYS.map((d, i) => {
                const on = p.available && p.days[i];
                return (
                  <button key={d} type="button" aria-pressed={p.days[i]} onClick={() => setProvider({ days: p.days.map((x, j) => (j === i ? !x : x)) })} style={{ flex: 1, textAlign: "center", padding: "10px 0", borderRadius: 12, background: on ? "#E6F6F4" : "#F4F7FA", color: on ? "#00877A" : "#98A4B5", font: "700 12px/16px Plus Jakarta Sans" }}>{d}</button>
                );
              })}
            </div>
            <div className="small" style={{ fontSize: 13 }}>Working hours {p.hours} · {p.areas.join(", ")}</div>
          </section>
        </div>
      </div>
    </>
  );
}
