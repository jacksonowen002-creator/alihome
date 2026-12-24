"use client";

import { useAcceptQuote } from "@/components/site/accept-quote";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Verified } from "@/components/design/glyphs";
import { EvidencePhotos } from "@/components/design/dispute-card";
import { ChatQuote, ServiceLinks, useProviderServices } from "@/components/design/chat-quote";
import { ChatWarning } from "@/components/design/chat-warning";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { getListing, getProvider, providers } from "@/lib/catalog";
import { CUSTOMER_STATUS, coverOf, fmtAgo, fmtClock, fmtDayTime, naira, threadId, rate } from "@/lib/data/view";
import { readImages } from "@/lib/files";
import { HOLD_RULE, reportHref } from "@/lib/policy";
import { ME, useActions, useRequireUser, useStore } from "@/lib/store";
import { TypingBubble } from "@/components/design/typing-bubble";
import { sendTyping, useTyping } from "@/lib/typing";

/** Desktop frame 07 — conversations, chat with official quotation, request details. */
export function Messages() {
  const me = useRequireUser();
  const { state } = useStore();
  const { sendMessage, readThread, respondQuote, toast } = useActions();
  const router = useRouter();
  const { accept, busy: accepting, addressSheet } = useAcceptQuote();
  const params = useSearchParams();
  const db = state.db;
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const mine = db.threads
    .filter((t) => t.customerId === ME)
    .map((t) => ({ t, last: db.messages.filter((m) => m.threadId === t.id).at(-1) }))
    .sort((a, b) => (b.last?.at ?? "").localeCompare(a.last?.at ?? ""));
  const asked = params.get("with");
  // A conversation that exists is enough: its provider may not be in the catalog yet right after a reload.
  const activeId = asked && (providers.some((p) => p.id === asked) || mine.some(({ t }) => t.providerId === asked)) ? asked : mine[0]?.t.providerId;
  const tId = activeId ? threadId(ME, activeId) : "";
  const thread = db.threads.find((t) => t.id === tId);
  const msgs = db.messages.filter((m) => m.threadId === tId);
  const booking = db.bookings.find((b) => b.id === (params.get("booking") ?? thread?.bookingId));
  const typing = useTyping(tId, "provider");
  const services = useProviderServices(activeId ?? "");
  const from = params.get("service");

  useEffect(() => {
    if (thread?.unread.customer) readThread(tId, "customer");
  }, [thread?.unread.customer, tId, readThread]);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [msgs.length, tId, typing]);

  if (!state.hydrated || !me) return <div style={{ height: "calc(100dvh / var(--dz, 1) - 76px)" }} />;
  if (!activeId) {
    return (
      <div style={{ height: "calc(100dvh / var(--dz, 1) - 76px)", minHeight: 480, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div className="wcard shadow" style={{ width: 480, padding: 40, display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center" }}>
          <div className="ibox" style={{ width: 60, height: 60, borderRadius: "50%" }}><Ic n="chat" s={26} c="#00A896" /></div>
          <h1 className="h2" style={{ fontSize: 22 }}>No messages yet</h1>
          <p className="p">When you request a quote, your conversation with the provider starts here.</p>
          <Link href="/services" className="btn p l pbtn" style={{ padding: "0 28px", marginTop: 6 }}>Find a cleaner</Link>
        </div>
      </div>
    );
  }
  const provider = getProvider(activeId);
  const list = mine.filter(({ t }) => getProvider(t.providerId).name.toLowerCase().includes(q.toLowerCase()));
  const listing = booking ? getListing(booking.listingSlug) : null;

  function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (!draft.trim()) return;
    sendMessage(tId, "customer", { text: draft.trim() });
    setDraft("");
  }

  return (
    <div style={{ display: "flex", height: "calc(100dvh / var(--dz, 1) - 76px)", minHeight: 560 }}>
      <aside style={{ width: 340, flex: "none", background: "#fff", borderRight: "1px solid #E6EBF1", padding: "20px 12px", display: "flex", flexDirection: "column", gap: 6 }} aria-label="Conversations">
        <div style={{ padding: "0 8px 8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h1 className="h2">Messages</h1>
          <Link href="/services" className="cbtn" aria-label="New conversation: find a provider"><Ic n="edit" s={16} c="#0B1F3A" /></Link>
        </div>
        <label className="sf" style={{ margin: "0 4px 8px" }}>
          <Ic n="search" s={18} c="#6B7A90" />
          <span className="sr-only">Search conversations</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search conversations" />
        </label>
        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 6, overflowY: "auto" }}>
          {list.map(({ t, last }) => {
            const p = getProvider(t.providerId);
            const on = t.providerId === activeId;
            const amount = last?.kind === "quote" ? db.bookings.find((b) => b.id === last.bookingId)?.quotation?.amount : 0;
            return (
              <li key={t.id}>
                <button type="button" onClick={() => router.replace(`/messages?with=${p.id}`, { scroll: false })} aria-current={on ? "true" : undefined} style={{ width: "100%", display: "flex", gap: 12, alignItems: "center", padding: "14px 16px", borderRadius: 16, background: on ? "#E6F6F4" : undefined, textAlign: "left" }}>
                  <Photo src={p.avatar} alt="" className="avs" style={{ width: 44, height: 44 }} sizes="44px" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{p.name}</b>
                      <span className="small">{last ? fmtAgo(last.at) : ""}</span>
                    </div>
                    <div className="small" style={{ fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {!last ? "Say hello" : last.kind === "quote" ? `Official quotation · ${naira(amount ?? 0)}` : last.kind === "image" ? "Photo" : last.text}
                    </div>
                  </div>
                  {t.unread.customer && !on ? <div className="dotnew" aria-label="Unread" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <section style={{ flex: 1, display: "flex", flexDirection: "column", background: "#F7F9FB", position: "relative", minWidth: 0 }} aria-label={`Chat with ${provider.name}`}>
        <div style={{ height: 76, flex: "none", background: "#fff", borderBottom: "1px solid #E6EBF1", display: "flex", alignItems: "center", gap: 12, padding: "0 24px" }}>
          <div style={{ position: "relative" }}>
            <Photo src={provider.avatar} alt="" className="avs" style={{ width: 44, height: 44 }} sizes="44px" />
            <i style={{ position: "absolute", right: 0, bottom: 0, width: 12, height: 12, borderRadius: "50%", background: "#22C55E", border: "2px solid #fff" }} />
          </div>
          <div style={{ flex: 1 }}>
            <h2 style={{ font: "700 16px/22px Plus Jakarta Sans", display: "flex", gap: 6, alignItems: "center" }}>{provider.name} <Verified s={16} /></h2>
            <div className="small" style={{ color: "#00A896" }}>{typing ? "typing…" : `Online${booking ? ` · ${booking.title}` : ""}`}</div>
          </div>
          <ChatQuote key={activeId} providerId={activeId} from={from} booking={booking} />
          {listing ?? services[0] ? <Link href={`/services/${(listing ?? services[0]).slug}`} className="cbtn" aria-label="Provider profile" title="Provider profile"><Ic n="user" s={18} c="#0B1F3A" /></Link> : null}
        </div>

        <ChatWarning report={reportHref(booking?.id)} />
        <div ref={scroller} className="chat-scroll" style={{ flex: 1, overflowY: "auto", padding: "24px 40px 112px", display: "flex", flexDirection: "column", gap: 12 }} aria-live="polite">
          <div style={{ alignSelf: "center" }} className="badge b-gray">Conversation</div>
          {msgs.map((m, i) => {
            const next = msgs[i + 1];
            const showTime = !next || next.from !== m.from || next.kind === "quote";
            const mineMsg = m.from === "customer";
            if (m.kind === "quote") {
              const b = db.bookings.find((x) => x.id === m.bookingId);
              if (!b?.quotation) return null;
              const qt = b.quotation;
              return (
                <div key={m.id} className="qcard shadow" style={{ width: 340 }}>
                  <div className="qh">
                    <div className="ibox" style={{ width: 34, height: 34, borderRadius: 10, background: "rgba(255,255,255,.12)" }}><Ic n="quote" s={18} c="#FFFFFF" /></div>
                    <div style={{ flex: 1 }}><b>Official quotation</b><br /><span>{qt.ref} · Valid {qt.validHours} hrs</span></div>
                  </div>
                  <div className="qb">
                    <div className="small">{b.title} · {qt.scope}</div>
                    <div className="amt">{naira(qt.amount)}</div>
                    <div className="kv" style={{ fontSize: 12 }}><Ic n="calendar" s={14} c="#6B7A90" /><span style={{ flex: 1, marginLeft: 6 }}>{fmtDayTime(qt.date)}</span></div>
                    {qt.status === "pending" && b.status === "quoted" ? (
                      <div style={{ display: "flex", gap: 8 }}>
                        <button type="button" className="btn o" style={{ flex: 1, height: 38 }} onClick={() => { respondQuote(b.id, false); toast("Quotation declined. You can ask for a new one in chat."); }}>Decline</button>
                        <button type="button" className="btn p" style={{ flex: 1, height: 38 }} onClick={() => accept(b)} disabled={accepting} aria-busy={accepting}>Accept &amp; pay</button>
                      </div>
                    ) : (
                      <span className={`badge ${qt.status === "accepted" ? "b-teal" : "b-red"}`} style={{ alignSelf: "flex-start" }}><i />{qt.status === "accepted" ? b.status === "awaiting_payment" ? "Accepted · payment due" : "Accepted · job booked" : "Declined"}</span>
                    )}
                  </div>
                </div>
              );
            }
            return (
              <div key={m.id} style={{ display: "flex", flexDirection: "column", alignItems: mineMsg ? "flex-end" : "flex-start" }}>
                {m.kind === "image" ? (
                  <EvidencePhotos list={m.src ? [m.src] : []} size={200} />
                ) : (
                  <div className={`bub ${mineMsg ? "out" : "in"}`} style={{ maxWidth: 420 }}>{m.text}</div>
                )}
                {showTime ? <div className="btime" style={{ marginTop: m.kind === "image" ? 8 : 4 }}>{fmtClock(m.at)}{mineMsg ? " ✓✓" : ""}</div> : null}
              </div>
            );
          })}
          {typing ? <TypingBubble name={provider.name.split(" ")[0]} /> : null}
        </div>

        <form onSubmit={send} style={{ position: "absolute", left: 0, right: 0, bottom: 0, background: "#fff", borderTop: "1px solid #E6EBF1", padding: "16px 24px", display: "flex", gap: 12, alignItems: "center" }}>
          <input ref={fileRef} type="file" accept="image/*" className="sr-only" aria-label="Send a photo" onChange={async (e) => { const [src] = await readImages(e.target.files, 1); if (src) sendMessage(tId, "customer", { src }); e.target.value = ""; }} />
          <button type="button" className="cbtn" style={{ border: "none", background: "#F1F4F8" }} aria-label="Send a photo" onClick={() => fileRef.current?.click()}><Ic n="image" s={20} c="#6B7A90" /></button>
          <label className="inp" style={{ flex: 1, height: 48, borderRadius: 999, background: "#F7F9FB" }}>
            <span className="sr-only">Message</span>
            <input value={draft} onChange={(e) => { setDraft(e.target.value); if (e.target.value) sendTyping(tId, "customer"); }} placeholder="Type a message..." maxLength={2000} />
          </label>
          <button type="submit" className="btn p pbtn" style={{ height: 48 }} disabled={!draft.trim()}><Ic n="send" s={16} c="#FFFFFF" />Send</button>
        </form>
      </section>

      <aside style={{ width: 340, flex: "none", background: "#fff", borderLeft: "1px solid #E6EBF1", padding: 24, display: "flex", flexDirection: "column", gap: 16 }} aria-label="Request details">
        {booking ? (
          <>
            <b style={{ font: "700 16px/22px Plus Jakarta Sans" }}>Request details</b>
            <div className="ph" style={{ height: 150, borderRadius: 18, backgroundImage: `url(${coverOf(booking)})` }} />
            <div className="kv" style={{ fontSize: 13 }}><span>Service</span><b>{booking.title}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Date</span><b>{fmtDayTime(booking.date)}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Address</span><b>{booking.address.short}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Status</span><span className={`badge ${CUSTOMER_STATUS[booking.status].badge}`}><i />{CUSTOMER_STATUS[booking.status].label}</span></div>
            <div className="hr" />
            <div className="note t"><Ic n="shield" s={18} c="#00A896" /><span>{HOLD_RULE}</span></div>
            <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
              {booking.status === "awaiting_payment" ? <Link href={`/checkout?booking=${booking.id}`} className="btn p pbtn" style={{ height: 46 }}>Pay {naira(booking.quotation!.amount)}</Link> : null}
              <Link href={`/bookings/${booking.id}`} className="btn o  " style={{ height: 46 }}>{booking.status === "quoted" ? "View full quotation" : "Track booking"}</Link>
            </div>
          </>
        ) : (
          <>
            <b style={{ font: "700 16px/22px Plus Jakarta Sans" }}>About {provider.name.split(" ")[0]}</b>
            <div className="kv" style={{ fontSize: 13 }}><span>Rating</span><b>{rate(provider.rating)} ★</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Jobs done</span><b>{provider.jobs}</b></div>
            <div className="hr" />
            {services.length ? (
              <div>
                <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>Request a quote for</b>
                <div style={{ margin: "8px -10px 0" }}><ServiceLinks services={services} /></div>
              </div>
            ) : (
              <>
                <div className="note" role="status"><Ic n="info" s={18} c="#C98A00" /><span>{provider.name.split(" ")[0]} isn&apos;t taking new requests right now.</span></div>
                <Link href="/services" className="btn o l">See other providers</Link>
              </>
            )}
          </>
        )}
      </aside>
      {addressSheet}
    </div>
  );
}
