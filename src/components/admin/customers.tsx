"use client";

import { useMemo, useState } from "react";
import { Ic } from "@/components/design/ic";
import { AdminHead, Who, downloadCsv, matches, useAdminSearch } from "@/components/admin/admin-shell";
import { naira, netPaid } from "@/lib/data/view";
import { useAdminActions, useAdminDb, useAdminReady } from "@/lib/admin-store";

type Sort = "spend" | "bookings" | "name";

/** Admin customers: accounts with live booking counts and spend, plus block / unblock. */
export function AdminCustomers() {
  const global = useAdminSearch();
  const db = useAdminDb();
  const ready = useAdminReady();
  const { setCustomerBlocked, toast } = useAdminActions();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("spend");
  const [confirm, setConfirm] = useState<string | null>(null);

  const all = useMemo(
    () =>
      db.customers.map((c) => {
        const mine = db.bookings.filter((b) => b.customerId === c.id);
        return {
          ...c,
          bookings: mine.length,
          active: mine.filter((b) => !["completed", "cancelled", "declined"].includes(b.status)).length,
          spend: mine.reduce((s, b) => s + netPaid(b.payment), 0),
          complaints: db.complaints.filter((x) => mine.some((b) => b.id === x.bookingId)).length,
          blocked: db.admin.blocked.includes(c.id),
        };
      }),
    [db],
  );
  const rows = all
    .filter((c) => matches(q || global, c.name, c.area, c.email, c.phone))
    .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : sort === "bookings" ? b.bookings - a.bookings : b.spend - a.spend));
  const target = all.find((c) => c.id === confirm);

  return (
    <>
      <AdminHead title="Customers" sub={`${all.length} accounts · ${all.filter((c) => c.blocked).length} blocked`}>
        <button type="button" className="sbtn o" style={{ height: 40, padding: "0 16px", fontSize: 13 }} onClick={() => downloadCsv("alihome-customers.csv", [["Name", "State", "Area", "Phone", "Email", "Since", "Bookings", "Paid", "Blocked"], ...all.map((c) => [c.name, c.state, c.area, c.phone, c.email, c.since.slice(0, 10), c.bookings, c.spend, c.blocked ? "yes" : "no"])])}>
          <Ic n="download" s={16} c="#0B1F3A" />
          Export
        </button>
      </AdminHead>
      <section className="panel shadow" style={{ display: "flex", flexDirection: "column", gap: 14 }} aria-label="Customers">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", gap: 8 }} role="tablist" aria-label="Sort by">
            {(["spend", "bookings", "name"] as const).map((s) => (
              <button key={s} type="button" role="tab" aria-selected={sort === s} className={`fchip ${sort === s ? "a" : ""}`} style={{ height: 34 }} onClick={() => setSort(s)}>
                {s === "spend" ? "Top spend" : s === "bookings" ? "Most bookings" : "Name A–Z"}
              </button>
            ))}
          </div>
          <label className="tsearch" style={{ width: 260, height: 38 }}>
            <Ic n="search" s={16} c="#98A4B5" />
            <span className="sr-only">Search customers</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customers" style={{ color: "#0B1F3A" }} />
          </label>
        </div>
        <table>
          <thead>
            <tr><th>Customer</th><th>Area</th><th>Phone</th><th>Since</th><th>Bookings</th><th>Total paid</th><th>Status</th><th>Action</th></tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} style={{ opacity: c.blocked ? 0.6 : 1 }}>
                <td>
                  <div className="who">
                    <Who name={c.name} src={c.avatar} />
                    <div><b>{c.name}</b><div className="small">{c.email}</div></div>
                  </div>
                </td>
                <td>{c.area}<div className="small">{c.state}</div></td>
                <td>{c.phone}</td>
                <td>{ready ? new Date(c.since).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : ""}</td>
                <td><b>{c.bookings}</b>{c.active ? <div className="small">{c.active} active</div> : null}</td>
                <td><b>{naira(c.spend)}</b></td>
                <td>
                  {c.blocked ? <span className="badge b-red"><i />Blocked</span> : c.complaints ? <span className="badge b-amber"><i />{c.complaints} complaint{c.complaints > 1 ? "s" : ""}</span> : <span className="badge b-teal"><i />Active</span>}
                </td>
                <td>
                  <button type="button" className={`sbtn ${c.blocked ? "s" : "d"}`} onClick={() => (c.blocked ? void setCustomerBlocked(c.id, false).then((ok) => ok && toast(`${c.name} can book again`)) : setConfirm(c.id))}>
                    {c.blocked ? "Unblock" : "Block"}
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? <tr><td colSpan={8} className="p">No customer matches that search.</td></tr> : null}
          </tbody>
        </table>
      </section>
      {target ? (
        <div className="scrim fade-in" role="presentation" style={{ position: "fixed", inset: 0, background: "rgba(11,31,58,.45)", display: "grid", placeItems: "center", zIndex: 50 }} onClick={() => setConfirm(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="blk-h" className="wcard" style={{ width: 420, padding: 24, display: "flex", flexDirection: "column", gap: 12 }} onClick={(e) => e.stopPropagation()}>
            <h3 id="blk-h" style={{ font: "700 18px/24px Plus Jakarta Sans" }}>Block {target.name}?</h3>
            <p className="small" style={{ fontSize: 13, lineHeight: "20px", whiteSpace: "normal" }}>
              They won&apos;t be able to send new quote requests. Existing bookings ({target.active} active) continue so providers still get paid.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button type="button" className="btn o" style={{ height: 42 }} onClick={() => setConfirm(null)}>Cancel</button>
              <button type="button" className="btn p" style={{ height: 42, background: "#D13438" }} onClick={() => { void setCustomerBlocked(target.id, true).then((ok) => ok && toast(`${target.name} is blocked from new requests`)); setConfirm(null); }}>Block customer</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
