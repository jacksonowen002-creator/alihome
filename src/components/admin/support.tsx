"use client";

import Link from "next/link";
import { useState } from "react";
import { AdminHead, Who, matches, useAdminSearch } from "@/components/admin/admin-shell";
import { useAdminDb } from "@/lib/admin-store";
import { useDeskTickets, useFlagged } from "@/lib/admin-desk";
import { fmtAgo } from "@/lib/data/view";
import { useStore } from "@/lib/store";

const FROM = { customer: ["Customer", "b-teal"], provider: ["Provider", "b-navy"], visitor: ["Visitor", "b-gray"] } as const;

/** Messages to the team from customers, providers and visitors. Visitors get the answer by email. */
export function AdminSupport() {
  const q = useAdminSearch();
  const { tickets, update } = useDeskTickets();
  const { toast } = useStore();
  const [tab, setTab] = useState<"open" | "closed">("open");
  const [sel, setSel] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const all = tickets ?? [];
  const rows = all.filter((t) => t.open === (tab === "open")).filter((t) => matches(q, t.ref, t.name, t.email ?? "", t.topic, t.messages[0]?.text));
  const cur = rows.find((t) => t.id === sel) ?? rows[0];
  const send = async (input: { text?: string; open?: boolean }, said: string) => {
    if (!cur) return;
    setBusy(true);
    const ok = await update(cur.id, input);
    setBusy(false);
    if (!ok) return;
    setText("");
    toast(said);
  };
  return (
    <>
      <AdminHead title="Support" sub="Questions to the Alihome team. Problems with one booking are under Complaints.">
        <div className="seg" style={{ padding: 3 }} role="tablist" aria-label="Support messages">
          {(["open", "closed"] as const).map((k) => (
            <div key={k} role="tab" tabIndex={0} aria-selected={tab === k} className={tab === k ? "a" : ""} style={{ height: 34, padding: "0 14px" }} onClick={() => { setTab(k); setSel(null); setText(""); }} onKeyDown={(e) => e.key === "Enter" && setTab(k)}>{k === "open" ? "Open" : "Closed"} ({all.filter((t) => t.open === (k === "open")).length})</div>
          ))}
        </div>
      </AdminHead>
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <section className="panel shadow" style={{ width: 400, flex: "none", padding: 8 }} aria-label="Messages">
          {rows.map((t) => (
            <button key={t.id} type="button" onClick={() => { setSel(t.id); setText(""); }} aria-current={t.id === cur?.id ? "true" : undefined} style={{ width: "100%", textAlign: "left", padding: 12, borderRadius: 12, background: t.id === cur?.id ? "#E6F6F4" : undefined, display: "flex", gap: 10 }}>
              <Who name={t.name} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "flex", justifyContent: "space-between" }}><b style={{ font: "600 13px/18px Plus Jakarta Sans" }}>{t.name}</b><span className="small">{fmtAgo(t.updatedAt)}</span></span>
                <span className="small" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.topic} · {t.messages.at(-1)?.text}</span>
              </span>
            </button>
          ))}
          {!rows.length ? <p className="p" style={{ padding: 16 }}>{tickets ? "No messages here." : "Loading…"}</p> : null}
        </section>
        {cur ? (
          <section className="panel shadow" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }} aria-label={cur.ref}>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <div style={{ flex: 1 }}><h3>{cur.topic}</h3><div className="small">{cur.ref} · {cur.name}{cur.email ? ` · ${cur.email}` : ""}</div></div>
              <span className={`badge ${FROM[cur.from][1]}`}>{FROM[cur.from][0]}</span>
              <button type="button" className="sbtn o" disabled={busy} onClick={() => void send({ open: !cur.open }, cur.open ? "Closed" : "Opened again")}>{cur.open ? "Close" : "Open again"}</button>
            </div>
            <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
              {cur.messages.map((m, i) => (
                <li key={i} style={{ background: m.from === "admin" ? "#E6F6F4" : "#F7F9FB", borderRadius: 12, padding: "10px 14px", marginLeft: m.from === "admin" ? 60 : 0, marginRight: m.from === "admin" ? 0 : 60 }}>
                  <div className="small"><b>{m.name}</b> · {fmtAgo(m.at)}</div>
                  <p style={{ font: "400 14px/21px Plus Jakarta Sans", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.text}</p>
                </li>
              ))}
            </ul>
            <form onSubmit={(e) => { e.preventDefault(); if (text.trim().length < 2) return toast("Write an answer first"); void send({ text: text.trim() }, cur.from === "visitor" ? "Sent by email" : "Answer sent"); }} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <label className="sr-only" htmlFor="tk-text">Answer</label>
              <textarea id="tk-text" className="ta" style={{ height: 96, width: "100%", resize: "none", outline: "none" }} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Answer ${cur.name.split(" ")[0]}…`} maxLength={2000} />
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button type="button" className="sbtn o" style={{ height: 40 }} disabled={busy || text.trim().length < 2} onClick={() => void send({ text: text.trim(), open: false }, "Sent and closed")}>Send and close</button>
                <button type="submit" className="sbtn p" style={{ height: 40 }} disabled={busy || text.trim().length < 2}>Send</button>
              </div>
            </form>
          </section>
        ) : null}
      </div>
    </>
  );
}

/** Chat messages with a phone number, account number or a request to pay outside Alihome. */
export function AdminFlagged() {
  const q = useAdminSearch();
  const list = useFlagged();
  const db = useAdminDb();
  const rows = (list ?? []).filter((m) => matches(q, m.senderName, m.text));
  return (
    <>
      <AdminHead title="Flagged messages" sub="Chat messages that share contact or bank details, or ask to pay outside Alihome. They are delivered; this list helps you spot repeat offenders." />
      <section className="panel shadow" aria-label="Flagged messages">
        <table>
          <thead><tr><th>From</th><th>Message</th><th>When</th><th>Latest booking</th></tr></thead>
          <tbody>
            {rows.map((m) => {
              const b = db.bookings.find((x) => x.customerId === m.customerId && x.providerId === m.providerId);
              return (
                <tr key={m.id}>
                  <td><b>{m.senderName}</b><div className="small">{m.from === "provider" ? "Provider" : "Customer"}</div></td>
                  <td style={{ overflowWrap: "anywhere" }}>{m.text}</td>
                  <td className="small">{fmtAgo(m.at)}</td>
                  <td>{b ? <Link href={`/admin/bookings?id=${b.id}`} style={{ color: "#00877A", fontWeight: 600 }}>{b.ref ?? b.id}</Link> : "—"}</td>
                </tr>
              );
            })}
            {!rows.length ? <tr><td colSpan={4} className="p">{list ? "No flagged messages." : "Loading…"}</td></tr> : null}
          </tbody>
        </table>
      </section>
    </>
  );
}
