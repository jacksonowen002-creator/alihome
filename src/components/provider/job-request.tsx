"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ActButton } from "@/components/design/act-button";
import { DeclineButton } from "@/components/design/decline-button";
import { DisputeCard, EvidencePhotos } from "@/components/design/dispute-card";
import { ChatWarning } from "@/components/design/chat-warning";
import { CancelJob, RescheduleCard } from "@/components/design/job-changes";
import { Ic } from "@/components/design/ic";
import { CustAvatar } from "@/components/provider/dashboard";
import { RemindPay } from "@/components/provider/remind-pay";
import { PageHead } from "@/components/provider/provider-shell";
import { LIVE } from "@/lib/mode";
import { COMMISSION, PROVIDER_STATUS, autoReleaseAt, customerOf, jobDate, fmtClock, fmtDay, fmtTime, joinDateTime, naira, threadId } from "@/lib/data/view";
import { PROVIDER_PAY_RULE } from "@/lib/policy";
import { PRO, useActions, useStore } from "@/lib/store";

const VALIDITY = [24, 48, 168];

/** Desktop provider frame 03 — job request and official quotation. */
export function JobRequest() {
  const params = useSearchParams();
  const router = useRouter();
  const { state } = useStore();
  const { sendQuotation, startJob, markDone, sendMessage, toast } = useActions();
  const db = state.db;
  const jobs = db.bookings.filter((b) => b.providerId === PRO);
  const open = jobs.filter((b) => b.status === "requested");
  // A link to one job never opens another one: the provider would quote or decline the wrong request.
  const asked = params.get("id");
  const b = asked ? jobs.find((x) => x.id === asked) : open[0] ?? jobs.find((x) => x.status === "quoted");

  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("09:00");
  const [notes, setNotes] = useState("");
  const [validity, setValidity] = useState(48);
  const [reply, setReply] = useState("");
  const [err, setErr] = useState("");
  const [revising, setRevising] = useState(false);
  useEffect(() => {
    if (!b) return;
    const d = new Date(b.date) > new Date() ? new Date(b.date) : new Date(Date.now() + 864e5);
    setDate(d.toLocaleDateString("en-CA"));
    setTime(`${String(new Date(b.date).getHours()).padStart(2, "0")}:${String(new Date(b.date).getMinutes()).padStart(2, "0")}`);
    // A sent quotation opens with its own figures when it is changed.
    const sent = b.status === "quoted" ? b.quotation : undefined;
    setAmount(sent ? sent.amount.toLocaleString("en-NG") : "");
    setNotes(sent?.notes ?? "");
    setErr("");
    setRevising(false);
  }, [b?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state.hydrated || (asked && !b && LIVE && !state.liveProviders)) return <div style={{ height: 700 }} />;
  if (!b) {
    return (
      <>
        <PageHead title="Job requests" sub="New requests from customers in your areas show up here." />
        <div className="wcard shadow" style={{ padding: 48, textAlign: "center" }}>
          <p className="p">{asked ? "We can't find that job. It may belong to another account." : "No open requests right now."}</p>
          <Link href="/provider/jobs" className="btn s" style={{ marginTop: 12, display: "inline-flex" }}>See my jobs</Link>
        </div>
      </>
    );
  }
  const c = customerOf(db, b);
  const tId = threadId(c.id, PRO);
  const msgs = db.messages.filter((m) => m.threadId === tId && m.kind !== "quote").slice(-4);
  const value = Number(amount.replace(/\D/g, "")) || 0;
  const fee = Math.round(value * COMMISSION);
  const revise = revising && b.status === "quoted";
  const canQuote = b.status === "requested" || revise;
  const st = PROVIDER_STATUS[b.status];

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!b) return;
    if (value < 1000) return setErr("Enter the job amount (at least ₦1,000).");
    if (!date) return setErr("Pick the job date.");
    const [h, m] = time.split(":").map(Number);
    const saved = await sendQuotation(b.id, { amount: value, date: joinDateTime(date, `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`), notes: notes.trim(), validHours: validity });
    if (!saved) return;
    toast(`Quotation of ${naira(value)} sent to ${c.name}`);
    router.push("/provider");
  }

  return (
    <>
      <PageHead title={canQuote ? `Job request ${(b.ref ?? b.id).replace("AH-BK-", "JR-")}` : (b.ref ?? b.id)} sub={canQuote ? "Review the customer request and send an official quotation." : `${b.title} for ${c.name}`}>
        {open.length > 1 ? (
          <div style={{ display: "flex", gap: 8 }}>
            {open.map((o) => (
              <Link key={o.id} href={`/provider/requests?id=${o.id}`} className={`fchip ${o.id === b.id ? "a" : ""}`} style={{ height: 34 }}>{customerOf(db, o).name.split(" ")[0]}</Link>
            ))}
          </div>
        ) : null}
      </PageHead>
      <div style={{ display: "flex", gap: 24, alignItems: "flex-start" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
          <section className="wcard shadow" style={{ display: "flex", flexDirection: "column", gap: 14 }} aria-label="Request">
            <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
              <CustAvatar src={c.avatar} name={c.name} size={52} />
              <div style={{ flex: 1 }}>
                <b style={{ font: "700 16px/22px Plus Jakarta Sans" }}>{c.name}</b>
                <div className="small" style={{ fontSize: 13 }}>{b.title} · {b.address.line}</div>
              </div>
              <span className={`badge ${st.badge}`}><i />{b.status === "requested" ? "New request" : st.label}</span>
              <Link href={`/provider/messages?with=${c.id}`} className="btn o" style={{ height: 40 }}><Ic n="chat" s={16} c="#0B1F3A" />Chat</Link>
            </div>
            <p className="p" style={{ fontSize: 14, color: "#3B4A60" }}>{b.description}</p>
            {b.photos.length ? (
              <EvidencePhotos list={b.photos} size={110} />
            ) : null}
            <div style={{ display: "flex", gap: 28 }}>
              <div className="r" style={{ fontSize: 13 }}><Ic n="calendar" s={16} c="#6B7A90" />Preferred: {fmtDay(b.date)}</div>
              <div className="r" style={{ fontSize: 13 }}><Ic n="clock" s={16} c="#6B7A90" />{fmtTime(b.date)}</div>
              <div className="r" style={{ fontSize: 13 }}><Ic n="pin" s={16} c="#6B7A90" />{b.area}</div>
            </div>
          </section>
          <section className="wcard shadow" style={{ background: "#F7F9FB", boxShadow: "none", border: "1px solid #E6EBF1", display: "flex", flexDirection: "column", gap: 10 }} aria-label="Recent messages">
            <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>Recent messages</b>
            <ChatWarning />
            {msgs.length === 0 ? <p className="small">No messages yet.</p> : null}
            {msgs.map((m) => (
              <div key={m.id} style={m.from === "provider" ? { display: "flex", flexDirection: "column", alignItems: "flex-end" } : undefined}>
                {m.kind === "image" ? <EvidencePhotos list={m.src ? [m.src] : []} size={120} /> : <div className={`bub ${m.from === "provider" ? "out" : "in"}`} style={{ maxWidth: 520 }}>{m.text}</div>}
                <div className="btime">{fmtClock(m.at)}</div>
              </div>
            ))}
            <form style={{ display: "flex", gap: 8, marginTop: 4 }} onSubmit={(e) => { e.preventDefault(); if (reply.trim()) { sendMessage(tId, "provider", { text: reply.trim() }); setReply(""); } }}>
              <label className="inp" style={{ flex: 1, height: 44, borderRadius: 999 }}>
                <span className="sr-only">Reply</span>
                <input value={reply} onChange={(e) => setReply(e.target.value)} placeholder={`Reply to ${c.name.split(" ")[0]}…`} />
              </label>
              <button type="submit" className="btn p" style={{ height: 44 }} disabled={!reply.trim()}><Ic n="send" s={16} c="#FFFFFF" />Send</button>
            </form>
          </section>
        </div>

        {canQuote ? (
          <form className="wcard shadow" style={{ width: 420, flex: "none", padding: 28, display: "flex", flexDirection: "column", gap: 16 }} onSubmit={send} noValidate aria-labelledby="q-h">
            <h2 id="q-h" className="h2" style={{ fontSize: 20 }}>{revise ? "Change your quotation" : "Send official quotation"}</h2>
            <div>
              <label className="lbl" htmlFor="q-amt">Amount</label>
              <div className={`inp${err && value < 1000 ? " err" : ""}`} style={{ font: "800 22px/28px Plus Jakarta Sans", height: 58 }}>
                <span style={{ color: "#6B7A90" }}>₦</span>
                <input id="q-amt" inputMode="numeric" autoFocus value={amount} placeholder="45,000" onChange={(e) => { const n = e.target.value.replace(/\D/g, "").slice(0, 9); setAmount(n ? Number(n).toLocaleString("en-NG") : ""); setErr(""); }} />
              </div>
              {err ? <p className="err-text">{err}</p> : null}
            </div>
            <div style={{ display: "flex", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label className="lbl" htmlFor="q-date">Date</label>
                <div className="inp"><Ic n="calendar" s={18} c="#6B7A90" /><input id="q-date" type="date" min={new Date().toLocaleDateString("en-CA")} value={date} onChange={(e) => setDate(e.target.value)} /></div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label className="lbl" htmlFor="q-time">Start time</label>
                <div className="inp"><Ic n="clock" s={18} c="#6B7A90" /><input id="q-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></div>
              </div>
            </div>
            <div>
              <label className="lbl" htmlFor="q-notes">Scope &amp; notes</label>
              <textarea id="q-notes" className="ta" style={{ height: 84, width: "100%", resize: "none", outline: "none", display: "block" }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Includes inside of fridge and oven. Balcony not included." maxLength={500} />
            </div>
            <div>
              <span className="lbl" id="q-valid">Quote valid for</span>
              <div className="seg" role="radiogroup" aria-labelledby="q-valid">
                {VALIDITY.map((v) => (
                  <div key={v} role="radio" tabIndex={0} aria-checked={v === validity} className={v === validity ? "a" : ""} onClick={() => setValidity(v)} onKeyDown={(e) => e.key === "Enter" && setValidity(v)}>{v === 168 ? "7 days" : `${v} hrs`}</div>
                ))}
              </div>
            </div>
            <div className="card" style={{ background: "#F1F4F8", display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="kv" style={{ fontSize: 13 }}><span>Customer pays</span><b>{naira(value)}</b></div>
              <div className="kv" style={{ fontSize: 13 }}><span>Alihome commission (10%)</span><b style={{ color: "#D13438" }}>−{naira(fee)}</b></div>
              <div className="hr" />
              <div className="kv" style={{ fontSize: 13 }}><span>You receive (90%)</span><b style={{ color: "#00877A" }}>{naira(value - fee)}</b></div>
            </div>
            <div className="note"><Ic n="shield" s={18} c="#C98A00" /><span>{PROVIDER_PAY_RULE}</span></div>
            <button type="submit" className="btn p l pbtn"><Ic n="send" s={18} c="#FFFFFF" />{revise ? "Send new quotation" : "Send quotation"}</button>
            {revise ? <button type="button" className="btn o" onClick={() => setRevising(false)}>Keep the old one</button> : <DeclineButton className="btn g" style={{ color: "#D13438" }} id={b.id} title={b.title} customer={c.name} done="Request declined" then={() => router.push("/provider")}>Decline request</DeclineButton>}
          </form>
        ) : (
          <aside className="wcard shadow" style={{ width: 420, flex: "none", padding: 28, display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 className="h2" style={{ fontSize: 20 }}>{b.quotation ? `Quotation ${b.quotation.ref}` : "Request"}</h2>
            {b.quotation ? (
              <>
                <div className="kv" style={{ fontSize: 13 }}><span>Customer pays</span><b>{naira(b.quotation.amount)}</b></div>
                <div className="kv" style={{ fontSize: 13 }}><span>You receive (90%)</span><b style={{ color: "#00877A" }}>{naira(b.quotation.amount * 0.9)}</b></div>
                <div className="kv" style={{ fontSize: 13 }}><span>Job date</span><b>{fmtDay(jobDate(b))} · {fmtTime(jobDate(b))}</b></div>
                <div className="kv" style={{ fontSize: 13 }}><span>Status</span><span className={`badge ${st.badge}`}><i />{b.status === "in_progress" && b.providerDoneAt ? "Done · awaiting customer" : st.label}</span></div>
              </>
            ) : <p className="p">This request was {b.status}.</p>}
            {b.payment ? <div className="kv" style={{ fontSize: 13 }}><span>Payment</span><b>{b.payment.status === "held" ? "Held by Alihome" : b.payment.status === "released" ? "Released to your wallet" : "Refunded to customer"}</b></div> : null}
            {autoReleaseAt(b) ? <div className="kv" style={{ fontSize: 13 }}><span>Released by</span><b>{fmtDay(autoReleaseAt(b)!)} · {fmtTime(autoReleaseAt(b)!)}</b></div> : null}
            <DisputeCard key={b.id} b={b} role="provider" />
            {b.status === "quoted" ? <button type="button" className="btn o l" onClick={() => setRevising(true)}><Ic n="edit" s={16} c="#0B1F3A" />Change quotation</button> : null}
            <RescheduleCard key={`r${b.id}`} b={b} role="provider" />
            {b.status === "scheduled" ? <ActButton className="btn p l pbtn" act={() => startJob(b.id)} done="Job started. The customer has been notified.">Start job</ActButton> : null}
            {b.status === "in_progress" && !b.providerDoneAt ? <ActButton className="btn p l pbtn" act={() => markDone(b.id)} done="Marked as done. The customer checks and releases the payment.">Mark as done</ActButton> : null}
            {["scheduled", "in_progress", "awaiting_payment"].includes(b.status) ? <div className="note"><Ic n="shield" s={18} c="#C98A00" /><span>{PROVIDER_PAY_RULE}</span></div> : null}
            <RemindPay b={b} large />
            <CancelJob key={`c${b.id}`} b={b} />
            <Link href="/provider/jobs" className="btn o l">All jobs</Link>
          </aside>
        )}
      </div>
    </>
  );
}
