"use client";

import { PAY_MARK, PAY_NAME, PAY_TINT } from "@/lib/pay-provider";
import { ActButton } from "@/components/design/act-button";
import { DeviceNotifySettings, PushOffer } from "@/components/design/notify-settings";
import { AccountSafety, ContactField, NameField, ProfilePhoto } from "@/components/account/profile";
import { RescheduleCard } from "@/components/design/job-changes";
import { TypingBubble } from "@/components/design/typing-bubble";
import { sendTyping, useTyping } from "@/lib/typing";
import Link from "next/link";
import { ConfirmRelease } from "@/components/design/confirm-release";
import { DisputeCard } from "@/components/design/dispute-card";
import { EvidencePhotos, WANTS } from "@/components/design/dispute-card";
import { ChatWarning } from "@/components/design/chat-warning";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Star, Verified } from "@/components/design/glyphs";
import { Ic, type IconName } from "@/components/design/ic";
import { AppBar, Avatar, Badge, Empty, IconBtn, MLoading, MScreen, Row, Sheet } from "@/components/mobile/kit";
import { getListing, getProvider, providers } from "@/lib/catalog";
import { ChatQuote } from "@/components/design/chat-quote";
import { useAreas, useBlocked, useUnavailableProviders } from "@/lib/live";
import type { Booking, DisputeWant, Notification } from "@/lib/data/types";
import { CUSTOMER_STATUS, PAYMENT_STATUS, autoReleaseAt, bookingNo, canDispute, cancelNote, coverOf, fmtAgo, fmtClock, fmtDay, fmtDayTime, fmtShort, fmtTime, fmtWhen, isActive, joinDateTime, naira, paymentLine, quoteExpiresIn, threadId, timeline, rate } from "@/lib/data/view";
import { EVIDENCE_MAX, EVIDENCE_PX, readFiles, readImages } from "@/lib/files";
import { CUSTOMER_PAY_RULE, HOLD_RULE, OFF_PLATFORM_REASON, REFUND_RULE, reportHref } from "@/lib/policy";
import { ReceiptEmail, goodEmail, needsReceiptEmail } from "@/components/site/receipt-email";
import { FirstAddress } from "@/components/site/first-address";
import { LIVE } from "@/lib/api/client";
import { useAcceptQuote } from "@/components/site/accept-quote";
import { usePaymentReturn } from "@/lib/api/payment-return";
import { ME, uid, useActions, useRequireUser, useStore, useSwitchAccount } from "@/lib/store";

/** Shared guard: wait for storage, require sign-in, then render. */
function useCustomer() {
  const me = useRequireUser();
  const { state } = useStore();
  return { me, db: state.db, ready: state.hydrated && Boolean(me), state };
}


/* ================= C07 Request a quote ================= */

const TIMES = ["8:00 AM", "9:00 AM", "11:00 AM", "1:00 PM", "3:00 PM"];

