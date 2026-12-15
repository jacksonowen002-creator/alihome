"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Ic } from "@/components/design/ic";
import { AdminHead, Who, downloadCsv, matches, useAdminSearch } from "@/components/admin/admin-shell";
import { getProvider } from "@/lib/catalog";
import type { Booking, BookingStatus, Message } from "@/lib/data/types";
import { CUSTOMER_STATUS, PAYMENT_STATUS, autoReleaseAt, customerOf, fmtClock, fmtDay, fmtShort, fmtTime, naira, openDispute, providerNet, threadId, timeline } from "@/lib/data/view";
import { useAdminActions, useAdminDb } from "@/lib/admin-store";
import { loadBookingMessages } from "@/lib/api/admin";
import { LIVE } from "@/lib/mode";

const FILTERS: { id: "all" | BookingStatus | "dead"; label: string }[] = [
  { id: "all", label: "All statuses" },
  { id: "requested", label: "Quote pending" },
  { id: "quoted", label: "Quote sent" },
  { id: "awaiting_payment", label: "Awaiting payment" },
  { id: "scheduled", label: "Scheduled" },
  { id: "in_progress", label: "In progress" },
  { id: "disputed", label: "Disputed" },
  { id: "completed", label: "Completed" },
  { id: "dead", label: "Cancelled / declined" },
];

const QUOTE_BADGE = { pending: ["Sent", "b-amber"], accepted: ["Accepted", "b-teal"], declined: ["Declined", "b-red"] } as const;

