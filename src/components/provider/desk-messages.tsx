"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { EvidencePhotos } from "@/components/design/dispute-card";
import { RescheduleCard } from "@/components/design/job-changes";
import { readImages } from "@/lib/files";
import { ChatWarning } from "@/components/design/chat-warning";
import { Ic } from "@/components/design/ic";
import { Sheet } from "@/components/mobile/kit";
import { QuoteFields, useQuoteDraft } from "@/components/mobile/provider/screens";
import { CustAvatar } from "@/components/provider/dashboard";
import { RemindPay } from "@/components/provider/remind-pay";
import type { Booking, Message } from "@/lib/data/types";
import { TypingBubble } from "@/components/design/typing-bubble";
import { COMMISSION, PROVIDER_STATUS, coverOf, fmtAgo, fmtClock, fmtDay, fmtDayTime, jobDate, naira, threadId } from "@/lib/data/view";
import { sendTyping, useTyping } from "@/lib/typing";
import { PROVIDER_PAY_RULE } from "@/lib/policy";
import { PRO, useActions, useStore } from "@/lib/store";

/** Desktop provider messages: conversations, the open chat, and the job it is about. Fills the content area. */
export function ProviderDeskMessages({ withId }: { withId?: string }) {
  const { state } = useStore();
  const db = state.db;
  const router = useRouter();
  const [q, setQ] = useState("");

  const threads = useMemo(
    () =>
      db.threads
        .filter((t) => t.providerId === PRO)
        .map((t) => ({ t, last: db.messages.filter((m) => m.threadId === t.id).at(-1), c: db.customers.find((c) => c.id === t.customerId) }))
        .filter((x): x is typeof x & { c: NonNullable<typeof x.c> } => !!x.c)
        .sort((a, b) => (b.last?.at ?? "").localeCompare(a.last?.at ?? "")),
    [db.threads, db.messages, db.customers],
  );
  if (!state.hydrated) return <div className="pmsg" />;
  const activeId = withId && threads.some((x) => x.c.id === withId) ? withId : threads[0]?.c.id;
  const shown = threads.filter(({ c }) => c.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="pmsg">
      <aside className="pmsg-list" aria-label="Conversations">
        <div style={{ padding: "20px 20px 12px" }}>
          <h1 className="h2" style={{ fontSize: 22 }}>Messages</h1>
          <label className="sf" style={{ marginTop: 12 }}>
            <Ic n="search" s={18} c="#6B7A90" />
            <span className="sr-only">Search conversations</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customers" />
          </label>
        </div>
        <ul style={{ listStyle: "none", padding: "0 10px 12px", display: "flex", flexDirection: "column", gap: 4, overflowY: "auto", flex: 1, minHeight: 0 }}>
          {shown.map(({ t, last, c }) => {
            const on = c.id === activeId;
            const job = db.bookings.find((b) => b.id === t.bookingId);
            return (
              <li key={t.id}>
                <button type="button" onClick={() => router.replace(`/provider/messages?with=${c.id}`, { scroll: false })} aria-current={on ? "true" : undefined} className={`pmsg-row${on ? " on" : ""}`}>
                  <CustAvatar src={c.avatar} name={c.name} size={44} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <b style={{ font: "700 14px/20px Plus Jakarta Sans", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.name}</b>
                      <span className="small" style={{ flex: "none" }}>{last ? fmtAgo(last.at) : ""}</span>
                    </div>
                    <div className="small" style={{ fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontWeight: t.unread.provider && !on ? 600 : 400, color: t.unread.provider && !on ? "#0B1F3A" : undefined }}>
                      {preview(last)}
                    </div>
                    {job ? <span className={`badge ${PROVIDER_STATUS[job.status].badge}`} style={{ marginTop: 6, fontSize: 11 }}><i />{PROVIDER_STATUS[job.status].label}</span> : null}
                  </div>
                  {t.unread.provider && !on ? <span className="dotnew" aria-label="Unread" /> : null}
                </button>
              </li>
            );
          })}
          {!shown.length ? <li className="small" style={{ padding: "24px 12px", textAlign: "center" }}>{threads.length ? "No customer matches that name." : "No conversations yet. Customers' messages and requests appear here."}</li> : null}
        </ul>
      </aside>
      {activeId ? (
        <Conversation key={activeId} customerId={activeId} />
      ) : (
        <section className="pmsg-empty">
          <div className="ibox" style={{ width: 60, height: 60, borderRadius: "50%" }}><Ic n="chat" s={26} c="#00A896" /></div>
          <h2 className="h2" style={{ fontSize: 20 }}>No messages yet</h2>
          <p className="p" style={{ maxWidth: 360, textAlign: "center" }}>When a customer messages you or requests a quote, the conversation opens here.</p>
        </section>
      )}
    </div>
  );
}

const preview = (m?: Message) => (!m ? "No messages yet" : m.kind === "quote" ? "Official quotation" : m.kind === "image" ? "Photo" : `${m.from === "provider" ? "You: " : ""}${m.text}`);

function Conversation({ customerId }: { customerId: string }) {
  const { state } = useStore();
  const db = state.db;
  const { sendMessage, readThread, startJob, markDone, toast } = useActions();
  const tId = threadId(customerId, PRO);
  const c = db.customers.find((x) => x.id === customerId)!;
  const t = db.threads.find((x) => x.id === tId);
  const msgs = useMemo(() => db.messages.filter((m) => m.threadId === tId), [db.messages, tId]);
  const jobs = db.bookings.filter((b) => b.providerId === PRO && b.customerId === customerId).sort((a, b) => (b.events[0]?.at ?? "").localeCompare(a.events[0]?.at ?? ""));
  // A request waiting for a quotation is quoted; otherwise the provider sends an offer (a new order once accepted and paid).
  const open = jobs.find((b) => b.status === "requested");
  const job = db.bookings.find((b) => b.id === t?.bookingId) ?? jobs[0];
  const services = db.provider.services.filter((x) => x.status === "live");
  const q = useQuoteDraft(open, open ? undefined : tId);
  const [quoting, setQuoting] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const first = c.name.split(" ")[0];
  const typing = useTyping(tId, "customer");

  useEffect(() => {
    if (t?.unread.provider) readThread(tId, "provider");
  }, [t?.unread.provider, tId, readThread]);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [msgs.length, typing]);

  const startQuote = () => (open || services.length ? setQuoting(true) : toast("Add a live service first to send offers."));
  const sendQuote = async () => {
    setSending(true);
    const ok = await q.submit().finally(() => setSending(false));
    if (!ok) return;
    setQuoting(false);
    toast(`${open ? "Quotation" : "Offer"} of ${naira(q.value)} sent to ${first}`);
  };
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    sendMessage(tId, "provider", { text: draft.trim() });
    setDraft("");
  };
  let lastDay = "";

  return (
    <>
      <section className="pmsg-chat" aria-label={`Chat with ${c.name}`}>
        <header className="pmsg-head">
          <CustAvatar src={c.avatar} name={c.name} size={44} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ font: "700 16px/22px Plus Jakarta Sans" }}>{c.name}</h2>
            <div className="small" style={{ color: "#00A896" }}>{typing ? "typing…" : null}{typing ? null : <>Customer{c.area ? ` · ${c.area}` : ""}{job ? ` · ${job.title}` : ""}</>}</div>
          </div>
          <button type="button" className="btn o" style={{ height: 40 }} onClick={startQuote}><Ic n="receipt" s={16} c="#0B1F3A" />{open ? "Send quotation" : "Send offer"}</button>
        </header>
        <ChatWarning />
        {open ? (
          <button type="button" className="pmsg-banner" onClick={startQuote}>
            <Ic n="receipt" s={18} c="#00A896" />
            <span style={{ flex: 1 }}><b>{first} is waiting for your quote</b> on {open.title} · {fmtDay(open.date)}</span>
            <b style={{ color: "#00877A" }}>Send quote →</b>
          </button>
        ) : null}
        <div ref={scroller} className="pmsg-scroll chat-scroll" aria-live="polite">
          {msgs.length === 0 ? <div className="small" style={{ alignSelf: "center", marginTop: 40 }}>Say hello to {first}, or send an offer.</div> : null}
          {msgs.map((m, i) => {
            const day = new Date(m.at).toDateString() === new Date().toDateString() ? "Today" : fmtDay(m.at);
            const sep = day !== lastDay ? ((lastDay = day), <div key={`d${m.id}`} className="badge b-gray" style={{ alignSelf: "center", margin: "6px 0" }}>{day}</div>) : null;
            const mine = m.from === "provider";
            const next = msgs[i + 1];
            const showTime = !next || next.from !== m.from || next.kind === "quote";
            if (m.kind === "quote") {
              const b = db.bookings.find((x) => x.id === m.bookingId);
              if (!b?.quotation) return sep;
              return (
                <div key={m.id} style={{ display: "contents" }}>
                  {sep}
                  <QuoteCard b={b} at={m.at} />
                </div>
              );
            }
            return (
              <div key={m.id} style={{ display: "contents" }}>
                {sep}
                <div style={{ display: "flex", flexDirection: "column", alignItems: mine ? "flex-end" : "flex-start" }}>
                  {m.kind === "image" ? <EvidencePhotos list={m.src ? [m.src] : []} size={200} /> : <div className={`bub ${mine ? "out" : "in"}`} style={{ maxWidth: 440 }}>{m.text}</div>}
                  {showTime ? <div className="btime" style={{ marginTop: 4 }}>{fmtClock(m.at)}{mine ? " ✓✓" : ""}</div> : null}
                </div>
              </div>
            );
          })}
          {typing ? <TypingBubble name={first} /> : null}
        </div>
        <form onSubmit={send} className="pmsg-composer">
          <button type="button" className="chat-offer" onClick={startQuote} aria-label={open ? "Send a quotation" : "Send an offer"}><Ic n="receipt" s={18} c="#00877A" />{open ? "Quote" : "Offer"}</button>
          <input ref={file} type="file" accept="image/*" className="sr-only" aria-label="Choose a photo to send" onChange={async (e) => { const el = e.target; const [src] = await readImages(el.files, 1); el.value = ""; if (src) sendMessage(tId, "provider", { src }); }} />
          <button type="button" className="cbtn" style={{ border: "none", background: "#F1F4F8" }} aria-label="Send a photo" onClick={() => file.current?.click()}><Ic n="image" s={20} c="#6B7A90" /></button>
          <label className="inp" style={{ flex: 1, height: 48, borderRadius: 999, background: "#F7F9FB" }}>
            <span className="sr-only">Message</span>
            <input value={draft} onChange={(e) => { setDraft(e.target.value); if (e.target.value) sendTyping(tId, "provider"); }} placeholder={`Message ${first}…`} maxLength={2000} />
          </label>
          <button type="submit" className="btn p pbtn" style={{ height: 48 }} disabled={!draft.trim()}><Ic n="send" s={16} c="#FFFFFF" />Send</button>
        </form>
      </section>

      <aside className="pmsg-side" aria-label="Job details">
        {job ? (
          <>
            <b style={{ font: "700 16px/22px Plus Jakarta Sans" }}>Job details</b>
            <div className="ph" style={{ height: 130, borderRadius: 16, backgroundImage: `url(${coverOf(job)})` }} />
            <div className="kv" style={{ fontSize: 13 }}><span>Service</span><b>{job.title}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Date</span><b>{fmtDayTime(jobDate(job))}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Address</span><b style={{ textAlign: "right" }}>{job.address.short}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Status</span><span className={`badge ${PROVIDER_STATUS[job.status].badge}`}><i />{PROVIDER_STATUS[job.status].label}</span></div>
            {job.quotation ? (
              <>
                <div className="kv" style={{ fontSize: 13 }}><span>Customer pays</span><b>{naira(job.quotation.amount)}</b></div>
                <div className="kv" style={{ fontSize: 13 }}><span>You receive</span><b style={{ color: "#00877A" }}>{naira(job.quotation.amount * (1 - COMMISSION))}</b></div>
              </>
            ) : null}
            {["scheduled", "in_progress", "awaiting_payment"].includes(job.status) ? <div className="note"><Ic n="shield" s={18} c="#C98A00" /><span>{PROVIDER_PAY_RULE}</span></div> : null}
            <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
              <RescheduleCard key={job.id} b={job} role="provider" />
              <JobAction b={job} onQuote={startQuote} onStart={() => { startJob(job.id); toast("Job started"); }} onDone={() => { markDone(job.id); toast("Marked as done. The customer checks and releases the payment."); }} />
              <Link href={`/provider/requests?id=${job.id}`} className="btn o" style={{ height: 44 }}>Open job</Link>
            </div>
          </>
        ) : (
          <>
            <b style={{ font: "700 16px/22px Plus Jakarta Sans" }}>About {first}</b>
            <div className="kv" style={{ fontSize: 13 }}><span>Area</span><b>{c.area || "Not set yet"}</b></div>
            <p className="small" style={{ fontSize: 13 }}>No job with {first} yet. Agree the details here, then send an offer: it becomes an order once {first} accepts and pays.</p>
            <button type="button" className="btn p pbtn" style={{ height: 46, marginTop: "auto" }} onClick={startQuote}><Ic n="receipt" s={18} c="#FFFFFF" />Send an offer</button>
          </>
        )}
      </aside>

      <Sheet open={quoting} onClose={() => setQuoting(false)} title={open ? "Send official quotation" : `Send ${first} an offer`}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {open ? (
            <div className="m-card" style={{ padding: 14, boxShadow: "none", border: "1px solid #EEF2F6" }}>
              <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{open.title}</b>
              <div className="small">{c.name} · {open.address.short} · asked for {fmtDay(open.date)}</div>
              {open.description ? <p className="small" style={{ marginTop: 6, fontSize: 13, color: "#3B4A60" }}>{open.description}</p> : null}
            </div>
          ) : (
            <p className="small" style={{ fontSize: 13, margin: 0 }}>{first} sees it in this chat. When they accept and pay, it becomes an order in My jobs.</p>
          )}
          <QuoteFields q={q} idp="dq" services={open ? undefined : services} />
          <button type="button" className="btn p l pbtn" onClick={sendQuote} disabled={sending} aria-busy={sending}><Ic n="send" s={18} c="#FFFFFF" />{sending ? "Sending…" : open ? "Send quotation" : "Send offer"}</button>
        </div>
      </Sheet>
    </>
  );
}