export function MQuote() {
  const { db, ready, state } = useCustomer();
  const { requestQuote, toast } = useActions();
  const router = useRouter();
  const params = useSearchParams();
  const l = getListing(params.get("service") ?? "") ?? getListing("standard-home-cleaning")!;
  const p = getProvider(l.providerId);
  const days = useMemo(() => {
    const out: { iso: string; wd: string; day: number }[] = [];
    for (let i = 1; i <= 10; i++) {
      const x = new Date();
      x.setDate(x.getDate() + i);
      out.push({ iso: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`, wd: x.toLocaleDateString("en-GB", { weekday: "short" }), day: x.getDate() });
    }
    return out;
  }, []);
  const [desc, setDesc] = useState("");
  const [sending, setSending] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [area, setArea] = useState(state.area);
  const [date, setDate] = useState(days[0].iso);
  const [time, setTime] = useState("9:00 AM");
  const [err, setErr] = useState("");
  const [addrSheet, setAddrSheet] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const blocked = useBlocked();
  const paused = useUnavailableProviders().has(p.id);
  const AREAS = useAreas();

  if (!ready) return <MLoading />;
  const address = db.addresses.find((a) => a.id === addressId) ?? db.addresses.find((a) => a.primary) ?? db.addresses[0];
  if (!address) {
    return (
      <MScreen label="Request a quote">
        <AppBar title="Request a quote" back={`/services/${l.slug}`} />
        <div className="m-body" style={{ paddingTop: 10 }}><FirstAddress mobile /></div>
      </MScreen>
    );
  }

  return (
    <MScreen
      label="Request a quote"
      bottom={
        <button
          type="button"
          className="btn p l pbtn"
          disabled={sending}
          aria-busy={sending}
          onClick={async () => {
            if (blocked) return setErr("Your account can't send new requests right now. Contact support@alihome.ng.");
            if (paused) return setErr(`${p.name} isn't taking new requests right now. Pick another provider.`);
            if (desc.trim().length < 10) {
              setErr("Tell the provider about the job: rooms, bathrooms, anything that needs extra attention.");
              document.getElementById("q-desc")?.focus();
              return;
            }
            setSending(true);
            const id = await requestQuote({ slug: l.slug, description: desc.trim(), photos, addressId: address.id, area: area || address.area, date: joinDateTime(date, time) });
            setSending(false);
            if (!id) return;
            toast("Request sent. You'll get an official quotation in chat.");
            router.push(`/messages?with=${p.id}&booking=${id}`);
          }}
        >
          <Ic n="send" s={18} c="#FFFFFF" />
          Send request
        </button>
      }
    >
      <AppBar title="Request a quote" back={`/services/${l.slug}`} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <div className="m-card" style={{ padding: 12, display: "flex", gap: 12, alignItems: "center" }}>
          <Avatar src={p.avatar} name={p.name} size={44} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <b style={{ font: "600 14px/20px Plus Jakarta Sans" }}>{l.title}</b>
            <div className="small">{p.name} · {l.areas[0]}</div>
          </div>
          <Verified s={20} />
        </div>
        <div>
          <label className="m-label" htmlFor="q-desc">Describe the job</label>
          <textarea id="q-desc" className="ta" style={{ width: "100%", height: 104, resize: "none", outline: "none", display: "block", borderColor: err ? "#E5484D" : undefined }} value={desc} onChange={(e) => { setDesc(e.target.value); setErr(""); }} placeholder="3-bedroom flat, 2 bathrooms. Need a full clean before guests arrive, especially kitchen and floors." maxLength={800} aria-invalid={Boolean(err)} />
          {err ? <p className="err-text">{err}</p> : null}
        </div>
        <div>
          <span className="m-label">Photos <span style={{ color: "#98A4B5", fontWeight: 400 }}>(optional, up to 6)</span></span>
          <input ref={file} type="file" accept="image/*" multiple className="sr-only" aria-label="Add photos" onChange={(e) => { readFiles(e.target.files, 6 - photos.length, (u) => setPhotos((x) => [...x, ...u])); e.target.value = ""; }} />
          <div className="m-scroll-x" style={{ gap: 10 }}>
            {photos.map((src, i) => (
              <div key={i} className="thumb" style={{ width: 92, height: 92, backgroundImage: `url(${src})` }}>
                <button type="button" className="x2" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))}><Ic n="close" s={12} c="#FFFFFF" w={2.4} /></button>
              </div>
            ))}
            {photos.length < 6 ? (
              <button type="button" className="upl" style={{ width: 92, height: 92 }} onClick={() => file.current?.click()}>
                <Ic n="camera" s={22} c="#00A896" />
                Add photo
              </button>
            ) : null}
          </div>
        </div>
        <div>
          <span className="m-label">Service address</span>
          <button type="button" className="inp" style={{ height: 60, width: "100%", textAlign: "left" }} onClick={() => setAddrSheet(true)}>
            <Ic n={address.icon} s={20} c="#00A896" />
            <span style={{ flex: 1, lineHeight: "18px", minWidth: 0 }}>
              <b style={{ fontWeight: 600 }}>{address.label}</b>
              <span className="small" style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{address.line}</span>
            </span>
            <span style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>Change</span>
          </button>
        </div>
        <div>
          <span className="m-label" id="q-date-l">Preferred date</span>
          <div className="m-scroll-x" role="radiogroup" aria-labelledby="q-date-l" style={{ gap: 10 }}>
            {days.map((d) => {
              const on = d.iso === date;
              return (
                <button key={d.iso} type="button" role="radio" aria-checked={on} onClick={() => setDate(d.iso)} style={{ flex: "none", width: 62, height: 64, borderRadius: 16, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: on ? "#0B1F3A" : "#fff", color: on ? "#fff" : undefined, border: on ? "none" : "1px solid #E6EBF1" }}>
                  <span style={{ font: "500 11px/14px Plus Jakarta Sans", color: on ? "rgba(255,255,255,.7)" : "#6B7A90" }}>{d.wd}</span>
                  <b style={{ font: "700 17px/22px Plus Jakarta Sans" }}>{d.day}</b>
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <span className="m-label" id="q-time-l">Preferred time</span>
          <div className="chips" role="radiogroup" aria-labelledby="q-time-l">
            {TIMES.map((t) => <button key={t} type="button" role="radio" aria-checked={t === time} className={`fchip ${t === time ? "a" : ""}`} onClick={() => setTime(t)}>{t}</button>)}
          </div>
        </div>
        <div className="note t"><Ic n="info" s={18} c="#00A896" /><span>Sending a request is free. You&apos;ll get an official quotation in chat and nothing is charged until you accept it.</span></div>
      </div>
      <Sheet open={addrSheet} onClose={() => setAddrSheet(false)} title="Service address">
        <div className="list">
          {db.addresses.map((a) => (
            <button key={a.id} type="button" className={`row ${a.id === address.id ? "sel" : ""}`} style={{ height: "auto", padding: "12px 14px" }} onClick={() => { setAddressId(a.id); setArea(a.area); setAddrSheet(false); }}>
              <div className="rp"><Ic n={a.icon} s={18} c="#00A896" /></div>
              <div className="rt" style={{ textAlign: "left" }}><b>{a.label}</b><span>{a.line}</span></div>
              <div className="radio">{a.id === address.id ? <Ic n="check" s={14} c="#FFFFFF" w={2.4} /> : null}</div>
            </button>
          ))}
          <Link href="/account?add=1" className="btn g" style={{ height: 44 }}><Ic n="plus" s={16} c="#00A896" />Add a new address</Link>
        </div>
        <label className="m-label" htmlFor="q-area" style={{ marginTop: 12 }}>Area</label>
        <div className="inp">
          <Ic n="pin" s={18} c="#00A896" />
          <select id="q-area" value={area} onChange={(e) => setArea(e.target.value)}>{(AREAS.includes(area) ? AREAS : [area, ...AREAS]).map((a) => <option key={a}>{a}</option>)}</select>
        </div>
      </Sheet>
    </MScreen>
  );
}

/* ================= Chat list + C08 Chat ================= */

export function MChatList() {
  const { db, ready } = useCustomer();
  const [q, setQ] = useState("");
  if (!ready) return <MLoading tabs="customer" />;
  const threads = db.threads
    .filter((t) => t.customerId === ME)
    .map((t) => ({ t, last: db.messages.filter((m) => m.threadId === t.id).at(-1), p: getProvider(t.providerId) }))
    .filter((x) => x.p.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.last?.at ?? "").localeCompare(a.last?.at ?? ""));
  return (
    <MScreen tabs="customer" label="Messages">
      <AppBar title="Messages" back={false} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <label className="sf" style={{ background: "#fff" }}>
          <Ic n="search" s={18} c="#6B7A90" />
          <span className="sr-only">Search conversations</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search conversations" />
        </label>
        <ul className="m-card m-list" style={{ listStyle: "none", overflow: "hidden" }}>
          {threads.map(({ t, last, p }) => (
            <li key={t.id}>
              <Link href={`/messages?with=${p.id}`} style={{ display: "flex", gap: 12, alignItems: "center", padding: "14px 16px" }}>
                <Avatar src={p.avatar} name={p.name} size={46} verified />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{p.name}</b>
                    <span className="small">{last ? fmtAgo(last.at) : ""}</span>
                  </div>
                  <div className="small" style={{ fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: t.unread.customer ? "#0B1F3A" : undefined, fontWeight: t.unread.customer ? 600 : 400 }}>
                    {!last ? "Say hello" : last.kind === "quote" ? `Official quotation · ${naira(db.bookings.find((b) => b.id === last.bookingId)?.quotation?.amount ?? 0)}` : last.kind === "image" ? (last.from === "customer" ? "You sent a photo" : "Sent a photo") : `${last.from === "customer" ? "You: " : ""}${last.text}`}
                  </div>
                </div>
                {t.unread.customer ? <span className="m-dot" aria-label={`${t.unread.customer} unread`} /> : null}
              </Link>
            </li>
          ))}
        </ul>
        {threads.length === 0 ? <Empty icon="chat" title="No conversations" body="Request a quote and your chat with the provider appears here." action={<Link href="/services" className="btn s">Find a cleaner</Link>} /> : null}
      </div>
    </MScreen>
  );
}

export function MChat({ providerId }: { providerId: string }) {
  const { db, ready } = useCustomer();
  const { sendMessage, readThread, respondQuote, toast } = useActions();
  const p = getProvider(providerId);
  const tId = threadId(ME, providerId);
  const params = useSearchParams();
  const { accept, busy: accepting, addressSheet } = useAcceptQuote();
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const msgs = db.messages.filter((m) => m.threadId === tId);
  const thread = db.threads.find((t) => t.id === tId);
  const typing = useTyping(tId, "provider");

  useEffect(() => {
    if (ready && thread?.unread.customer) readThread(tId, "customer");
  }, [ready, thread?.unread.customer, tId, readThread]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs.length, ready, typing]);

  if (!ready) return <MLoading />;
  // A link to someone this browser has never seen (or a made-up id): the list, until the API says who they are.
  if (!thread && !providers.some((x) => x.id === providerId)) return <MChatList />;
  const booking = db.bookings.find((b) => b.id === thread?.bookingId);
  const send = () => {
    if (!draft.trim()) return;
    sendMessage(tId, "customer", { text: draft.trim() });
    setDraft("");
  };
  let lastDay = "";

  return (
    <div className="m chat-shell">
      <header className="m-chat-top" style={{ marginTop: "calc(-1 * max(env(safe-area-inset-top), 12px))", paddingTop: "max(env(safe-area-inset-top), 12px)" }}>
        <Link href="/messages" className="cbtn" aria-label="Back to messages"><Ic n="arrowLeft" s={20} c="#0B1F3A" /></Link>
        <Avatar src={p.avatar} name={p.name} size={42} online />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ font: "700 16px/22px Plus Jakarta Sans", display: "flex", alignItems: "center", gap: 6 }}>{p.name}<Verified s={16} /></h1>
          <span className="small" style={{ color: "#00A896" }}>{typing ? "typing…" : booking ? `Online · ${booking.title}` : "Online"}</span>
        </div>
        <ChatQuote providerId={providerId} from={params.get("service")} booking={booking} mobile />
        <ChatWarning report={reportHref(booking?.id)} />
      </header>
      <main id="main" style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 10 }} aria-live="polite">
        {msgs.length === 0 ? <Empty icon="chat" title={`Say hi to ${p.name.split(" ")[0]}`} body="Ask questions about the job before you request a quote." /> : null}
        {msgs.map((m, i) => {
          const day = new Date(m.at).toDateString() === new Date().toDateString() ? "Today" : fmtDay(m.at);
          const sep = day !== lastDay ? ((lastDay = day), <div key={`d${i}`} className="badge b-gray" style={{ alignSelf: "center", margin: "4px 0" }}>{day}</div>) : null;
          const next = msgs[i + 1];
          const showTime = !next || next.from !== m.from || next.kind === "quote";
          const mine = m.from === "customer";
          if (m.kind === "quote") {
            const b = db.bookings.find((x) => x.id === m.bookingId);
            if (!b?.quotation) return sep;
            const q = b.quotation;
            return (
              <div key={m.id} style={{ display: "contents" }}>
                {sep}
                <div className="qcard shadow" style={{ width: "86%", maxWidth: 300 }}>
                  <div className="qh">
                    <div className="ibox" style={{ width: 34, height: 34, borderRadius: 10, background: "rgba(255,255,255,.12)" }}><Ic n="receipt" s={18} c="#FFFFFF" /></div>
                    <div style={{ flex: 1 }}><b>Official quotation</b><br /><span>{q.ref} · Valid {q.validHours} hrs</span></div>
                  </div>
                  <div className="qb">
                    <div className="small">{b.title} · {q.scope}</div>
                    <div className="amt">{naira(q.amount)}</div>
                    <div className="kv" style={{ fontSize: 12, justifyContent: "flex-start", gap: 6 }}><Ic n="calendar" s={14} c="#6B7A90" />{fmtDayTime(q.date)}</div>
                    {q.status === "pending" && b.status === "quoted" ? (
                      <>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button type="button" className="btn o" style={{ flex: 1, height: 38 }} onClick={() => { respondQuote(b.id, false); toast("Quotation declined. You can ask for a new one in chat."); }}>Decline</button>
                          <button type="button" className="btn p" style={{ flex: 1, height: 38 }} onClick={() => accept(b)} disabled={accepting} aria-busy={accepting}>Accept &amp; pay</button>
                        </div>
                        <Link href={`/bookings/${b.id}/quotation`} style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896", alignSelf: "center" }}>View full quotation</Link>
                      </>
                    ) : (
                      <Link href={b.status === "awaiting_payment" ? `/checkout?booking=${b.id}` : `/bookings/${b.id}`} className={`badge ${b.status === "awaiting_payment" ? "b-amber" : q.status === "accepted" ? "b-teal" : "b-gray"}`} style={{ alignSelf: "flex-start" }}><i />{b.status === "awaiting_payment" ? "Accepted · pay now" : q.status === "accepted" ? "Accepted · view booking" : "Declined"}</Link>
                    )}
                  </div>
                </div>
              </div>
            );
          }
          return (
            <div key={m.id} style={{ display: "contents" }}>
              {sep}
              <div style={{ display: "flex", flexDirection: "column", alignItems: mine ? "flex-end" : "flex-start" }}>
                {m.kind === "image" ? (
                  <EvidencePhotos list={m.src ? [m.src] : []} size={160} />
                ) : (
                  <div className={`bub ${mine ? "out" : "in"}`}>{m.text}</div>
                )}
                {showTime ? <span className="btime">{fmtClock(m.at)}{mine ? " ✓✓" : ""}</span> : null}
              </div>
            </div>
          );
        })}
        {typing ? <TypingBubble name={p.name.split(" ")[0]} /> : null}
        <div ref={end} />
      </main>
      <form className="m-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input ref={file} type="file" accept="image/*" className="sr-only" aria-label="Send a photo" onChange={(e) => { readFiles(e.target.files, 1, ([src]) => src && sendMessage(tId, "customer", { src })); e.target.value = ""; }} />
        <button type="button" className="cbtn" style={{ border: "none", background: "#F1F4F8" }} aria-label="Send a photo" onClick={() => file.current?.click()}><Ic n="image" s={20} c="#6B7A90" /></button>
        <label className="inp" style={{ flex: 1, height: 46, borderRadius: 999, background: "#F7F9FB" }}>
          <span className="sr-only">Message</span>
          <input value={draft} onChange={(e) => { setDraft(e.target.value); if (e.target.value) sendTyping(tId, "customer"); }} placeholder="Type a message..." maxLength={2000} enterKeyHint="send" />
        </label>
        <button type="submit" className="cbtn t" aria-label="Send" disabled={!draft.trim()} style={{ opacity: draft.trim() ? 1 : 0.6 }}><Ic n="send" s={18} c="#FFFFFF" /></button>
      </form>
      {addressSheet}
    </div>
  );
}

/* ================= C09 Quotation ================= */

