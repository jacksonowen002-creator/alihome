"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Ic, type IconName } from "@/components/design/ic";
import { AdminHead, Who, adminQueue, downloadCsv, matches, useAdminSearch } from "@/components/admin/admin-shell";
import { getProvider } from "@/lib/catalog";
import { CUSTOMER_STATUS, customerOf, fmtAgo, naira, netPaid } from "@/lib/data/view";
import { useStore } from "@/lib/store";
import { LIVE } from "@/lib/mode";
import { useAdminDb, useAdminName, useAdminOverview, useAdminReady } from "@/lib/admin-store";
import type { Booking } from "@/lib/data/types";

const DAY = 86_400_000;
/** Bookings created in each of `n` buckets of `size` ms ending now (oldest first). */
function buckets(bookings: Booking[], n: number, size: number, end: number) {
  const out = Array<number>(n).fill(0);
  for (const b of bookings) {
    const i = n - 1 - Math.floor((end - new Date(b.events[0]?.at ?? 0).getTime()) / size);
    if (i >= 0 && i < n) out[i]++;
  }
  return out;
}

const compact = (n: number) => (n >= 1e6 ? `₦${(n / 1e6).toFixed(n >= 1e7 ? 1 : 2)}M` : naira(n));

/** Admin dashboard (frame A01) on live data: history baseline + everything that happens in the app. */
export function AdminDashboard() {
  const q = useAdminSearch();
  useStore();
  const db = useAdminDb();
  const ov = useAdminOverview();
  const ready = useAdminReady();
  const name = useAdminName();
  const [range, setRange] = useState<"Week" | "Month" | "Year">("Year");
  const [greet, setGreet] = useState("Good morning");
  useEffect(() => {
    const h = new Date().getHours();
    setGreet(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");
  }, []);

  const m = useMemo(() => {
    if (LIVE) {
      const months = ov?.months ?? [];
      const cur = months.at(-1) ?? { bookings: 0, gmv: 0 };
      const prev = months.at(-2) ?? { bookings: 0, gmv: 0 };
      const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);
      const queue = adminQueue(db, ov);
      return {
        totalBookings: months.reduce((s, h) => s + h.bookings, 0),
        gmv: months.reduce((s, h) => s + h.gmv, 0),
        commission: ov?.commission ?? 0,
        bookingsDelta: pct(cur.bookings, prev.bookings),
        gmvDelta: pct(cur.gmv, prev.gmv),
        activeProviders: ov?.activeProviders ?? 0,
        newProviders: 0,
        queue,
        monthBookings: cur.bookings,
      };
    }
    const seedTime = new Date(db.now).getTime();
    const live = db.bookings.filter((b) => new Date(b.events[0].at).getTime() > seedTime);
    const paid = db.bookings.filter((b) => b.payment);
    const histBookings = db.admin.history.reduce((s, h) => s + h.bookings, 0);
    const histGmv = db.admin.history.reduce((s, h) => s + h.gmv, 0);
    const monthBookings = 168 + live.length;
    const monthGmv = 5_120_000 + paid.reduce((s, b) => s + netPaid(b.payment), 0);
    const verified = db.admin.providers.filter((p) => p.status === "verified").length + (db.application?.status === "approved" ? 1 : 0);
    const queue = adminQueue(db);
    const last = db.admin.history[db.admin.history.length - 1];
    return {
      totalBookings: histBookings + monthBookings,
      gmv: histGmv + monthGmv,
      // Commission is earned when held money is released.
      commission: (histGmv + 5_120_000) * 0.1 + paid.filter((b) => b.payment!.status === "released").reduce((s, b) => s + b.payment!.commission, 0),
      bookingsDelta: Math.round(((monthBookings - last.bookings) / last.bookings) * 100),
      gmvDelta: Math.round(((monthGmv - last.gmv) / last.gmv) * 100),
      activeProviders: 208 + verified,
      newProviders: verified - 6,
      queue,
      monthBookings,
    };
  }, [db, ov]);

  const now = new Date();
  const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1).toLocaleDateString("en-GB", { month: "short" }));
  const t = now.getTime();
  const series = LIVE ? {
    Year: { labels: ov?.months.map((x) => x.label) ?? months, values: ov?.months.map((x) => x.bookings) ?? months.map(() => 0) },
    Month: { labels: ["Wk 1", "Wk 2", "Wk 3", "Wk 4", "This wk"], values: buckets(db.bookings, 5, 7 * DAY, t) },
    Week: { labels: Array.from({ length: 7 }, (_, i) => new Date(t - (6 - i) * DAY).toLocaleDateString("en-GB", { weekday: "short" })), values: buckets(db.bookings, 7, DAY, t) },
  }[range] : {
    Year: { labels: months, values: [...db.admin.history.map((h) => h.bookings), m.monthBookings] },
    Month: { labels: ["Wk 1", "Wk 2", "Wk 3", "Wk 4", "Wk 5"], values: [0.21, 0.24, 0.22, 0.27, 0.06].map((f) => Math.round(m.monthBookings * f)) },
    Week: { labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], values: [5, 6, 6, 7, 9, 10, 4].map((v, i) => v + (i === (now.getDay() + 6) % 7 ? m.monthBookings - 168 : 0)) },
  }[range];
  const max = Math.max(...series.values, 1);

  const stats: { label: string; value: string; delta: string; icon: IconName; bg: string; fg: string; href: string }[] = [
    { label: "Total bookings", value: m.totalBookings.toLocaleString("en-NG"), delta: `${m.bookingsDelta >= 0 ? "+" : ""}${m.bookingsDelta}%`, icon: "calendar", bg: "#E6F6F4", fg: "#00A896", href: "/admin/bookings" },
    { label: "Payments (GMV)", value: compact(m.gmv), delta: `${m.gmvDelta >= 0 ? "+" : ""}${m.gmvDelta}%`, icon: "card", bg: "#EAF1FC", fg: "#2D6CDF", href: "/admin/payments" },
    { label: "Commission (10%)", value: compact(m.commission), delta: `${m.gmvDelta >= 0 ? "+" : ""}${m.gmvDelta}%`, icon: "trend", bg: "#FFF4D6", fg: "#C98A00", href: "/admin/payments" },
    { label: "Active providers", value: String(m.activeProviders), delta: LIVE ? "verified" : `+${12 + Math.max(0, m.newProviders)}`, icon: "shield", bg: "#E6F6F4", fg: "#00A896", href: "/admin/providers?tab=verified" },
    { label: "Pending verifications", value: String(m.queue.counts.providers), delta: `${m.queue.counts.providers} new`, icon: "shieldClock", bg: "#FDECEC", fg: "#D13438", href: "/admin/providers?tab=pending" },
  ];

  const pending = [
    ...(db.application?.status === "submitted" ? [{ name: db.application.name, avatar: undefined as string | undefined, area: db.application.areas[0] ?? "Lagos", docs: 2, href: "/admin/providers" }] : []),
    ...db.admin.providers.filter((p) => p.status === "pending").map((p) => ({ name: p.name, avatar: p.avatar, area: p.areas[0], docs: p.documents.length, href: `/admin/providers?review=${encodeURIComponent(p.name)}` })),
  ];
  const recent = [...db.bookings]
    .sort((a, b) => (b.events.at(-1)?.at ?? "").localeCompare(a.events.at(-1)?.at ?? ""))
    .filter((b) => {
      const c = customerOf(db, b);
      return matches(q, b.id, b.ref ?? "", c.name, getProvider(b.providerId).name, b.title, b.area);
    })
    .slice(0, 6);

  return (
    <>
      <AdminHead title={`${greet}, ${name.split(" ")[0]}`} sub={`Here is what is happening on Alihome in ${db.settings.states.filter((s) => s.live).map((s) => s.name).join(", ") || "Nigeria"} today.`}>
        <button
          type="button"
          className="sbtn o"
          style={{ height: 40, padding: "0 16px", fontSize: 13 }}
          onClick={() => downloadCsv("alihome-report.csv", [["Metric", "Value", "Change"], ...stats.map((x) => [x.label, x.value, x.delta]), [], ["Period", "Bookings"], ...series.labels.map((l, i) => [l, series.values[i]])])}
        >
          <Ic n="download" s={16} c="#0B1F3A" />
          Export report
        </button>
      </AdminHead>
      {ov?.refunds.length ? (
        <Link href="/admin/payments" className="note" style={{ background: "#FDECEC", color: "#8A1F22", alignItems: "center" }}>
          <Ic n="alert" s={18} c="#D13438" />
          <span style={{ flex: 1 }}><b>{ov.refunds.length} refund{ov.refunds.length > 1 ? "s" : ""} failed.</b> {ov.refunds.length > 1 ? "These customers haven't" : "This customer hasn't"} got the money back yet.</span>
          <b>Fix now →</b>
        </Link>
      ) : null}
      {ov?.stuck?.length ? (
        <div className="note" style={{ alignItems: "center", flexWrap: "wrap" }}>
          <Ic n="clock" s={18} c="#C98A00" />
          <span><b>{ov.stuck.length} job{ov.stuck.length > 1 ? "s" : ""} started long ago and never finished.</b> The customer&apos;s money is still held. Ask both sides what happened:</span>
          {ov.stuck.slice(0, 6).map((b) => <Link key={b.id} href={`/admin/bookings?id=${b.id}`} style={{ fontWeight: 700, textDecoration: "underline" }}>{b.ref}</Link>)}
        </div>
      ) : null}
      <div style={{ display: "flex", gap: 16 }}>
        {stats.map((x) => (
          <Link key={x.label} href={x.href} className="stat shadow">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="l">{x.label}</span>
              <div className="ibox" style={{ width: 36, height: 36, borderRadius: 12, background: x.bg }}><Ic n={x.icon} s={18} c={x.fg} /></div>
            </div>
            <div className="v">{ready ? x.value : "–"}</div>
            <div className="small"><b style={{ color: "#00877A" }}>{x.delta}</b>{x.delta.endsWith("%") ? " vs last month" : ""}</div>
          </Link>
        ))}
      </div>
      <div style={{ display: "flex", gap: 16 }}>
        <section className="panel shadow" style={{ flex: 2, display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="chart-h">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 id="chart-h">Bookings per {range === "Year" ? "month" : range === "Month" ? "week" : "day"}</h3>
            <div className="seg" style={{ width: 220, padding: 3 }} role="tablist" aria-label="Range">
              {(["Week", "Month", "Year"] as const).map((r) => (
                <div key={r} role="tab" tabIndex={0} aria-selected={range === r} className={range === r ? "a" : ""} style={{ height: 30 }} onClick={() => setRange(r)} onKeyDown={(e) => e.key === "Enter" && setRange(r)}>{r}</div>
              ))}
            </div>
          </div>
          <div style={{ height: 230, display: "flex", gap: 8, alignItems: "flex-end", paddingTop: 10 }} role="img" aria-label={`Bookings chart: ${series.labels.map((l, i) => `${l} ${series.values[i]}`).join(", ")}`}>
            {series.labels.map((l, i) => {
              const lastBar = i === series.labels.length - 1;
              return (
                <div key={l} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, height: "100%", justifyContent: "flex-end" }} title={`${l}: ${series.values[i]} bookings`}>
                  <span className="small" style={{ fontSize: 10, opacity: lastBar ? 1 : 0.7 }}>{series.values[i]}</span>
                  <div style={{ width: 28, height: Math.max(4, Math.round((series.values[i] / max) * 170)), borderRadius: 8, background: lastBar ? "linear-gradient(180deg,#16C6B0,#00877A)" : "#D7EFEC", transition: "height .3s ease" }} />
                  <span className="small">{l}</span>
                </div>
              );
            })}
          </div>
        </section>
        <section className="panel shadow" style={{ flex: 1 }} aria-labelledby="pv-h">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <h3 id="pv-h">Pending verifications</h3>
            <Link href="/admin/providers?tab=pending" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>View all</Link>
          </div>
          {pending.length === 0 ? <p className="small" style={{ padding: "16px 0" }}>No providers waiting for review.</p> : null}
          {pending.slice(0, 3).map((p) => (
            <div key={p.name} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: "1px solid #EEF2F6" }}>
              <Who name={p.name} src={p.avatar} size={36} />
              <div style={{ flex: 1 }}>
                <b style={{ font: "600 13px/18px Plus Jakarta Sans" }}>{p.name}</b>
                <div className="small">{p.area} · {p.docs} doc{p.docs > 1 ? "s" : ""}</div>
              </div>
              <Link href={p.href} className="sbtn s">Review</Link>
            </div>
          ))}
          <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
            <Link href="/admin/complaints" className="card" style={{ flex: 1, background: "#FDECEC", padding: 12 }}>
              <b style={{ font: "800 20px/26px Plus Jakarta Sans", color: "#D13438" }}>{m.queue.counts.complaints}</b>
              <div className="small">Open complaints</div>
            </Link>
            <Link href="/admin/payments#withdrawals" className="card" style={{ flex: 1, background: "#FFF4D6", padding: 12 }}>
              <b style={{ font: "800 20px/26px Plus Jakarta Sans", color: "#A86F00" }}>{m.queue.counts.withdrawals}</b>
              <div className="small">Withdrawals to approve</div>
            </Link>
          </div>
        </section>
      </div>
      <section className="panel shadow" aria-labelledby="rb-h">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h3 id="rb-h">Recent bookings</h3>
          <Link href="/admin/bookings" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>View all bookings</Link>
        </div>
        <table>
          <thead>
            <tr><th>Booking</th><th>Customer</th><th>Provider</th><th>Service</th><th>Area</th><th>Quote</th><th>Status</th><th>Updated</th></tr>
          </thead>
          <tbody>
            {recent.map((b) => {
              const c = customerOf(db, b);
              const st = CUSTOMER_STATUS[b.status];
              return (
                <tr key={b.id}>
                  <td><b><Link href={`/admin/bookings?id=${b.id}`}>{b.ref ?? b.id}</Link></b></td>
                  <td><div className="who"><Who name={c.name} src={c.avatar} /><div><b>{c.name}</b></div></div></td>
                  <td>{getProvider(b.providerId).name}</td>
                  <td>{b.title}</td>
                  <td>{b.area}</td>
                  <td><b>{b.quotation ? naira(b.quotation.amount) : "—"}</b></td>
                  <td><span className={`badge ${st.badge}`}><i />{st.label}</span></td>
                  <td className="small">{fmtAgo(b.events.at(-1)?.at ?? b.date)}</td>
                </tr>
              );
            })}
            {recent.length === 0 ? <tr><td colSpan={8} className="p">No bookings match “{q}”.</td></tr> : null}
          </tbody>
        </table>
      </section>
      {db.admin.log.length ? (
        <section className="panel shadow" aria-labelledby="log-h">
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
            <h3 id="log-h">Activity log</h3>
            <Link href="/admin/team#log" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>View all</Link>
          </div>
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
            {db.admin.log.slice(0, 6).map((l, i) => (
              <li key={i} className="kv" style={{ fontSize: 13 }}><span style={{ color: "#0B1F3A" }}>{l.text}</span><span className="small">{fmtAgo(l.at)}</span></li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