function QuoteCard({ b, at }: { b: Booking; at: string }) {
  const q = b.quotation!;
  const st = PROVIDER_STATUS[b.status];
  return (
    <div style={{ alignSelf: "flex-end", display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
      <div className="qcard shadow" style={{ width: 320 }}>
        <div className="qh">
          <div className="ibox" style={{ width: 34, height: 34, borderRadius: 10, background: "rgba(255,255,255,.12)" }}><Ic n="receipt" s={18} c="#FFFFFF" /></div>
          <div style={{ flex: 1 }}><b>Official quotation</b><br /><span>{q.ref} · Valid {q.validHours === 168 ? "7 days" : `${q.validHours} hrs`}</span></div>
        </div>
        <div className="qb">
          <div className="small">{b.title}{q.scope ? ` · ${q.scope}` : ""}</div>
          <div className="amt">{naira(q.amount)}</div>
          <div className="kv" style={{ fontSize: 12, justifyContent: "flex-start", gap: 6 }}><Ic n="calendar" s={14} c="#6B7A90" />{fmtDayTime(q.date)}</div>
          <span className={`badge ${st.badge}`} style={{ alignSelf: "flex-start" }}><i />{q.status === "pending" ? "Waiting for the customer" : st.label}</span>
        </div>
      </div>
      <div className="btime" style={{ marginTop: 4 }}>{fmtClock(at)}</div>
    </div>
  );
}

/** The next step for the provider on this job, if there is one. */
function JobAction({ b, onQuote, onStart, onDone }: { b: Booking; onQuote: () => void; onStart: () => void; onDone: () => void }) {
  if (b.status === "requested") return <button type="button" className="btn p pbtn" style={{ height: 46 }} onClick={onQuote}><Ic n="receipt" s={18} c="#FFFFFF" />Send quotation</button>;
  if (b.status === "scheduled") return <button type="button" className="btn p pbtn" style={{ height: 46 }} onClick={onStart}>Start job</button>;
  if (b.status === "in_progress" && !b.providerDoneAt) return <button type="button" className="btn p pbtn" style={{ height: 46 }} onClick={onDone}>Mark as done</button>;
  return <RemindPay b={b} />;
}