export function MQuotation({ id }: { id: string }) {
  const { db, ready } = useCustomer();
  const { respondQuote, toast } = useActions();
  const router = useRouter();
  const { accept, busy: accepting, addressSheet } = useAcceptQuote();
  if (!ready) return <MLoading />;
  const b = db.bookings.find((x) => x.id === id);
  if (!b?.quotation) return <NotFound what="quotation" />;
  const q = b.quotation;
  const p = getProvider(b.providerId);
  const pending = q.status === "pending" && b.status === "quoted";
  const rows: [string, string][] = [
    ["Service", b.title],
    ["Scope", q.scope],
    ["Date", `${fmtDay(q.date)} ${new Date(q.date).getFullYear()} · ${fmtTime(q.date)}`],
    ["Address", b.address.line],
    ["Supplies", q.supplies],
  ];
  return (
    <MScreen
      label="Quotation"
      bottom={
        pending ? (
          <div className="row2">
            <button type="button" className="btn o l" style={{ flex: 1 }} onClick={() => { respondQuote(b.id, false); toast("Quotation declined"); router.push("/bookings"); }}>Decline</button>
            <button type="button" className="btn p l pbtn" style={{ flex: 1.2 }} onClick={() => accept(b)} disabled={accepting} aria-busy={accepting}>
              <Ic n="lock" s={18} c="#FFFFFF" />
              Accept &amp; pay
            </button>
          </div>
        ) : (
          <Link href={`/bookings/${b.id}`} className="btn p l pbtn">View booking</Link>
        )
      }
    >
      <AppBar title="Quotation" back={`/bookings/${b.id}`} end={<IconBtn icon="download" label="Download quotation" onClick={() => window.print()} />} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <div style={{ borderRadius: 24, padding: 20, color: "#fff", background: "linear-gradient(135deg,#0B1F3A 0%,#12395B 70%,#0E5A5A 100%)", display: "flex", flexDirection: "column", gap: 6, boxShadow: "0 16px 32px rgba(11,31,58,.18)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ font: "500 12px/16px Plus Jakarta Sans", color: "rgba(255,255,255,.7)" }}>{q.ref}</span>
            <span className="badge" style={{ background: pending ? "#FFF4D6" : q.status === "accepted" ? "#E6F6F4" : "#EEF2F6", color: pending ? "#A86F00" : q.status === "accepted" ? "#00877A" : "#5B6B82" }}>
              <i />{pending ? "Awaiting your approval" : q.status === "accepted" ? "Accepted" : "Declined"}
            </span>
          </div>
          <span style={{ font: "400 13px/18px Plus Jakarta Sans", color: "rgba(255,255,255,.7)", marginTop: 10 }}>Quoted amount</span>
          <b style={{ font: "800 34px/42px Plus Jakarta Sans", letterSpacing: "-.02em" }}>{naira(q.amount)}</b>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
            <Avatar src={p.avatar} name={p.name} size={30} />
            <b style={{ font: "600 13px/18px Plus Jakarta Sans", flex: 1, display: "flex", gap: 6, alignItems: "center" }}>{p.name}<Verified s={14} /></b>
            <span style={{ font: "400 12px/16px Plus Jakarta Sans", color: "rgba(255,255,255,.7)" }}>{pending ? quoteExpiresIn(b) : fmtShort(q.sentAt)}</span>
          </div>
        </div>
        <dl className="m-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          {rows.map(([k, v]) => (
            <div key={k} style={{ display: "flex", gap: 12 }}>
              <dt className="small" style={{ width: 82, flex: "none", fontSize: 13 }}>{k}</dt>
              <dd style={{ font: "600 13px/19px Plus Jakarta Sans", margin: 0 }}>{v}</dd>
            </div>
          ))}
        </dl>
        {q.notes ? (
          <div className="m-card" style={{ padding: 16 }}>
            <b style={{ font: "600 13px/18px Plus Jakarta Sans" }}>Note from provider</b>
            <p className="p" style={{ fontSize: 13, marginTop: 4 }}>{q.notes}</p>
          </div>
        ) : null}
        <div className="note t"><Ic n="shield" s={18} c="#00A896" /><span>{HOLD_RULE} {REFUND_RULE}</span></div>
      </div>
      {addressSheet}
    </MScreen>
  );
}

/* ================= C10 My bookings ================= */

