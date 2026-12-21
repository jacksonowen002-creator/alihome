"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Ic } from "@/components/design/ic";
import { loadBookingMessages } from "@/lib/api/admin";
import { useAdminDb } from "@/lib/admin-store";
import { getProvider } from "@/lib/catalog";
import { inspect } from "@/lib/contact";
import type { Booking, Complaint, Message } from "@/lib/data/types";
import { CUSTOMER_STATUS, PAYMENT_STATUS, customerOf, fmtDayTime, naira, threadId } from "@/lib/data/view";
import { LIVE } from "@/lib/mode";
import { ASK_TO_CONFIRM, ASK_TO_PAY, OFF_PLATFORM_REASON } from "@/lib/policy";

const MARK: Record<string, string> = { phone: "Phone number", email: "Email", bank: "Bank account", pay_outside: "Paying outside Alihome", other_app: "Another app", link: "Link" };
const marksOf = (m: Message) => (m.kind === "text" && m.text && m.text !== ASK_TO_PAY && m.text !== ASK_TO_CONFIRM ? inspect(m.text) : []);

/** The conversation between a booking's customer and provider, read-only. Messages that break the rules are marked. */
export function CaseChat({ b }: { b: Booking }) {
  const db = useAdminDb();
  const [live, setLive] = useState<Message[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const box = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!LIVE) return;
    let alive = true;
    setLive(null);
    setFailed(false);
    loadBookingMessages(b.id).then((m) => alive && setLive(m), () => alive && setFailed(true));
    return () => void (alive = false);
  }, [b.id, attempt]);
  const messages = LIVE ? live : db.messages.filter((m) => m.threadId === threadId(b.customerId, b.providerId));
  const ready = messages !== null;
  // Starts at the first marked message, or at the newest.
  useEffect(() => {
    const el = box.current;
    if (!ready || !el) return;
    const first = el.querySelector<HTMLElement>("[data-marked]");
    el.scrollTop = first ? first.offsetTop - el.offsetTop - 30 : el.scrollHeight;
  }, [ready]);
  if (failed) return <p className="small" role="alert">Couldn&apos;t load the chat. <button type="button" style={{ color: "#00877A", fontWeight: 600 }} onClick={() => setAttempt((n) => n + 1)}>Try again</button></p>;
  if (!messages) return <p className="small" role="status">Loading the chat…</p>;
  if (!messages.length) return <p className="small">They haven&apos;t written to each other in Alihome.</p>;
  const names = { customer: customerOf(db, b).name, provider: getProvider(b.providerId).name };
  const marked = messages.filter((m) => marksOf(m).length).length;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <p className="small" style={{ color: marked ? "#B42318" : undefined, fontWeight: marked ? 600 : undefined }}>{marked ? `${marked} message${marked > 1 ? "s" : ""} with contact details or paying outside, marked below` : "No contact details or outside payment found. Read it to be sure."}</p>
      <ul ref={box} tabIndex={0} aria-label="Chat (read-only)" style={{ listStyle: "none", background: "#F7F9FB", borderRadius: 14, padding: 12, maxHeight: 340, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
        {messages.map((m) => {
          const marks = marksOf(m);
          const right = m.from === "provider";
          return (
            <li key={m.id} data-marked={marks.length ? "" : undefined} style={{ flex: "none", alignSelf: right ? "flex-end" : "flex-start", maxWidth: "88%", display: "flex", flexDirection: "column", gap: 4, padding: "8px 12px", borderRadius: 12, background: marks.length ? "#FFF4D6" : right ? "#E6F6F4" : "#fff", boxShadow: marks.length ? "inset 0 0 0 1px #F0C24B" : undefined }}>
              <span className="small" style={{ fontSize: 11, whiteSpace: "normal" }}><b>{names[m.from]}</b> · {fmtDayTime(m.at)}</span>
              {m.kind === "image" && m.src ? <a href={m.src} target="_blank" rel="noreferrer" className="thumb" aria-label={`Open photo from ${names[m.from]}`} style={{ width: 140, height: 100, borderRadius: 10, backgroundImage: `url(${m.src})` }} /> : null}
              {m.kind === "quote" ? <span style={{ font: "600 13px/18px Plus Jakarta Sans" }}>Official quotation</span> : m.text ? <span style={{ font: "400 13px/18px Plus Jakarta Sans", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.text}</span> : null}
              {marks.length ? <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{marks.map((r) => <span key={r} className={`badge ${r === "bank" || r === "pay_outside" ? "b-red" : "b-amber"}`}>{MARK[r]}</span>)}</span> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** What settles each kind of complaint. */
const CHECK: Record<string, string> = {
  [OFF_PLATFORM_REASON]: "Look in the chat for a bank account, a phone number or a request for cash. If it's there, warn or suspend the provider. If not, ask the customer for a screenshot: they may have talked by phone.",
  "Provider did not show up": "See below if the job was ever started, and in the chat if they agreed another time.",
  "Work was incomplete or poor": "Compare the customer's photos with what the quotation and the chat promised.",
  "Damage to property": "Compare the photos with the chat, and ask the provider for their side.",
};

const EVENT: Partial<Record<Booking["events"][number]["type"], string>> = { requested: "Request sent", quoted: "Quotation sent", accepted: "Quotation accepted", paid: "Paid in Alihome", on_the_way: "Provider on the way", started: "Job started", provider_done: "Provider marked it done", confirmed: "Customer confirmed", released: "Payment released", refunded: "Refunded", disputed: "Dispute opened", fix_agreed: "Fix agreed", reschedule: "New date", cancelled: "Cancelled", declined: "Declined", reviewed: "Review left" };

/** The evidence behind a complaint: money, what happened and when, earlier complaints and the chat. Mount with key={complaint.id}. */
export function CaseFile({ c, b }: { c: Complaint; b: Booking }) {
  const db = useAdminDb();
  const [chat, setChat] = useState(false);
  const others = db.complaints.filter((x) => x.id !== c.id).map((x) => ({ x, on: db.bookings.find((y) => y.id === x.bookingId) }));
  const onProvider = others.filter((o) => o.on?.providerId === b.providerId);
  const outside = onProvider.filter((o) => o.x.reason === OFF_PLATFORM_REASON).length;
  const byCustomer = others.filter((o) => o.on?.customerId === b.customerId).length;
  const jobs = db.bookings.filter((x) => x.providerId === b.providerId && x.status === "completed").length;
  const row = { fontSize: 13 };
  return (
    <section aria-labelledby="ev-h" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <h4 id="ev-h" className="lbl" style={{ margin: 0 }}>Evidence</h4>
      {CHECK[c.reason] ? <div className="note t"><Ic n="info" s={18} c="#00A896" /><span>{CHECK[c.reason]}</span></div> : null}
      <div className="kv" style={row}><span>Job</span><span className={`badge ${CUSTOMER_STATUS[b.status].badge}`}><i />{CUSTOMER_STATUS[b.status].label}</span></div>
      <div className="kv" style={row}><span>Money</span>{b.payment ? <span className={`badge ${PAYMENT_STATUS[b.payment.status].badge}`}><i />{naira(b.payment.amount)} · {PAYMENT_STATUS[b.payment.status].label}</span> : <b>Nothing paid in Alihome</b>}</div>
      <div className="kv" style={row}><span>Provider</span><b style={{ textAlign: "right" }}>{jobs} job{jobs === 1 ? "" : "s"} done · {onProvider.length ? `${onProvider.length} other complaint${onProvider.length > 1 ? "s" : ""}${outside ? ` (${outside} about paying outside)` : ""}` : "no other complaints"}</b></div>
      <div className="kv" style={row}><span>Customer</span><b style={{ textAlign: "right" }}>{byCustomer ? `${byCustomer} other complaint${byCustomer > 1 ? "s" : ""} sent` : "First complaint"}</b></div>
      <details>
        <summary className="small" style={{ cursor: "pointer", fontWeight: 600, color: "#00877A" }}>What happened and when</summary>
        <ol style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
          {b.events.map((e, i) => <li key={i} className="kv" style={{ fontSize: 12 }}><span>{EVENT[e.type] ?? e.type}</span><b>{fmtDayTime(e.at)}</b></li>)}
          <li className="kv" style={{ fontSize: 12 }}><span style={{ color: "#B42318" }}>Complaint sent</span><b>{fmtDayTime(c.at)}</b></li>
        </ol>
      </details>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className={`btn ${chat ? "o" : "p"}`} style={{ flex: 1, height: 42 }} aria-expanded={chat} onClick={() => setChat((v) => !v)}><Ic n="chat" s={18} c={chat ? "#0B1F3A" : "#FFFFFF"} />{chat ? "Hide the chat" : "Read their chat"}</button>
        <Link href={`/admin/bookings?id=${b.id}`} className="btn o" style={{ flex: 1, height: 42 }}>Open booking</Link>
      </div>
      {chat ? <CaseChat b={b} /> : null}
    </section>
  );
}