/** Admin bookings & quotations (frame A03) on the shared bookings. */
export function AdminBookings() {
  const params = useSearchParams();
  const q = useAdminSearch();
  const db = useAdminDb();
  const { cancelBooking, release, toast } = useAdminActions();
  const [liveMsgs, setLiveMsgs] = useState<Message[]>([]);
  const quotesView = params.get("view") === "quotes";
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [sel, setSel] = useState<string | null>(params.get("id"));
  const [chat, setChat] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [releasing, setReleasing] = useState(false);
  useEffect(() => { setChat(false); setReleasing(false); }, [sel]);

  const cust = (b: Booking) => customerOf(db, b);
  const rows = [...db.bookings]
    .filter((b) => (quotesView ? Boolean(b.quotation) : true))
    .filter((b) => filter === "all" || (filter === "dead" ? b.status === "cancelled" || b.status === "declined" : b.status === filter))
    .filter((b) => matches(q, b.id, b.quotation?.ref, cust(b).name, getProvider(b.providerId).name, b.title, b.area))
    .sort((a, b) => (quotesView ? (b.quotation?.sentAt ?? "").localeCompare(a.quotation?.sentAt ?? "") : (b.events.at(-1)?.at ?? "").localeCompare(a.events.at(-1)?.at ?? "")));
  const cur = rows.find((r) => r.id === sel) ?? rows[0];
  const dead = cur ? cur.status === "cancelled" || cur.status === "declined" : false;
  const messages = LIVE ? liveMsgs : cur ? db.messages.filter((m) => m.threadId === threadId(cur.customerId, cur.providerId)) : [];
  const curId = cur?.id;
  // Live mode: the conversation is loaded when the admin opens it.
  useEffect(() => {
    if (!LIVE || !chat || !curId) return;
    let alive = true;
    setLiveMsgs([]);
    loadBookingMessages(curId).then((m) => alive && setLiveMsgs(m), () => alive && toast("Couldn't load the chat. Try again."));
    return () => {
      alive = false;
    };
  }, [chat, curId, toast]);
  const label = (b: Booking) => b.ref ?? b.id;

  return (
    <>
      <AdminHead title={quotesView ? "Quotations" : "Bookings & quotations"} sub={quotesView ? "Every official quotation sent by providers, and what customers decided." : "Every request, official quotation and booking status in one place."}>
        <button
          type="button"
          className="sbtn o"
          style={{ height: 40, padding: "0 16px", fontSize: 13 }}
          onClick={() => downloadCsv(quotesView ? "alihome-quotations.csv" : "alihome-bookings.csv", [["Booking", "Quote", "Customer", "Provider", "Service", "Area", "Date", "Amount", "Quote status", "Status"], ...rows.map((b) => [label(b), b.quotation?.ref ?? "", cust(b).name, getProvider(b.providerId).name, b.title, b.area, b.date.slice(0, 10), b.quotation?.amount ?? "", b.quotation?.status ?? "", CUSTOMER_STATUS[b.status].label])])}
        >
          <Ic n="download" s={16} c="#0B1F3A" />
          Export CSV
        </button>
      </AdminHead>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} role="tablist" aria-label="Filter by status">
        {FILTERS.map((f) => {
          const n = db.bookings.filter((b) => (quotesView ? Boolean(b.quotation) : true) && (f.id === "all" || (f.id === "dead" ? b.status === "cancelled" || b.status === "declined" : b.status === f.id))).length;
          return (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={`fchip ${filter === f.id ? "a" : ""}`} style={{ height: 34 }} onClick={() => setFilter(f.id)}>
              {f.label} <span style={{ opacity: 0.6 }}>{n}</span>
            </button>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 16, flex: 1, minHeight: 0 }}>
        <section className="panel shadow" style={{ flex: 1, minWidth: 0 }} aria-label="Bookings">
          <table className="tight">
            <thead><tr><th>Booking / quote</th><th>Customer</th><th>Provider</th><th>Service</th><th>Quote</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((b) => {
                const st = CUSTOMER_STATUS[b.status];
                const qb = b.quotation ? QUOTE_BADGE[b.quotation.status] : null;
                return (
                  <tr key={b.id} style={{ background: b.id === cur?.id ? "#F2FBFA" : undefined, cursor: "pointer" }} onClick={() => setSel(b.id)} aria-selected={b.id === cur?.id}>
                    <td><b>{b.ref ?? b.id}</b><div className="small">{b.quotation?.ref ?? "—"}</div></td>
                    <td><div className="who"><Who name={cust(b).name} src={cust(b).avatar} /><div><b>{cust(b).name}</b></div></div></td>
                    <td>{getProvider(b.providerId).name}</td>
                    <td>{b.title}<div className="small">{b.area} · {fmtShort(b.date)}</div></td>
                    <td><b>{b.quotation ? naira(b.quotation.amount) : "—"}</b><div style={{ marginTop: 4 }}>{qb ? <span className={`badge ${qb[1]}`}>{qb[0]}</span> : <span className="small">—</span>}</div></td>
                    <td><span className={`badge ${st.badge}`}><i />{b.status === "awaiting_payment" ? "Awaiting pay" : st.label}</span></td>
                  </tr>
                );
              })}
              {rows.length === 0 ? <tr><td colSpan={6} className="p">No bookings match.</td></tr> : null}
            </tbody>
          </table>
        </section>
        {cur ? (
          <aside className="panel shadow" style={{ width: 304, flex: "none", display: "flex", flexDirection: "column", gap: 14 }} aria-labelledby="bk-h">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 id="bk-h">{label(cur)}</h3>
              <span className={`badge ${CUSTOMER_STATUS[cur.status].badge}`}><i />{CUSTOMER_STATUS[cur.status].label}</span>
            </div>
            {cur.quotation ? (
              <div className="qcard">
                <div className="qh">
                  <div className="ibox" style={{ width: 34, height: 34, borderRadius: 10, background: "rgba(255,255,255,.12)" }}><Ic n="quote" s={18} c="#FFFFFF" /></div>
                  <div style={{ flex: 1 }}><b>Official quotation</b><br /><span>{cur.quotation.ref} · {QUOTE_BADGE[cur.quotation.status][0]}</span></div>
                </div>
                <div className="qb">
                  <div className="amt">{naira(cur.quotation.amount)}</div>
                  <div className="kv" style={{ fontSize: 12 }}><span>Commission 10%</span><b>{naira(cur.payment ? cur.payment.commission : cur.quotation.amount * 0.1)}</b></div>
                  <div className="kv" style={{ fontSize: 12 }}><span>Provider 90%</span><b>{naira(cur.payment ? providerNet(cur.payment) : cur.quotation.amount * 0.9)}</b></div>
                  {cur.payment ? <div className="kv" style={{ fontSize: 12 }}><span>Paystack</span><b>{cur.payment.ref}</b></div> : null}
                  {cur.payment ? <div className="kv" style={{ fontSize: 12 }}><span>Money</span><span className={`badge ${PAYMENT_STATUS[cur.payment.status].badge}`}><i />{PAYMENT_STATUS[cur.payment.status].label}</span></div> : null}
                  {cur.payment?.refunded ? <div className="kv" style={{ fontSize: 12 }}><span>Refunded</span><b>{naira(cur.payment.refunded)}</b></div> : null}
                </div>
              </div>
            ) : null}
            <div className="kv" style={{ fontSize: 13 }}><span>Customer</span><b>{cust(cur).name}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Provider</span><b>{getProvider(cur.providerId).name}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Date</span><b>{fmtDay(cur.date)} · {fmtTime(cur.date)}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Address</span><b style={{ textAlign: "right" }}>{cur.address.line}</b></div>
            {dead ? (
              <div className="note"><Ic n="info" s={18} c="#C98A00" /><span>{cur.status === "cancelled" ? `Cancelled: ${cur.cancelReason ?? "—"}` : "Declined"}</span></div>
            ) : (
              <>
                <span className="lbl" style={{ margin: "2px 0 0" }}>Timeline</span>
                <ol className="tline" style={{ listStyle: "none" }}>
                  {timeline(cur).map((t) => (
                    <li key={t.title} className={`ti ${t.done ? "d" : t.current ? "c" : ""}`}>
                      <div className="dot">{t.done ? <Ic n="check" s={14} c="#FFFFFF" w={2.6} /> : t.current ? <i style={{ width: 10, height: 10, borderRadius: "50%", background: "#00A896" }} /> : null}</div>
                      <div><b style={{ fontSize: 13, color: t.done || t.current ? undefined : "#98A4B5" }}>{t.title}</b><span>{t.sub}</span></div>
                    </li>
                  ))}
                </ol>
              </>
            )}
            {chat ? (
              <div style={{ background: "#F7F9FB", borderRadius: 14, padding: 12, maxHeight: 260, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }} aria-label="Chat (read-only)">
                {messages.length === 0 ? <span className="small">No messages yet.</span> : null}
                {messages.map((m) => (
                  <div key={m.id} style={{ alignSelf: m.from === "customer" ? "flex-end" : "flex-start", maxWidth: "88%" }}>
                    <div className={`bub ${m.from === "customer" ? "out" : "in"}`} style={{ fontSize: 12, padding: "8px 10px" }}>
                      {m.kind === "quote" ? "Official quotation sent" : m.kind === "image" ? "Photo" : m.text}
                    </div>
                    <div className="btime">{fmtClock(m.at)}</div>
                  </div>
                ))}
              </div>
            ) : null}
            {openDispute(db, cur) ? <Link href={`/admin/complaints?id=${openDispute(db, cur)!.id}`} className="btn p" style={{ height: 42 }}>Decide dispute {openDispute(db, cur)!.ref ?? openDispute(db, cur)!.id}</Link> : null}
            {cur.status === "in_progress" && cur.providerDoneAt ? (
              releasing ? (
                <div role="group" aria-label="Release payment" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <p className="small">The customer hasn&apos;t confirmed. It is released automatically on {fmtDay(autoReleaseAt(cur) ?? cur.date)}. Releasing {naira(cur.payment?.amount ?? 0)} now can&apos;t be undone.</p>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" className="btn o" style={{ flex: 1, height: 42 }} onClick={() => setReleasing(false)}>Not yet</button>
                    <button type="button" className="btn p" style={{ flex: 1.4, height: 42 }} onClick={async () => { setReleasing(false); if (await release(cur.id)) toast(`Payment for ${label(cur)} released`); }}>Yes, release</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn p" style={{ height: 42 }} onClick={() => setReleasing(true)}>Release payment</button>
              )
            ) : null}
            <div style={{ display: "flex", gap: 10, marginTop: "auto" }}>
              <button type="button" className="btn o  " style={{ flex: 1, height: 42, padding: "0 12px" }} onClick={() => setChat((v) => !v)}>
                <Ic n="chat" s={18} c="#0B1F3A" />
                {chat ? "Hide chat" : "View chat"}
              </button>
              <button type="button" className="btn d  " style={{ flex: 1, height: 42, padding: "0 12px" }} disabled={!["requested", "quoted", "awaiting_payment", "scheduled"].includes(cur.status)} title={["requested", "quoted", "awaiting_payment", "scheduled"].includes(cur.status) ? undefined : "Only bookings that haven't started can be cancelled"} onClick={() => { setReason(""); setCancelling(true); }}>
                Cancel booking
              </button>
            </div>
          </aside>
        ) : null}
      </div>

      {cancelling && cur ? (
        <>
          <div className="m-scrim" onClick={() => setCancelling(false)} aria-hidden="true" />
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="cx-h"
            className="wcard fade-in"
            style={{ position: "fixed", left: "50%", top: "30%", transform: "translateX(-50%)", width: 440, padding: 28, zIndex: 41, display: "flex", flexDirection: "column", gap: 14 }}
            onSubmit={async (e) => {
              e.preventDefault();
              if (reason.trim().length < 5) return toast("Add a short reason for both parties");
              setCancelling(false);
              if (await cancelBooking(cur.id, reason.trim())) toast(`${label(cur)} cancelled. Customer and provider were notified.`);
            }}
          >
            <h2 id="cx-h" className="h2">Cancel {label(cur)}?</h2>
            <p className="p" style={{ fontSize: 14 }}>The customer and the provider are notified with your reason. {cur.payment ? `${naira(cur.payment.amount)} is refunded to the customer in full. Alihome covers the Paystack fee.` : "Nothing has been charged."}</p>
            <textarea className="ta" autoFocus aria-label="Reason" style={{ height: 80, width: "100%", resize: "none", outline: "none" }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Provider unavailable on the booked date." />
            <div style={{ display: "flex", gap: 10 }}>
              <button type="button" className="btn o" style={{ flex: 1, height: 44 }} onClick={() => setCancelling(false)}>Keep booking</button>
              <button type="submit" className="btn d" style={{ flex: 1, height: 44 }}>Cancel booking</button>
            </div>
          </form>
        </>
      ) : null}
    </>
  );
}