export function MBookings() {
  const { db, ready } = useCustomer();
  const params = useSearchParams();
  const [tab, setTab] = useState<"active" | "completed" | "cancelled">((params.get("tab") as "active") || "active");
  const [sort, setSort] = useState<"date" | "updated">("updated");
  const [sheet, setSheet] = useState(false);
  if (!ready) return <MLoading tabs="customer" />;
  const mine = db.bookings.filter((b) => b.customerId === ME);
  const lists = {
    active: mine.filter(isActive),
    completed: mine.filter((b) => b.status === "completed"),
    cancelled: mine.filter((b) => b.status === "cancelled" || b.status === "declined"),
  };
  const shown = [...lists[tab]].sort((a, b) => (sort === "date" ? a.date.localeCompare(b.date) : (b.events.at(-1)?.at ?? "").localeCompare(a.events.at(-1)?.at ?? "")));

  const action = (b: Booking): [string, string] | null => {
    if (b.status === "quoted") return ["Review quote →", `/bookings/${b.id}/quotation`];
    if (b.status === "requested") return ["Open chat →", `/messages?with=${b.providerId}`];
    if (b.status === "in_progress") return ["Track →", `/bookings/${b.id}`];
    if (b.status === "disputed") return ["View dispute →", `/bookings/${b.id}`];
    if (b.status === "awaiting_payment") return ["Pay now →", `/checkout?booking=${b.id}`];
    if (b.status === "completed" && !b.review) return ["Rate →", `/bookings/${b.id}/review`];
    return null;
  };

  return (
    <MScreen tabs="customer" label="My bookings">
      <AppBar title="My bookings" back={false} end={<IconBtn icon="filter" label="Sort bookings" onClick={() => setSheet(true)} />} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <div className="m-tabs-u" role="tablist">
          {(["active", "completed", "cancelled"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "a" : ""} onClick={() => setTab(t)}>
              {t[0].toUpperCase() + t.slice(1)}{t === "active" ? ` (${lists.active.length})` : ""}
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <Empty icon="calendar" title={`No ${tab} bookings`} body={tab === "active" ? "Request a quote from a verified cleaner to get started." : "Bookings show up here."} action={tab === "active" ? <Link href="/services" className="btn s">Find a cleaner</Link> : undefined} />
        ) : null}
        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 12 }}>
          {shown.map((b) => {
            const p = getProvider(b.providerId);
            const st = CUSTOMER_STATUS[b.status];
            const a = action(b);
            return (
              <li key={b.id} className="m-card" style={{ padding: 16 }}>
                <Link href={`/bookings/${b.id}`} style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <div className="ph" style={{ width: 56, height: 56, borderRadius: 14, backgroundImage: `url(${coverOf(b)})`, flex: "none" }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "flex-start", justifyContent: "space-between" }}>
                      <b style={{ font: "600 14px/20px Plus Jakarta Sans" }}>{b.title}</b>
                      <Badge label={b.status === "in_progress" && b.providerDoneAt ? "Check & confirm" : st.label} cls={st.badge} />
                    </div>
                    <div className="small" style={{ marginTop: 2 }}>{p.name} · {bookingNo(b.ref ?? b.id)}</div>
                  </div>
                </Link>
                <div className="hr" style={{ margin: "12px 0" }} />
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span className="r" style={{ fontSize: 12 }}><Ic n="calendar" s={14} c="#6B7A90" />{b.status === "requested" ? `Requested ${fmtShort(b.events[0].at)}` : fmtWhen(b.date)}</span>
                  {a ? <Link href={a[1]} style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>{a[0]}</Link> : b.quotation ? <b style={{ font: "700 14px/18px Plus Jakarta Sans" }}>{naira(b.quotation.amount)}</b> : null}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <Sheet open={sheet} onClose={() => setSheet(false)} title="Sort bookings">
        <div className="list">
          {([["updated", "Recently updated"], ["date", "Job date"]] as const).map(([v, l]) => (
            <button key={v} type="button" className={`row ${sort === v ? "sel" : ""}`} onClick={() => { setSort(v); setSheet(false); }}>
              <div className="rt" style={{ textAlign: "left" }}><b>{l}</b></div>
              <div className="radio">{sort === v ? <Ic n="check" s={14} c="#FFFFFF" w={2.4} /> : null}</div>
            </button>
          ))}
        </div>
      </Sheet>
    </MScreen>
  );
}

/* ================= C11 Booking detail ================= */

export function MBooking({ id }: { id: string }) {
  const { db, ready } = useCustomer();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  if (!ready) return <MLoading />;
  const b = db.bookings.find((x) => x.id === id && x.customerId === ME);
  if (!b) return <NotFound what="booking" />;
  const p = getProvider(b.providerId);
  const st = CUSTOMER_STATUS[b.status];
  const steps = timeline(b);
  const dead = b.status === "cancelled" || b.status === "declined";

  const bottom =
    b.status === "in_progress" || b.status === "disputed" ? (
      <ConfirmRelease b={b} onDone={() => router.push(`/bookings/${b.id}/review`)} />
    ) : b.status === "quoted" ? (
      <Link href={`/bookings/${b.id}/quotation`} className="btn p l pbtn"><Ic n="receipt" s={18} c="#FFFFFF" />Review quotation · {naira(b.quotation!.amount)}</Link>
    ) : b.status === "awaiting_payment" ? (
      <Link href={`/checkout?booking=${b.id}`} className="btn p l pbtn"><Ic n="lock" s={18} c="#FFFFFF" />Pay {naira(b.quotation!.amount)}</Link>
    ) : b.status === "completed" && !b.review ? (
      <Link href={`/bookings/${b.id}/review`} className="btn p l pbtn"><Ic n="starO" s={18} c="#FFFFFF" />Rate {p.name.split(" ")[0]}</Link>
    ) : b.status === "completed" || dead ? (
      <Link href={`/quote?service=${b.listingSlug}`} className="btn o l">Book again</Link>
    ) : (
      <Link href={`/messages?with=${p.id}`} className="btn p l pbtn"><Ic n="chat" s={18} c="#FFFFFF" />Message {p.name.split(" ")[0]}</Link>
    );
  const note = b.status === "in_progress" ? (b.providerDoneAt ? `${p.name.split(" ")[0]} marked the job done. Check the work, then confirm.` : "Only confirm once you are happy with the work.") : b.status === "disputed" ? "Problem solved? Confirming closes the dispute." : undefined;

  return (
    <MScreen label={`Booking ${b.ref ?? b.id}`} bottom={bottom} bottomNote={note}>
      <AppBar title={`Booking ${b.ref ?? b.id}`} back="/bookings" end={<IconBtn icon="more" label="More" onClick={() => setMenu(true)} />} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <div className="m-card" style={{ padding: 14, display: "flex", gap: 12, alignItems: "center" }}>
          <div className="ph" style={{ width: 60, height: 60, borderRadius: 14, backgroundImage: `url(${coverOf(b)})`, flex: "none" }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <b style={{ font: "600 15px/20px Plus Jakarta Sans" }}>{b.title}</b>
            <div className="small">{fmtDay(b.date)} · {b.address.short}</div>
            <div style={{ marginTop: 6 }}><Badge label={st.label} cls={st.badge} /></div>
          </div>
        </div>
        <DisputeCard b={b} role="customer" />
        <RescheduleCard key={b.id} b={b} role="customer" />
        {dead ? (
          <div className="note"><Ic n="info" s={18} c="#C98A00" /><span>{b.status === "cancelled" ? `Cancelled: ${b.cancelReason ?? "by you"}.` : "This request was declined."} {cancelNote(b)}</span></div>
        ) : (
          <div className="m-card" style={{ padding: 16 }}>
            <ol className="tline" style={{ listStyle: "none" }}>
              {steps.map((s) => (
                <li key={s.title} className={`ti ${s.done ? "d" : s.current ? "c" : ""}`}>
                  <div className="dot">{s.done ? <Ic n="check" s={14} c="#FFFFFF" w={2.6} /> : s.current ? <i style={{ width: 10, height: 10, borderRadius: "50%", background: "#00A896" }} /> : null}</div>
                  <div><b style={s.done || s.current ? undefined : { color: "#98A4B5" }}>{s.title}</b><span>{s.sub}</span></div>
                </li>
              ))}
            </ol>
          </div>
        )}
        <div className="m-card" style={{ padding: 14, display: "flex", gap: 12, alignItems: "center" }}>
          <Avatar src={p.avatar} name={p.name} size={44} />
          <div style={{ flex: 1 }}>
            <b style={{ font: "600 14px/20px Plus Jakarta Sans" }}>{p.name}</b>
            <div className="r"><Star s={12} /><b style={{ fontSize: 12 }}>{rate(p.rating)}</b>· Your provider</div>
          </div>
          <IconBtn icon="chat" label={`Chat with ${p.name}`} href={`/messages?with=${p.id}`} />
        </div>
        {b.quotation ? (
          <div className="m-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="kv" style={{ fontSize: 13 }}><span>Quotation</span><Link href={`/bookings/${b.id}/quotation`} style={{ fontWeight: 600, color: "#00A896" }}>{b.quotation.ref}</Link></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Amount</span><b>{naira(b.quotation.amount)}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Payment</span><b>{paymentLine(b)}</b></div>
          </div>
        ) : null}
        {b.status === "in_progress" ? <div className="note t"><Ic n="lock" s={18} c="#00A896" /><span>{autoReleaseAt(b) ? `Confirm or open a dispute by ${fmtDayTime(autoReleaseAt(b)!)}. After that the payment is released automatically.` : HOLD_RULE}</span></div> : null}
        {["awaiting_payment", "scheduled"].includes(b.status) ? (
          <div className="note"><Ic n="shield" s={18} c="#C98A00" /><span>{CUSTOMER_PAY_RULE} <Link href={reportHref(b.id)} style={{ fontWeight: 700, textDecoration: "underline" }}>Report</Link></span></div>
        ) : null}
        {b.review ? (
          <div className="m-card" style={{ padding: 16 }}>
            <div className="stars">{[1, 2, 3, 4, 5].map((n) => <Star key={n} s={14} c={n <= b.review!.stars ? "#FFB703" : "#DCE3EA"} />)}</div>
            <p className="p" style={{ fontSize: 13, marginTop: 6 }}>“{b.review.text}”</p>
          </div>
        ) : null}
        {!dead && b.status !== "completed" ? (
          <div style={{ display: "flex", justifyContent: "center", gap: 20 }}>
            {["requested", "quoted", "awaiting_payment", "scheduled"].includes(b.status) ? <Link href={`/help?booking=${b.id}&tab=cancel`} style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#D13438" }}>Cancel booking</Link> : null}
            <Link href={`/help?booking=${b.id}`} style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#6B7A90" }}>{canDispute(b) ? "Not happy? Open a dispute" : "Report a problem"}</Link>
          </div>
        ) : null}
      </div>
      <Sheet open={menu} onClose={() => setMenu(false)} title={b.ref ?? b.id}>
        <div className="m-card m-list" style={{ boxShadow: "none", border: "1px solid #EEF2F6" }}>
          <Row icon="chat" title="Message provider" href={`/messages?with=${p.id}`} />
          {b.quotation ? <Row icon="receipt" title="View quotation" href={`/bookings/${b.id}/quotation`} /> : null}
          <Row icon="flag" title={canDispute(b) ? "Open a dispute" : "Report a problem"} href={`/help?booking=${b.id}`} />
          {["requested", "quoted", "awaiting_payment", "scheduled"].includes(b.status) ? <Row icon="close" title="Cancel booking" danger href={`/help?booking=${b.id}&tab=cancel`} /> : null}
        </div>
      </Sheet>
    </MScreen>
  );
}

/* ================= C12 Payment ================= */

export function MPayment({ id }: { id: string }) {
  const { me, db, ready } = useCustomer();
  const { pay, toast } = useActions();
  const [method, setMethod] = useState<"card" | "transfer" | "ussd">("card");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [bad, setBad] = useState(false);
  const returning = usePaymentReturn();
  if (!ready || returning) return <MLoading />;
  // A link to one booking never opens another one's payment.
  const b = db.bookings.find((x) => x.customerId === ME && (id ? x.id === id : x.status === "awaiting_payment"));
  if (!b || !b.quotation) return <NotFound what="payment" />;
  const p = getProvider(b.providerId);
  const paid = Boolean(b.payment);
  const payable = b.status === "awaiting_payment";
  const amount = b.quotation.amount;

  return (
    <MScreen
      label="Payment"
      bottom={
        paid ? (
          <Link href={`/bookings/${b.id}`} className="btn p l pbtn">View booking</Link>
        ) : payable ? (
          <button
            type="button"
            className="btn p l pbtn"
            disabled={busy}
            aria-busy={busy}
            onClick={() => {
              if (needsReceiptEmail(me?.email) && !goodEmail(email)) return setBad(true);
              setBusy(true);
              // Live: the API starts the payment and the page goes to the provider's page (the button frees itself again for people who come back).
              if (LIVE) return void Promise.resolve(pay(b.id, method, email)).then((went) => void setTimeout(() => setBusy(false), went ? 6000 : 0));
              setTimeout(() => {
                pay(b.id, method);
                setBusy(false);
                toast("Payment successful. Your job is booked.");
              }, 1500);
            }}
          >
            <Ic n={busy ? "refresh" : "lock"} s={18} c="#FFFFFF" />
            {busy ? "Processing…" : `Pay ${naira(amount)} with ${PAY_NAME}`}
          </button>
        ) : (
          <Link href={`/bookings/${b.id}`} className="btn o l">Back to booking</Link>
        )
      }
      bottomNote={payable ? `Secured by ${PAY_NAME}` : undefined}
    >
      <AppBar title="Payment" back={`/bookings/${b.id}`} />
      <div className="m-body" style={{ paddingTop: 10, alignItems: "stretch" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 8 }}>
          <div style={{ width: 76, height: 76, borderRadius: "50%", background: "#E6F6F4", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 0 10px rgba(0,168,150,.08)" }}>
            <Ic n={paid ? "check" : "lock"} s={32} c="#00A896" w={2.6} />
          </div>
          <h1 className="h2" style={{ marginTop: 10 }}>{paid ? "Payment received" : payable ? "Pay to book your job" : "Nothing to pay yet"}</h1>
          <p className="p" style={{ fontSize: 13 }}>
            {paid ? (b.payment?.status === "held" ? `Your job is booked. ${HOLD_RULE}` : `Paid ${naira(amount)} via ${PAY_NAME} · ${b.payment?.ref}`) : payable ? `You accepted the quotation. ${HOLD_RULE}` : "You pay when you accept a quotation. Alihome holds it until you confirm the job is done."}
          </p>
        </div>
        <div className="m-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="kv" style={{ fontSize: 14 }}><span>Service</span><b>{b.title}</b></div>
          <div className="kv" style={{ fontSize: 14 }}><span>Provider</span><b>{p.name}</b></div>
          <div className="kv" style={{ fontSize: 14 }}><span>Quotation</span><b>{b.quotation.ref}</b></div>
          <div className="kv" style={{ fontSize: 14 }}><span>Booking</span><b>{b.ref ?? b.id}</b></div>
          {b.payment ? <div className="kv" style={{ fontSize: 14 }}><span>Payment</span><Badge label={PAYMENT_STATUS[b.payment.status].label} cls={PAYMENT_STATUS[b.payment.status].badge} /></div> : null}
          <div className="hr" />
          <div className="kv"><b style={{ fontSize: 15 }}>{paid ? "Total paid" : "Total to pay"}</b><b style={{ font: "800 22px/28px Plus Jakarta Sans" }}>{naira(amount)}</b></div>
        </div>
        {payable ? (
          <>
            <div>
              <span className="m-label">Pay with</span>
              <div className="inp f" style={{ height: 64 }}>
                <div style={{ width: 40, height: 40, borderRadius: 12, background: PAY_TINT, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", font: "800 13px/16px Plus Jakarta Sans" }} aria-hidden="true">{PAY_MARK}</div>
                <div style={{ flex: 1, lineHeight: "18px" }}><b>{PAY_NAME}</b><div className="small">Card, bank transfer or USSD</div></div>
                <div className="radio2 a" aria-hidden="true" />
              </div>
              <div className="m-seg" style={{ marginTop: 10 }} role="radiogroup" aria-label="Payment method">
                {(["card", "transfer", "ussd"] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={method === m} className={method === m ? "a" : ""} onClick={() => setMethod(m)}>{m === "ussd" ? "USSD" : m[0].toUpperCase() + m.slice(1)}</button>
                ))}
              </div>
            </div>
            <div className="note"><Ic n="shield" s={18} c="#C98A00" /><span>{CUSTOMER_PAY_RULE} <Link href={reportHref(b.id)} style={{ fontWeight: 700, textDecoration: "underline" }}>Report</Link></span></div>
            {needsReceiptEmail(me?.email) ? <ReceiptEmail value={email} onChange={(v) => { setEmail(v); setBad(false); }} error={bad} /> : null}
            <div className="note t"><Ic n="lock" s={18} c="#00A896" /><span>Processed securely by {PAY_NAME}. {REFUND_RULE}</span></div>
          </>
        ) : null}
      </div>
    </MScreen>
  );
}

/* ================= C13 Rate ================= */

const TAGS = ["On time", "Very thorough", "Friendly", "Good value", "Left it spotless"];
const WORDS = ["", "Poor", "Fair", "Good", "Great", "Excellent!"];

export function MReview({ id }: { id: string }) {
  const { db, ready } = useCustomer();
  const { review } = useActions();
  const router = useRouter();
  const [stars, setStars] = useState(5);
  const [tags, setTags] = useState<string[]>(["On time", "Very thorough", "Left it spotless"]);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const file = useRef<HTMLInputElement>(null);
  if (!ready) return <MLoading />;
  const b = db.bookings.find((x) => x.id === id && x.customerId === ME);
  if (!b) return <NotFound what="booking" />;
  const p = getProvider(b.providerId);
  const first = p.name.split(" ")[0];
  if (b.review) {
    return (
      <MScreen label="Review" bottom={<Link href="/bookings?tab=completed" className="btn p l pbtn">Done</Link>}>
        <AppBar title="Rate your service" back={`/bookings/${b.id}`} />
        <Empty icon="starO" title={`You rated ${first} ${b.review.stars}/5`} body={`“${b.review.text}”`} />
      </MScreen>
    );
  }
  return (
    <MScreen
      label="Rate your service"
      bottom={
        <ActButton className="btn p l pbtn" act={() => review(b.id, { stars, tags, text: text.trim() || `${WORDS[stars].replace("!", "")} service from ${first}.`, photos })} done={`Thanks! Your review helps others choose ${first}.`} then={() => router.push(`/bookings/${b.id}`)}>
          Submit review
        </ActButton>
      }
    >
      <AppBar title="Rate your service" back={`/bookings/${b.id}`} end={<Link href="/bookings" className="txt">Later</Link>} />
      <div className="m-body" style={{ paddingTop: 10 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, textAlign: "center" }}>
          <Avatar src={p.avatar} name={p.name} size={88} verified />
          <h1 className="h2" style={{ marginTop: 8 }}>How was {first}?</h1>
          <p className="small" style={{ fontSize: 13 }}>{b.title} · {fmtShort(b.date)}</p>
          <div className="stars" role="radiogroup" aria-label="Rating" style={{ gap: 8, marginTop: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setStars(n)}>
                <Star s={38} c={n <= stars ? "#FFB703" : "#DCE3EA"} />
              </button>
            ))}
          </div>
          <b style={{ font: "600 14px/20px Plus Jakarta Sans", color: "#00A896" }}>{WORDS[stars]}</b>
        </div>
        <div>
          <span className="m-label">What went well?</span>
          <div className="chips">
            {TAGS.map((t) => {
              const on = tags.includes(t);
              return <button key={t} type="button" aria-pressed={on} className={`fchip ${on ? "t" : ""}`} onClick={() => setTags((x) => (on ? x.filter((y) => y !== t) : [...x, t]))}>{t}</button>;
            })}
          </div>
        </div>
        <div>
          <label className="m-label" htmlFor="r-text">Write a review</label>
          <textarea id="r-text" className="ta" style={{ width: "100%", height: 104, resize: "none", outline: "none", display: "block" }} value={text} onChange={(e) => setText(e.target.value)} placeholder={`${first} was punctual and left the kitchen and bathrooms spotless. Will book again.`} maxLength={600} />
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <input ref={file} type="file" accept="image/*" multiple className="sr-only" aria-label="Add photos" onChange={(e) => { readFiles(e.target.files, 4 - photos.length, (u) => setPhotos((x) => [...x, ...u])); e.target.value = ""; }} />
          {photos.map((src, i) => (
            <div key={i} className="thumb" style={{ width: 72, height: 72, backgroundImage: `url(${src})` }}>
              <button type="button" className="x2" aria-label="Remove photo" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))}><Ic n="close" s={12} c="#FFFFFF" w={2.4} /></button>
            </div>
          ))}
          {photos.length < 4 ? <button type="button" className="upl" style={{ width: 72, height: 72 }} onClick={() => file.current?.click()}><Ic n="camera" s={20} c="#00A896" />Photo</button> : null}
        </div>
      </div>
    </MScreen>
  );
}

/* ================= C14 Get help ================= */

/** Any booking can be reported (a provider may ask for cash before the job is booked); these are listed first. */
const STARTED = ["in_progress", "disputed", "completed", "scheduled"];
const PROBLEMS = ["Provider did not show up", "Work was incomplete or poor", "Damage to property", OFF_PLATFORM_REASON, "Something else"];
const CANCEL = ["My plans changed", "Found another provider", "The date doesn't work anymore", "Something else"];

export function MHelp() {
  const { db, ready } = useCustomer();
  const { complain, cancel, toast } = useActions();
  const params = useSearchParams();
  const router = useRouter();
  const [tab, setTab] = useState<"cancel" | "complaint">(params.get("tab") === "cancel" ? "cancel" : "complaint");
  const [bookingId, setBookingId] = useState(params.get("booking") ?? "");
  const [reason, setReason] = useState(params.get("reason") === "off-platform" ? OFF_PLATFORM_REASON : PROBLEMS[1]);
  const [want, setWant] = useState<DisputeWant>("fix");
  const [cReason, setCReason] = useState(CANCEL[0]);
  const [details, setDetails] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [pick, setPick] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  if (!ready) return <MLoading />;

  const mine = db.bookings.filter((b) => b.customerId === ME);
  const options = tab === "cancel" ? mine.filter((b) => ["requested", "quoted", "awaiting_payment", "scheduled"].includes(b.status)) : [...mine].sort((a, z) => Number(STARTED.includes(z.status)) - Number(STARTED.includes(a.status)));
  const b = options.find((x) => x.id === bookingId) ?? options[0];
  const p = b ? getProvider(b.providerId) : null;
  const myComplaints = db.complaints.filter((c) => db.bookings.some((b) => b.id === c.bookingId && b.customerId === ME));

  /** Unhappy with a job whose payment is still held: the complaint becomes a dispute. */
  const dispute = Boolean(b && tab === "complaint" && canDispute(b) && reason !== OFF_PLATFORM_REASON);

  const submit = async () => {
    if (!b || busy) return;
    setBusy(true);
    try {
      await send(b);
    } finally {
      setBusy(false);
    }
  };
  const send = async (b: Booking) => {
    if (tab === "complaint") {
      if (details.trim().length < 10) return setErr("Tell us what happened so we can help quickly.");
      const id = await complain({ bookingId: b.id, reason, details: details.trim(), photos, want: dispute ? want : undefined });
      if (!id) return;
      if (dispute) {
        toast(`Dispute ${id} opened. Your payment stays held.`);
        return router.push(`/bookings/${b.id}`);
      }
      toast(`Complaint ${id} submitted. We'll reply within 24 hours.`);
      setDetails("");
      setPhotos([]);
    } else {
      if (!(await cancel(b.id, cReason))) return;
      toast(`${b.ref ?? b.id} cancelled. ${b.payment ? `${naira(b.payment.amount)} will be refunded.` : "Nothing was charged."}`);
      router.push("/bookings?tab=cancelled");
    }
  };

  return (
    <MScreen
      label="Get help"
      bottom={
        b ? (
          <button type="button" className="btn l" style={{ background: tab === "cancel" ? "#D13438" : "#0B1F3A", color: "#fff" }} disabled={busy} onClick={submit}>
            {tab === "cancel" ? "Cancel booking" : dispute ? "Open dispute" : "Submit complaint"}
          </button>
        ) : undefined
      }
      bottomNote={b ? (tab === "cancel" ? b.payment ? `You get ${naira(b.payment.amount)} back in full.` : "Cancelling before the job starts is free." : dispute ? `${naira(b.payment!.amount)} stays held until we decide.` : "Our support team replies by email and in-app.") : undefined}
    >
      <AppBar title="Get help" back={b ? `/bookings/${b.id}` : "/account"} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <div className="m-seg" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "cancel"} className={tab === "cancel" ? "a" : ""} onClick={() => { setTab("cancel"); setErr(""); }}>Cancel booking</button>
          <button type="button" role="tab" aria-selected={tab === "complaint"} className={tab === "complaint" ? "a" : ""} onClick={() => { setTab("complaint"); setErr(""); }}>Submit a complaint</button>
        </div>
        {!b || !p ? (
          <Empty icon="calendar" title={tab === "cancel" ? "Nothing to cancel" : "No bookings to report"} body={tab === "cancel" ? "Only bookings that haven't started can be cancelled." : "Complaints are linked to a booking."} />
        ) : (
          <>
            <button type="button" className="m-card" style={{ padding: 12, display: "flex", gap: 12, alignItems: "center", textAlign: "left" }} onClick={() => setPick(true)} aria-label="Change booking">
              <div className="ph" style={{ width: 52, height: 52, borderRadius: 12, backgroundImage: `url(${coverOf(b)})`, flex: "none" }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <b style={{ font: "600 14px/20px Plus Jakarta Sans" }}>{b.title}</b>
                <div className="small">{b.ref ?? b.id} · {p.name}</div>
              </div>
              {options.length > 1 ? <Ic n="chevronDown" s={18} c="#6B7A90" /> : null}
            </button>
            <div>
              <span className="m-label">{tab === "cancel" ? "Why are you cancelling?" : "What went wrong?"}</span>
              <div className="list" role="radiogroup">
                {(tab === "cancel" ? CANCEL : PROBLEMS).map((r) => {
                  const on = (tab === "cancel" ? cReason : reason) === r;
                  return (
                    <button key={r} type="button" role="radio" aria-checked={on} className={`row ${on ? "sel" : ""}`} style={{ height: 52 }} onClick={() => (tab === "cancel" ? setCReason(r) : setReason(r))}>
                      <span className={`radio2 ${on ? "a" : ""}`} aria-hidden="true" />
                      <span style={{ font: "500 14px/20px Plus Jakarta Sans" }}>{r}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            {dispute ? (
              <div>
                <span className="m-label">What would make it right?</span>
                <div className="list" role="radiogroup" aria-label="What would make it right?">
                  {(Object.keys(WANTS) as DisputeWant[]).map((w) => (
                    <button key={w} type="button" role="radio" aria-checked={want === w} className={`row ${want === w ? "sel" : ""}`} style={{ height: 52 }} onClick={() => setWant(w)}>
                      <span className={`radio2 ${want === w ? "a" : ""}`} aria-hidden="true" />
                      <span style={{ font: "500 14px/20px Plus Jakarta Sans" }}>{WANTS[w]}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {tab === "complaint" ? (
              <>
                <div>
                  <label className="m-label" htmlFor="h-details">Tell us more</label>
                  <textarea id="h-details" className="ta" style={{ width: "100%", height: 96, resize: "none", outline: "none", display: "block", borderColor: err ? "#E5484D" : undefined }} value={details} onChange={(e) => { setDetails(e.target.value); setErr(""); }} placeholder={reason === OFF_PLATFORM_REASON ? "The provider asked me to pay cash after the job." : "Two cushions still have stains and the provider left early."} maxLength={800} />
                  {err ? <p className="err-text">{err}</p> : null}
                </div>
                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <input ref={file} type="file" accept="image/*" multiple className="sr-only" aria-label="Add evidence photos" onChange={(e) => { void readImages(e.target.files, EVIDENCE_MAX - photos.length, EVIDENCE_PX).then((u) => setPhotos((x) => [...x, ...u].slice(0, EVIDENCE_MAX))); e.target.value = ""; }} />
                  {photos.map((src, i) => <div key={i} className="thumb" style={{ width: 64, height: 64, backgroundImage: `url(${src})` }} />)}
                  <button type="button" className="upl" style={{ width: 64, height: 64 }} onClick={() => file.current?.click()} aria-label="Add photos as evidence"><Ic n="camera" s={20} c="#00A896" /></button>
                  <span className="small" style={{ fontSize: 13 }}>Add photos as evidence (optional)</span>
                </div>
              </>
            ) : null}
          </>
        )}
        {myComplaints.length ? (
          <section>
            <span className="m-label">Your complaints</span>
            <ul className="m-card m-list" style={{ listStyle: "none" }}>
              {myComplaints.map((c) => (
                <li key={c.id} style={{ padding: "12px 16px", display: "flex", gap: 10, alignItems: "center" }}>
                  <div style={{ flex: 1 }}>
                    <b style={{ font: "600 13px/18px Plus Jakarta Sans" }}>{c.id} · {c.reason}</b>{c.dispute ? <Link href={`/bookings/${c.bookingId}`} className="small" style={{ display: "block", color: "#00A896", fontWeight: 600 }}>View dispute</Link> : null}
                    <div className="small">{c.bookingId} · {fmtAgo(c.at)}</div>
                  </div>
                  <Badge label={c.status === "open" ? "Open" : c.status === "resolved" ? "Resolved" : "In review"} cls={c.status === "resolved" ? "b-gray" : "b-amber"} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      <Sheet open={pick} onClose={() => setPick(false)} title="Choose a booking">
        <div className="list">
          {options.map((o) => (
            <button key={o.id} type="button" className={`row ${o.id === b?.id ? "sel" : ""}`} style={{ height: "auto", padding: "12px 14px" }} onClick={() => { setBookingId(o.id); setPick(false); }}>
              <div className="rt" style={{ textAlign: "left" }}><b>{o.title}</b><span>{o.id} · {getProvider(o.providerId).name} · {CUSTOMER_STATUS[o.status].label}</span></div>
            </button>
          ))}
        </div>
      </Sheet>
    </MScreen>
  );
}

/* ================= C15 Notifications ================= */

const N_ICON: Record<Notification["kind"], [IconName, string, string]> = {
  quote: ["receipt", "#E6F6F4", "#00A896"],
  message: ["chat", "#EAF1FC", "#2D6CDF"],
  booking: ["check", "#E6F6F4", "#00A896"],
  payment: ["card", "#FFF4D6", "#C98A00"],
  offer: ["sparkles", "#FFF4D6", "#C98A00"],
  review: ["starO", "#EEF2F6", "#5B6B82"],
  request: ["send", "#FFF4D6", "#C98A00"],
  payout: ["wallet", "#E6F6F4", "#00A896"],
  complaint: ["flag", "#FDECEC", "#D13438"],
};

export function NotificationList({ audience, tabs }: { audience: "customer" | "provider"; tabs?: "customer" | "provider" }) {
  const { state } = useStore();
  const { readNotification, readAll } = useActions();
  const router = useRouter();
  const [f, setF] = useState<"all" | "bookings" | "offers">("all");
  const all = state.db.notifications.filter((n) => n.audience === audience);
  const list = all.filter((n) => f === "all" || (f === "offers" ? n.kind === "offer" : n.kind !== "offer"));
  const today = list.filter((n) => new Date(n.at).toDateString() === new Date().toDateString());
  const earlier = list.filter((n) => !today.includes(n));
  const unread = all.filter((n) => !n.read).length;

  const group = (title: string, items: Notification[]) =>
    items.length ? (
      <section key={title}>
        <h2 className="m-caps" style={{ margin: "6px 0 4px" }}>{title}</h2>
        <ul style={{ listStyle: "none" }} className="m-list">
          {items.map((n) => {
            const [icon, bg, fg] = N_ICON[n.kind];
            return (
              <li key={n.id}>
                <button type="button" onClick={() => { readNotification(n.id); router.push(n.href); }} style={{ display: "flex", gap: 12, padding: "14px 0", width: "100%", textAlign: "left" }}>
                  <span className="ibox" style={{ width: 40, height: 40, borderRadius: 12, background: bg }}><Ic n={icon} s={18} c={fg} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <b style={{ font: `${n.read ? 600 : 700} 14px/20px Plus Jakarta Sans` }}>{n.title}</b>
                      <span className="small" style={{ flex: "none" }}>{fmtAgo(n.at)}</span>
                    </span>
                    <span className="small" style={{ display: "block", fontSize: 13, lineHeight: "18px" }}>{n.body}</span>
                  </span>
                  {!n.read ? <span className="m-dot" style={{ marginTop: 8 }} aria-label="Unread" /> : <span style={{ width: 8 }} />}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    ) : null;

  return (
    <MScreen tabs={tabs} label="Notifications">
      <AppBar title="Notifications" back={audience === "customer" ? "/" : "/provider"} end={<IconBtn icon="settings" label="Notification settings" href={audience === "customer" ? "/account#notifications" : "/provider/profile"} />} />
      <div className="m-body" style={{ paddingTop: 6, gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {(audience === "customer" ? (["all", "bookings", "offers"] as const) : (["all"] as const)).map((x) => (
            <button key={x} type="button" className={`m-pill ${f === x ? "a" : ""}`} onClick={() => setF(x)}>{x[0].toUpperCase() + x.slice(1)}</button>
          ))}
          <button type="button" style={{ marginLeft: "auto", font: "600 13px/18px Plus Jakarta Sans", color: unread ? "#00A896" : "#98A4B5" }} disabled={!unread} onClick={() => readAll(audience)}>Mark all read</button>
        </div>
        <PushOffer role={audience} />
        {list.length === 0 ? <Empty icon="bell" title="You're all caught up" body="Quotations, booking updates and offers show up here." /> : null}
        {group("Today", today)}
        {group("Earlier", earlier)}
      </div>
    </MScreen>
  );
}

export function MNotifications() {
  const { ready } = useCustomer();
  if (!ready) return <MLoading tabs="customer" />;
  return <NotificationList audience="customer" tabs="customer" />;
}

/* ================= C16 Profile ================= */

export function MProfile() {
  const { me, db, ready, state } = useCustomer();
  const { signOut, setNotify, saveAddress, removeAddress, setDefaultAddress, resetDemo, toast } = useActions();
  const router = useRouter();
  const params = useSearchParams();
  const [edit, setEdit] = useState(false);
  const [safety, setSafety] = useState(false);
  const [addr, setAddr] = useState<null | { id?: string; label: string; line: string; area: string }>(params.get("add") ? { label: "", line: "", area: "Lekki" } : null);
  const [list, setList] = useState(false);
  const PROFILE_AREAS = useAreas();
  const toProvider = useSwitchAccount("customer");
  if (!ready || !me) return <MLoading tabs="customer" />;
  const mine = db.bookings.filter((b) => b.customerId === ME);
  const reviewsCount = mine.filter((b) => b.review).length;

  return (
    <MScreen tabs="customer" label="Profile">
      <AppBar title="Profile" back={false} end={<IconBtn icon="edit" label="Edit profile" onClick={() => setEdit(true)} />} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
          <ProfilePhoto as="customer" src={me.avatar} name={me.name} size={64} />
          <div style={{ minWidth: 0 }}>
            <h2 style={{ font: "700 20px/26px Plus Jakarta Sans" }}>{me.name}</h2>
            <div className="small" style={{ fontSize: 13 }}>{me.phone}</div>
            <div className="small" style={{ fontSize: 13 }}>{me.email}</div>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          {[
            [String(mine.length), "Bookings", "/bookings"],
            [String(reviewsCount), "Reviews", "/bookings?tab=completed"],
            [state.location, "State", "/location?next=/account"],
          ].map(([v, l, href]) => (
            <Link key={l} href={href} className="m-card" style={{ padding: "14px 8px", textAlign: "center" }}>
              <b style={{ display: "block", font: "800 18px/24px Plus Jakarta Sans" }}>{v}</b>
              <span className="small">{l}</span>
            </Link>
          ))}
        </div>
        <section id="addresses">
          <div className="sh" style={{ marginBottom: 10 }}>
            <h2 className="m-sec-t" style={{ fontSize: 16 }}>Saved addresses</h2>
            <button type="button" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }} onClick={() => setAddr({ label: "", line: "", area: state.area })}>+ Add new</button>
          </div>
          <div className="m-scroll-x" style={{ gap: 12, paddingBottom: 6 }}>
            {db.addresses.map((a) => (
              <button key={a.id} type="button" className="m-card" style={{ width: 230, flex: "none", padding: 14, textAlign: "left", display: "flex", flexDirection: "column", gap: 6, boxShadow: a.primary ? "inset 0 0 0 1.5px #00A896,0 8px 24px rgba(11,31,58,.06)" : undefined }} onClick={() => setAddr({ id: a.id, label: a.label, line: a.line, area: a.area })}>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Ic n={a.icon} s={18} c="#00A896" />
                  <b style={{ font: "700 14px/20px Plus Jakarta Sans", flex: 1 }}>{a.label}</b>
                  {a.primary ? <span className="badge b-teal">Default</span> : null}
                </span>
                <span className="small" style={{ fontSize: 12 }}>{a.line}</span>
              </button>
            ))}
          </div>
        </section>
        <section id="notifications" className="m-card" style={{ padding: "6px 16px" }} aria-label="Notification settings">
          <DeviceNotifySettings role="customer" />
          {([["email", "Booking updates by email"], ["offers", "Offers and promotions"]] as const).map(([k, l]) => (
            <label key={k} className="kv" style={{ padding: "12px 0", cursor: "pointer", fontSize: 14 }}>
              <b style={{ fontWeight: 600 }}>{l}</b>
              <input type="checkbox" role="switch" className="sr-only" checked={state.notify[k]} onChange={(e) => setNotify({ ...state.notify, [k]: e.target.checked })} />
              <span className={`sw-t ${state.notify[k] ? "" : "off"}`} aria-hidden="true" />
            </label>
          ))}
        </section>
        <div className="m-card m-list" style={{ overflow: "hidden" }}>
          <Row icon="home" title="Saved addresses" sub={db.addresses.length === 1 ? "1 address" : `${db.addresses.length} addresses`} onClick={() => setList(true)} />
          <Row icon="card" title="Payment history" sub="Payment receipts" href="/bookings?tab=completed" />
          <Row icon="bell" title="Notifications" sub="In-app, push and email" href="/notifications" />
          <Row icon="map" title="My state" sub={`${state.location} · ${state.area}`} href="/location?next=/account" />
          <Row icon="flag" title="Help & complaints" sub="Report a problem with a booking" href="/help" />
          <Row icon="chat" title="Contact support" href="/support" />
          <Row icon="lock" title="Privacy & security" sub="Sign out everywhere, delete account" onClick={() => setSafety(true)} />
          <Row icon="file" title="Terms & privacy policy" href="/terms" />
          {toProvider.can ? (
            <Row icon="briefcase" title={toProvider.busy ? "Switching…" : "Switch to provider"} sub="Open your provider account. No new code needed." onClick={() => void toProvider.go()} />
          ) : (
            <Row icon="briefcase" title="Become a provider" sub="Earn with Alihome · provider log in" href="/become-a-provider" />
          )}
          {LIVE ? null : <Row icon="refresh" title="Reset demo data" sub="Restore the sample bookings and chats" onClick={() => { resetDemo(); toast("Demo data restored"); }} />}
          <Row icon="logout" title="Log out" danger onClick={() => { signOut(); toast("You are signed out"); router.push("/"); }} />
        </div>
      </div>

      <Sheet open={edit} onClose={() => setEdit(false)} title="Edit profile">
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <NameField as="customer" value={me.name} idp="pf" />
          <ContactField as="customer" kind="phone" value={me.phone} idp="pf" />
          <ContactField as="customer" kind="email" value={me.email} idp="pf" />
        </div>
      </Sheet>
      <Sheet open={safety} onClose={() => setSafety(false)} title="Privacy & security"><AccountSafety as="customer" /></Sheet>

      <Sheet open={Boolean(addr)} onClose={() => setAddr(null)} title={addr?.id ? "Edit address" : "Add address"}>
        {addr ? (
          <form
            style={{ display: "flex", flexDirection: "column", gap: 14 }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!addr.label.trim() || addr.line.trim().length < 6) return toast("Add a name and the full street address");
              const prev = db.addresses.find((a) => a.id === addr.id);
              saveAddress({ id: addr.id ?? uid(), label: addr.label.trim(), line: addr.line.trim(), short: addr.line.split(",").pop()!.trim(), area: addr.area, icon: prev?.icon ?? (/office|work/i.test(addr.label) ? "building" : "home"), primary: prev?.primary ?? db.addresses.length === 0 });
              setAddr(null);
              toast("Address saved");
            }}
          >
            <div>
              <label className="m-label" htmlFor="addr-l">Name</label>
              <div className="inp"><input id="addr-l" value={addr.label} onChange={(e) => setAddr({ ...addr, label: e.target.value })} placeholder="Home, Office, Mum's house" maxLength={30} /></div>
            </div>
            <div>
              <label className="m-label" htmlFor="addr-s">Street address</label>
              <div className="inp"><input id="addr-s" value={addr.line} onChange={(e) => setAddr({ ...addr, line: e.target.value })} placeholder="12 Admiralty Way, Lekki Phase 1" maxLength={120} autoComplete="street-address" /></div>
            </div>
            <div>
              <label className="m-label" htmlFor="addr-a">Area</label>
              <div className="inp"><select id="addr-a" value={addr.area} onChange={(e) => setAddr({ ...addr, area: e.target.value })}>{(PROFILE_AREAS.includes(addr.area) ? PROFILE_AREAS : [addr.area, ...PROFILE_AREAS]).map((a) => <option key={a}>{a}</option>)}</select></div>
            </div>
            <button type="submit" className="btn p l pbtn">Save address</button>
            {addr.id ? (
              <div style={{ display: "flex", gap: 10 }}>
                {!db.addresses.find((a) => a.id === addr.id)?.primary ? <button type="button" className="btn o" style={{ flex: 1, height: 44 }} onClick={() => { setDefaultAddress(addr.id!); setAddr(null); toast("Default address updated"); }}>Set as default</button> : null}
                <button type="button" className="btn d" style={{ flex: 1, height: 44 }} onClick={() => { removeAddress(addr.id!); setAddr(null); toast("Address removed"); }}>Remove</button>
              </div>
            ) : null}
          </form>
        ) : null}
      </Sheet>

      <Sheet open={list} onClose={() => setList(false)} title="Saved addresses">
        <div className="list">
          {db.addresses.map((a) => (
            <button key={a.id} type="button" className={`row ${a.primary ? "sel" : ""}`} style={{ height: "auto", padding: "12px 14px" }} onClick={() => { setList(false); setAddr({ id: a.id, label: a.label, line: a.line, area: a.area }); }}>
              <div className="rp"><Ic n={a.icon} s={18} c="#00A896" /></div>
              <div className="rt" style={{ textAlign: "left" }}><b>{a.label}</b><span>{a.line}</span></div>
              <Ic n="chevronRight" s={18} c="#98A4B5" />
            </button>
          ))}
          <button type="button" className="btn g" onClick={() => { setList(false); setAddr({ label: "", line: "", area: state.area }); }}><Ic n="plus" s={16} c="#00A896" />Add new address</button>
        </div>
      </Sheet>
    </MScreen>
  );
}

function NotFound({ what }: { what: string }) {
  return (
    <MScreen>
      <AppBar title="" back="/bookings" />
      <Empty icon="search" title={`We couldn't find that ${what}`} body="It may have been removed or belong to another account." action={<Link href="/bookings" className="btn s">My bookings</Link>} />
    </MScreen>
  );
}

