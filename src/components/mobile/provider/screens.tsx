"use client";

import { ActButton } from "@/components/design/act-button";
import { DeclineButton } from "@/components/design/decline-button";
import { DeviceNotifySettings } from "@/components/design/notify-settings";
import { TypingBubble } from "@/components/design/typing-bubble";
import { sendTyping, useTyping } from "@/lib/typing";
import { AccountSafety, ContactField, NameField, ProfilePhoto } from "@/components/account/profile";
import { CancelJob, RescheduleCard } from "@/components/design/job-changes";
import { toCsv } from "@/lib/csv";
import { SERVICE_STATE, ServiceControls } from "@/components/provider/service-state";
import { ApiError, LIVE, api } from "@/lib/api/client";
import Link from "next/link";
import { DisputeCard, EvidencePhotos } from "@/components/design/dispute-card";
import { ChatWarning } from "@/components/design/chat-warning";
import { AddBank, PayoutAccounts } from "@/components/provider/add-bank";
import { RemindPay } from "@/components/provider/remind-pay";
import { ServiceSetup } from "@/components/provider/service-setup";
import { WorkEditor, workError } from "@/components/provider/work-editor";
import { PROVIDER_PAY_RULE } from "@/lib/policy";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Star } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import { InboxLink } from "@/components/design/inbox-link";
import { AppBar, Avatar, Badge, Empty, IconBtn, MLoading, MScreen, Row, Sheet } from "@/components/mobile/kit";
import { NotificationList } from "@/components/mobile/customer/private";
import { useCategories, useServiceAreas, useStates } from "@/lib/live";
import type { Booking, ProviderService, Work } from "@/lib/data/types";
import { COMMISSION, PROVIDER_STATUS, autoReleaseAt, jobDate, providerNet, customerOf, fmtAgo, fmtClock, fmtDay, fmtShort, fmtTime, fmtWhen, joinDateTime, naira, threadId, rate } from "@/lib/data/view";
import { readFiles } from "@/lib/files";
import { PRO, uid, useActions, useStore, useSwitchToCustomer, walletSummary } from "@/lib/store";

function useProviderData() {
  const { state } = useStore();
  const db = state.db;
  const jobs = db.bookings.filter((b) => b.providerId === PRO);
  return { db, ready: state.hydrated, jobs, p: db.provider };
}


function Toggle({ on, onChange, label, dark }: { on: boolean; onChange: (v: boolean) => void; label: string; dark?: boolean }) {
  return (
    <label style={{ cursor: "pointer", display: "flex" }}>
      <input type="checkbox" role="switch" className="sr-only" checked={on} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span className={`sw-t ${on ? "" : "off"}`} style={dark && !on ? { background: "rgba(255,255,255,.25)" } : undefined} aria-hidden="true" />
    </label>
  );
}

/* ================= P03 Home ================= */

export function PHome() {
  const { db, ready, jobs, p } = useProviderData();
  const { setProvider, toast } = useActions();
  const router = useRouter();
  const [greet, setGreet] = useState("Good morning");
  useEffect(() => {
    const h = new Date().getHours();
    setGreet(h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");
  }, []);
  useEffect(() => {
    if (ready && p.verification !== "approved") router.replace(p.verification === "submitted" ? "/provider/verification" : "/provider/join");
  }, [ready, p.verification, router]);
  if (!ready || p.verification !== "approved") return <MLoading tabs="provider" />;
  const requests = jobs.filter((b) => b.status === "requested" || b.status === "quoted").sort((a, b) => b.events[0].at.localeCompare(a.events[0].at));
  const active = jobs.filter((b) => b.status === "scheduled" || b.status === "in_progress");
  const unread = db.notifications.filter((n) => n.audience === "provider" && !n.read).length;

  return (
    <MScreen tabs="provider" wash label="Provider home">
      <div className="hdr" style={{ padding: "8px 24px 0" }}>
        <div className="top">
          <Logo scale={1.1} href="/provider" />
          <div className="acts">
            <Link href="/provider/notifications" className="bell" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
              <Ic n="bell" s={20} c="#0B1F3A" />
              {unread ? <i /> : null}
            </Link>
            <InboxLink side="provider" />
          </div>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <Avatar src={p.avatar} name={p.name} size={48} />
          <div>
            <h1 style={{ font: "700 20px/26px Plus Jakarta Sans" }}>{greet}, {p.name.split(" ")[0]}</h1>
            <p className="small" style={{ fontSize: 13 }}>{[p.business, p.areas[0]].filter(Boolean).join(" · ")}</p>
          </div>
          <span className="badge b-navy" style={{ marginLeft: "auto", flex: "none" }}>Provider</span>
        </div>
      </div>
      <div className="m-body" style={{ paddingTop: 18 }}>
        <ServiceSetup mobile />
        <div style={{ borderRadius: 20, padding: "16px 18px", background: "linear-gradient(135deg,#0B1F3A,#13406A)", color: "#fff", display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ flex: 1 }}>
            <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>{p.available ? "You're available" : "You're offline"}</b>
            <div style={{ font: "400 12px/16px Plus Jakarta Sans", color: "rgba(255,255,255,.7)" }}>{!p.areas.length ? "Customers find you once a service of yours is live" : p.available ? `Customers in ${p.areas.length} areas can send you requests` : "New requests are paused until you're back"}</div>
          </div>
          <Toggle dark on={p.available} label="Available for requests" onChange={(v) => { setProvider({ available: v }); toast(v ? "You're available for new requests" : "New requests paused"); }} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          {[
            [String(requests.filter((b) => b.status === "requested").length), "New requests", "/provider/jobs?tab=requests"],
            [String(active.length), "Active jobs", "/provider/jobs"],
            [rate(p.rating), "Rating", "/provider/profile"],
          ].map(([v, l, href]) => (
            <Link key={l} href={href} className="m-card" style={{ padding: "12px 14px" }}>
              <b style={{ display: "block", font: "800 22px/28px Plus Jakarta Sans" }}>{v}</b>
              <span className="small">{l}</span>
            </Link>
          ))}
        </div>
        <section>
          <div className="sh" style={{ marginBottom: 12 }}>
            <h2 className="m-sec-t">Job requests</h2>
            <Link href="/provider/jobs?tab=requests" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>See all</Link>
          </div>
          {requests.length === 0 ? <Empty icon="briefcase" title="No new requests" body={p.available ? "New requests from customers in your areas show up here." : "Turn on availability to receive requests."} /> : null}
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 12 }}>
            {requests.slice(0, 4).map((b) => <RequestCard key={b.id} b={b} />)}
          </ul>
        </section>
        {active.length ? (
          <section>
            <div className="sh" style={{ marginBottom: 12 }}>
              <h2 className="m-sec-t">Upcoming jobs</h2>
              <Link href="/provider/jobs" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }}>My jobs</Link>
            </div>
            <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 12 }}>
              {active.slice(0, 3).map((b) => <JobCard key={b.id} b={b} />)}
            </ul>
          </section>
        ) : null}
      </div>
    </MScreen>
  );
}

function RequestCard({ b }: { b: Booking }) {
  const db = useStore().state.db;
  const c = customerOf(db, b);
  const st = b.status === "quoted" ? { label: "Quote sent", badge: "b-blue" } : db.messages.some((m) => m.threadId === threadId(c.id, PRO) && m.from === "provider" && m.at > b.events[0].at) ? { label: "Chatting", badge: "b-blue" } : { label: "New", badge: "b-amber" };
  return (
    <li className="m-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Avatar src={c.avatar} name={c.name} size={42} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{b.title}</b>
          <div className="small">{c.name} · {b.address.short}</div>
        </div>
        <Badge label={st.label} cls={st.badge} />
      </div>
      <div style={{ display: "flex", gap: 16 }}>
        <span className="r"><Ic n="calendar" s={14} c="#6B7A90" />{fmtDay(b.date)}</span>
        {b.photos.length ? <span className="r"><Ic n="image" s={14} c="#6B7A90" />{b.photos.length} photo{b.photos.length > 1 ? "s" : ""}</span> : null}
        {b.quotation ? <span className="r"><b style={{ fontSize: 12 }}>{naira(b.quotation.amount)}</b></span> : null}
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        {b.status === "requested" ? <DeclineButton className="btn o" style={{ flex: 1, height: 42 }} id={b.id} title={b.title} customer={c.name} done={`Declined ${b.title}`}>Decline</DeclineButton> : <Link href={`/provider/messages?with=${c.id}`} className="btn o" style={{ flex: 1, height: 42 }}>Chat</Link>}
        <Link href={`/provider/requests?id=${b.id}`} className="btn p" style={{ flex: 1.2, height: 42 }}>{b.status === "requested" ? "View & quote" : "View quote"}</Link>
      </div>
    </li>
  );
}

function JobCard({ b }: { b: Booking }) {
  const db = useStore().state.db;
  const { startJob, markDone } = useActions();
  const c = customerOf(db, b);
  const st = PROVIDER_STATUS[b.status];
  const today = new Date(b.date).toDateString() === new Date().toDateString();
  let action: React.ReactNode = null;
  if (b.status === "scheduled") action = <ActButton className={`btn ${today ? "p" : "o"}`} style={{ height: 38 }} act={() => startJob(b.id)} done={`Started ${b.title}. ${c.name.split(" ")[0]} has been notified.`}>Start job</ActButton>;
  else if (b.status === "in_progress" && !b.providerDoneAt) action = <ActButton className="btn p" style={{ height: 38 }} act={() => markDone(b.id)} done={`Marked done. ${c.name.split(" ")[0]} will check the work and release the payment.`}>Mark as done</ActButton>;
  else if (b.status === "in_progress") action = <RemindPay b={b} />;
  else if (b.status === "awaiting_payment") action = <RemindPay b={b} />;
  else if (b.status === "completed") action = <b style={{ font: "700 13px/18px Plus Jakarta Sans", color: "#00877A" }}>+{naira(providerNet(b.payment!))}</b>;
  else if (b.status === "disputed") action = <Link href={`/provider/requests?id=${b.id}`} className="btn o" style={{ height: 38 }}>View dispute</Link>;
  return (
    <li className="m-card" style={{ padding: 16 }}>
      <Link href={`/provider/requests?id=${b.id}`} style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Avatar src={c.avatar} name={c.name} size={42} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "flex-start" }}>
            <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{b.title}</b>
            <Badge label={b.status === "in_progress" && b.providerDoneAt ? "Done · awaiting confirm" : st.label} cls={st.badge} />
          </div>
          <div className="small">{c.name} · {b.address.short}{b.quotation ? ` · ${naira(b.quotation.amount)}` : ""}</div>
        </div>
      </Link>
      <div className="hr" style={{ margin: "12px 0" }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 38 }}>
        <span className="r" style={{ fontSize: 12 }}><Ic n="calendar" s={14} c="#6B7A90" />{b.status === "completed" || b.status === "awaiting_payment" ? fmtShort(b.date) : fmtWhen(b.date)}</span>
        {action}
      </div>
    </li>
  );
}

/* ================= P06 My jobs ================= */

export function PJobs() {
  const { ready, jobs } = useProviderData();
  const params = useSearchParams();
  const [picked, setTab] = useState<"requests" | "upcoming" | "pay" | "done" | null>((params.get("tab") as "pay") || null);
  if (!ready) return <MLoading tabs="provider" />;
  const lists = {
    requests: jobs.filter((b) => b.status === "requested" || b.status === "quoted"),
    upcoming: jobs.filter((b) => b.status === "scheduled" || b.status === "in_progress" || b.status === "disputed").sort((a, b) => a.date.localeCompare(b.date)),
    pay: jobs.filter((b) => b.status === "awaiting_payment"),
    done: jobs.filter((b) => b.status === "completed").sort((a, b) => b.date.localeCompare(a.date)),
  };
  // Open on the first tab with something in it.
  const tab = picked ?? (lists.upcoming.length || !lists.pay.length ? "upcoming" : "pay");
  const shown = lists[tab];
  return (
    <MScreen tabs="provider" label="My jobs">
      <AppBar title="My jobs" back={false} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        {tab === "requests" ? (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 className="m-sec-t" style={{ fontSize: 16 }}>Job requests ({lists.requests.length})</h2>
            <button type="button" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }} onClick={() => setTab("upcoming")}>Upcoming jobs</button>
          </div>
        ) : (
          <div className="m-seg" role="tablist">
            {([["upcoming", `Upcoming (${lists.upcoming.length})`], ["pay", `Awaiting pay (${lists.pay.length})`], ["done", `Completed (${lists.done.length})`]] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "a" : ""} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
        )}
        {shown.length === 0 ? <Empty icon="briefcase" title="Nothing here yet" body={tab === "requests" ? "New requests show up here." : "Jobs move here as they progress."} /> : null}
        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 12 }}>
          {shown.map((b) => (tab === "requests" ? <RequestCard key={b.id} b={b} /> : <JobCard key={b.id} b={b} />))}
        </ul>
      </div>
    </MScreen>
  );
}

/* ================= P05 Job request + quotation ================= */

/**
 * Quotation form state. With a request (`b`) it quotes that request; without one, `offerTo` (a chat thread)
 * sends an offer that creates the order directly. Shared by the request screen and the chat.
 */
export function useQuoteDraft(b: Booking | undefined, offerTo?: string) {
  const { sendQuotation, sendOffer } = useActions();
  const [service, setService] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("09:00");
  const [notes, setNotes] = useState("");
  const [valid, setValid] = useState(48);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (b) setDate(new Date(b.date).toISOString().slice(0, 10) >= new Date().toISOString().slice(0, 10) ? new Date(b.date).toLocaleDateString("en-CA") : new Date(Date.now() + 864e5).toLocaleDateString("en-CA"));
    else setDate((d) => d || new Date(Date.now() + 864e5).toLocaleDateString("en-CA"));
    // A sent quotation opens with its own figures when it is changed.
    const sent = b?.status === "quoted" ? b.quotation : undefined;
    if (sent) {
      setAmount(sent.amount.toLocaleString("en-NG"));
      setNotes(sent.notes ?? "");
      setTime(new Date(sent.date).toTimeString().slice(0, 5));
    }
  }, [b?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const value = Number(amount.replace(/\D/g, "")) || 0;
  const fee = Math.round(value * COMMISSION);
  /** Sends it; resolves false (with the reason shown) when something is missing or the API refused it. */
  const submit = async () => {
    if (!b && !offerTo) return false;
    if (value < 1000) return setErr("Enter the job amount (at least ₦1,000)."), false;
    if (!date) return setErr("Pick the job date."), false;
    const [h, m] = time.split(":").map(Number);
    const q = { amount: value, date: joinDateTime(date, `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`), notes: notes.trim(), validHours: valid };
    if (b) {
      return sendQuotation(b.id, q);
    }
    const saved = await sendOffer(offerTo!, { ...q, ...(service ? { listingSlug: service } : {}) });
    return saved != null;
  };
  return { amount, setAmount, date, setDate, time, setTime, notes, setNotes, valid, setValid, err, setErr, value, fee, service, setService, submit };
}

/** Amount, date, time, notes, validity and the commission split. */
export function QuoteFields({ q, idp, services }: { q: ReturnType<typeof useQuoteDraft>; idp: string; services?: { id: string; title: string }[] }) {
  return (
    <>
            {services && services.length > 1 ? (
              <div>
                <label className="m-label" htmlFor={`${idp}-svc`}>Service</label>
                <div className="inp">
                  <select id={`${idp}-svc`} value={q.service || services[0]!.id} onChange={(e) => q.setService(e.target.value)} style={{ flex: 1, border: "none", background: "transparent", outline: "none" }}>
                    {services.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                  </select>
                </div>
              </div>
            ) : null}
            <div>
              <label className="m-label" htmlFor={`${idp}-amt`}>Amount</label>
              <div className={`inp ${q.err && q.value < 1000 ? "err" : ""}`} style={{ height: 58, font: "800 22px/28px Plus Jakarta Sans" }}>
                <span style={{ color: "#6B7A90" }}>₦</span>
                <input id={`${idp}-amt`} inputMode="numeric" value={q.amount} placeholder="45,000" style={{ fontSize: 22, fontWeight: 800 }} onChange={(e) => { const n = e.target.value.replace(/\D/g, "").slice(0, 8); q.setAmount(n ? Number(n).toLocaleString("en-NG") : ""); q.setErr(""); }} />
              </div>
              {q.err ? <p className="err-text">{q.err}</p> : null}
            </div>
            <div style={{ display: "flex", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label className="m-label" htmlFor={`${idp}-date`}>Date</label>
                <div className="inp" style={{ position: "relative" }}>
                  <Ic n="calendar" s={18} c="#6B7A90" />
                  <span aria-hidden="true">{q.date ? fmtShort(`${q.date}T12:00:00`) : "Pick a date"}</span>
                  <input id={`${idp}-date`} type="date" value={q.date} min={new Date().toLocaleDateString("en-CA")} onChange={(e) => q.setDate(e.target.value)} style={{ position: "absolute", inset: 0, opacity: 0 }} />
                </div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label className="m-label" htmlFor={`${idp}-time`}>Start time</label>
                <div className="inp" style={{ position: "relative" }}>
                  <Ic n="clock" s={18} c="#6B7A90" />
                  <span aria-hidden="true">{(() => { const [h, m] = q.time.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`; })()}</span>
                  <input id={`${idp}-time`} type="time" value={q.time} onChange={(e) => q.setTime(e.target.value)} style={{ position: "absolute", inset: 0, opacity: 0 }} />
                </div>
              </div>
            </div>
            <div>
              <label className="m-label" htmlFor={`${idp}-notes`}>Scope &amp; notes</label>
              <textarea id={`${idp}-notes`} className="ta" style={{ width: "100%", height: 84, resize: "none", outline: "none", display: "block" }} value={q.notes} onChange={(e) => q.setNotes(e.target.value)} placeholder="Includes inside of fridge and oven. Balcony not included." maxLength={400} />
            </div>
            <div>
              <span className="m-label">Quote valid for</span>
              <div className="m-seg">{[24, 48, 168].map((h) => <button key={h} type="button" className={q.valid === h ? "a" : ""} onClick={() => q.setValid(h)}>{h === 168 ? "7 days" : `${h} hrs`}</button>)}</div>
            </div>
            <div className="card" style={{ background: "#F1F4F8", display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="kv" style={{ fontSize: 13 }}><span>Alihome commission (10%)</span><b style={{ color: "#D13438" }}>−{naira(q.fee)}</b></div>
              <div className="kv" style={{ fontSize: 13 }}><span>You receive (90%)</span><b style={{ color: "#00877A" }}>{naira(q.value - q.fee)}</b></div>
            </div>
    </>
  );
}


export function PRequest() {
  const { db, ready, jobs } = useProviderData();
  const { startJob, markDone, toast } = useActions();
  const params = useSearchParams();
  const router = useRouter();
  // A link to one job never opens another one.
  const asked = params.get("id");
  const b = jobs.find((x) => (asked ? x.id === asked : x.status === "requested"));
  const q = useQuoteDraft(b);
  const [revising, setRevising] = useState(false);
  if (!ready) return <MLoading />;
  if (!b) return (
    <MScreen tabs="provider">
      <AppBar title="Job request" back="/provider" />
      <Empty icon="briefcase" title="No request selected" body="Open a request from your Jobs tab." />
    </MScreen>
  );
  const c = customerOf(db, b);
  const revise = revising && b.status === "quoted";
  const canQuote = b.status === "requested" || revise;

  const submit = async () => {
    if (!(await q.submit())) return;
    toast(`Quotation of ${naira(q.value)} sent to ${c.name}`);
    router.push("/provider");
  };

  const bottom = canQuote ? (
    <button type="button" className="btn p l pbtn" onClick={submit}><Ic n="send" s={18} c="#FFFFFF" />{revise ? "Send new quotation" : "Send quotation"}</button>
  ) : b.status === "scheduled" ? (
    <ActButton className="btn p l pbtn" act={() => startJob(b.id)} done="Job started">Start job</ActButton>
  ) : b.status === "in_progress" && !b.providerDoneAt ? (
    <ActButton className="btn p l pbtn" act={() => markDone(b.id)} done="Marked as done. The customer checks and releases the payment.">Mark as done</ActButton>
  ) : (
    <Link href={`/provider/messages?with=${c.id}`} className="btn o l">Message {c.name.split(" ")[0]}</Link>
  );

  return (
    <MScreen label="Job request" bottom={bottom}>
      <AppBar title={b.status === "requested" ? "Job request" : (b.ref ?? b.id)} back="/provider" />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <div className="m-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <Avatar src={c.avatar} name={c.name} size={44} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>{c.name}</b>
              <div className="small">{b.address.short} · {fmtDay(b.date)}</div>
            </div>
            <IconBtn icon="chat" label={`Chat with ${c.name}`} href={`/provider/messages?with=${c.id}`} />
          </div>
          <p style={{ font: "400 14px/21px Plus Jakarta Sans", color: "#3B4A60" }}>{b.description}</p>
          <EvidencePhotos list={b.photos} size={64} />
          <div className="small">{b.address.line}</div>
        </div>
        <DisputeCard b={b} role="provider" />
        <RescheduleCard key={b.id} b={b} role="provider" />
        {canQuote ? (
          <>
            <h2 className="m-sec-t" style={{ fontSize: 17 }}>{revise ? "Change your quotation" : "Send official quotation"}</h2>
            <QuoteFields q={q} idp="pq" />
            <div className="note"><Ic n="shield" s={18} c="#C98A00" /><span>{PROVIDER_PAY_RULE}</span></div>
            {revise ? <button type="button" className="btn o" onClick={() => setRevising(false)}>Keep the old one</button> : <DeclineButton className="btn g" style={{ color: "#D13438" }} id={b.id} title={b.title} customer={c.name} done="Request declined" then={() => router.push("/provider")}>Decline this request</DeclineButton>}
          </>
        ) : b.quotation ? (
          <div className="m-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="kv"><b>Quotation {b.quotation.ref}</b><Badge label={PROVIDER_STATUS[b.status].label} cls={PROVIDER_STATUS[b.status].badge} /></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Customer pays</span><b>{naira(b.quotation.amount)}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>You receive (90%)</span><b style={{ color: "#00877A" }}>{naira(b.quotation.amount * 0.9)}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Job date</span><b>{fmtDay(jobDate(b))} · {fmtTime(jobDate(b))}</b></div>
            {b.quotation.notes ? <p className="small" style={{ fontSize: 13 }}>{b.quotation.notes}</p> : null}
            {b.payment ? <div className="kv" style={{ fontSize: 13 }}><span>Payment</span><b>{b.payment.status === "held" ? "Held by Alihome" : b.payment.status === "released" ? "Released to your wallet" : "Refunded to customer"}</b></div> : null}
            {["scheduled", "in_progress", "awaiting_payment"].includes(b.status) ? <div className="note"><Ic n="shield" s={18} c="#C98A00" /><span>{PROVIDER_PAY_RULE}</span></div> : null}
            {autoReleaseAt(b) ? <div className="kv" style={{ fontSize: 13 }}><span>Released by</span><b>{fmtDay(autoReleaseAt(b)!)} · {fmtTime(autoReleaseAt(b)!)}</b></div> : null}
            <RemindPay b={b} />
            {b.status === "quoted" ? <button type="button" className="btn o" onClick={() => setRevising(true)}><Ic n="edit" s={16} c="#0B1F3A" />Change quotation</button> : null}
            <CancelJob key={b.id} b={b} />
          </div>
        ) : (
          <div className="note"><Ic n="info" s={18} c="#C98A00" /><span>This request was {b.status}.</span></div>
        )}
      </div>
    </MScreen>
  );
}

/* ================= Services tab + P04 Add a service ================= */

const toLines = (s: string) => s.split("\n").map((x) => x.trim().slice(0, 80)).filter((x) => x.length > 1).slice(0, 12);
const SAVED: Record<ProviderService["status"], string> = { live: "Saved. Your service is up to date.", paused: "Saved. The service is still paused.", review: "Sent for review. We'll tell you when it's live.", draft: "Draft saved", rejected: "Saved" };

export function PServices() {
  const { ready, p } = useProviderData();
  if (!ready) return <MLoading tabs="provider" />;
  return (
    <MScreen tabs="provider" label="My services">
      <AppBar title="My services" back={false} end={<IconBtn icon="plus" teal label="Add a service" href="/provider/services/new" />} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <div className="note t"><Ic n="info" s={18} c="#00A896" /><span>No fixed prices on Alihome. Customers request a quote and you send an official quotation per job.</span></div>
        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 12 }}>
          {p.services.map((s) => (
            <li key={s.id}>
              <Link href={`/provider/services/new?id=${s.id}`} className="m-card" style={{ padding: 12, display: "flex", gap: 12, alignItems: "center" }}>
                <div className="ph" style={{ width: 72, height: 72, borderRadius: 14, backgroundImage: `url(${s.photos[0] ?? "/design/banner_cleaner.jpg"})`, flex: "none" }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{s.title}</b>
                    <Badge {...SERVICE_STATE[s.status]} />
                  </div>
                  <div className="small">{s.category} · {s.areas.length} areas</div>
                  <div className="small" style={{ marginTop: 2 }}>Updated {fmtAgo(s.updatedAt)}</div>
                  {s.status === "rejected" && s.reviewNote ? <div className="small" style={{ marginTop: 2, color: "#A3282C" }}>To fix: {s.reviewNote}</div> : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
        <Link href="/provider/services/new" className="btn s l"><Ic n="plus" s={18} c="#00A896" />Add a service</Link>
      </div>
    </MScreen>
  );
}

export function PAddService() {
  const categories = useCategories();
  const { ready, p } = useProviderData();
  const { saveService, toast } = useActions();
  const params = useSearchParams();
  const router = useRouter();
  const existing = p.services.find((s) => s.id === params.get("id"));
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Cleaning");
  const [desc, setDesc] = useState("");
  const [includes, setIncludes] = useState("");
  const [saving, setSaving] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [work, setWork] = useState<Work[]>([]);
  // Until the provider picks: the areas on their profile.
  const [picked, setAreas] = useState<string[] | null>(null);
  const areas = picked ?? p.areas;
  const AREAS = useServiceAreas(areas);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (existing) {
      setTitle(existing.title);
      setCategory(existing.category);
      setDesc(existing.description);
      setIncludes((existing.includes ?? []).join("\n"));
      setPhotos(existing.photos);
      setWork(existing.work ?? []);
      setAreas(existing.areas);
    }
  }, [existing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ready) return <MLoading />;

  const published = existing?.status === "live" || existing?.status === "paused";
  const save = async (status: "draft" | "review") => {
    const e: Record<string, string> = {};
    if (title.trim().length < 4) e.title = "Give your service a clear title.";
    if (status !== "draft" && desc.trim().length < 20) e.description = "Describe what's included (at least 20 characters).";
    if (status !== "draft" && !areas.length) e.areas = "Pick at least one area.";
    if (status !== "draft" && !published && !photos.length) e.photos = "Add at least one photo of your work.";
    if (workError(work)) e.work = workError(work);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    const saved = await saveService({ id: existing?.id ?? `svc-${uid()}`, title: title.trim(), category, description: desc.trim(), includes: toLines(includes), photos, work, areas, status, updatedAt: new Date().toISOString() });
    setSaving(false);
    if (!saved) return;
    toast(SAVED[saved]);
    router.push("/provider/services");
  };

  return (
    <MScreen
      label="Add a service"
      bottom={
        <div className="row2">
          {published ? null : <button type="button" className="btn o l" style={{ flex: 1 }} disabled={saving} onClick={() => void save("draft")}>Save draft</button>}
          <button type="button" className="btn p l pbtn" style={{ flex: 1.2 }} disabled={saving} aria-busy={saving} onClick={() => void save("review")}>{saving ? "Saving…" : published ? "Save changes" : "Send for review"}</button>
        </div>
      }
    >
      <AppBar title={existing ? "Edit service" : "Add a service"} back="/provider/services" />
      <div className="m-body" style={{ paddingTop: 6 }}>
        {existing ? <ServiceControls s={existing} onDeleted={() => router.push("/provider/services")} /> : null}
        <div>
          <label className="m-label" htmlFor="ps-title">Service title</label>
          <div className={`inp ${errors.title ? "err" : ""}`}><input id="ps-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Deep home cleaning" maxLength={60} /></div>
          {errors.title ? <p className="err-text">{errors.title}</p> : null}
        </div>
        <div>
          <label className="m-label" htmlFor="ps-cat">Category</label>
          <div className="inp" style={{ position: "relative" }}>
            <Ic n={categories.find((c) => c.name === category)?.icon ?? "sparkles"} s={18} c="#00A896" />
            <select id="ps-cat" value={category} onChange={(e) => (categories.find((c) => c.name === e.target.value)?.live ? setCategory(e.target.value) : toast(`${e.target.value} opens soon`))}>
              {categories.filter((c) => c.name !== "More").map((c) => <option key={c.name} value={c.name}>{c.name}{c.live ? "" : " (coming soon)"}</option>)}
            </select>
            <span style={{ position: "absolute", right: 16, display: "flex", gap: 8, alignItems: "center", pointerEvents: "none" }}><span className="badge b-teal">Live</span><Ic n="chevronDown" s={16} c="#6B7A90" /></span>
          </div>
        </div>
        <div>
          <label className="m-label" htmlFor="ps-desc">Description</label>
          <textarea id="ps-desc" className="ta" style={{ width: "100%", height: 104, resize: "none", outline: "none", display: "block", borderColor: errors.description ? "#E5484D" : undefined }} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Top-to-bottom clean of every room: kitchen degreasing, bathroom descaling, floors, windows and inside cabinets." maxLength={1000} />
          {errors.description ? <p className="err-text">{errors.description}</p> : null}
        </div>
        <div>
          <label className="m-label" htmlFor="ps-inc">What&apos;s included (one per line)</label>
          <textarea id="ps-inc" className="ta" style={{ width: "100%", height: 84, resize: "none", outline: "none", display: "block" }} value={includes} onChange={(e) => setIncludes(e.target.value)} placeholder={"Kitchen and bathrooms\nFloors and windows\nOwn supplies and equipment"} maxLength={900} />
        </div>
        <div>
          <span className="m-label">Photos of your work (at least 1)</span>
          <input ref={file} type="file" accept="image/*" multiple className="sr-only" aria-label="Add photos" onChange={(e) => { readFiles(e.target.files, 8 - photos.length, (u) => { setPhotos((x) => [...x, ...u]); if (u.length) setErrors((x) => ({ ...x, photos: "" })); }); e.target.value = ""; }} />
          <div className="m-scroll-x" style={{ gap: 10 }}>
            {photos.map((src, i) => (
              <div key={i} className="thumb" style={{ width: 84, height: 84, backgroundImage: `url(${src})` }}>
                <button type="button" className="x2" aria-label="Remove photo" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))}><Ic n="close" s={12} c="#FFFFFF" w={2.4} /></button>
              </div>
            ))}
            {photos.length < 8 ? <button type="button" className="upl" style={{ width: 84, height: 84 }} onClick={() => file.current?.click()}><Ic n="camera" s={20} c="#00A896" />Add</button> : null}
          </div>
          {errors.photos ? <p className="err-text" role="alert">{errors.photos}</p> : null}
        </div>
        <WorkEditor work={work} onChange={(w) => { setWork(w); setErrors((e) => ({ ...e, work: "" })); }} error={errors.work} labelClass="m-label" />
        <div>
          <span className="m-label">Areas for this service</span>
          <div className="chips">
            {AREAS.map((a) => {
              const on = areas.includes(a);
              return <button key={a} type="button" aria-pressed={on} className={`fchip ${on ? "t" : ""}`} onClick={() => setAreas(on ? areas.filter((y) => y !== a) : [...areas, a])}>{on ? <Ic n="check" s={14} c="#00877A" w={2.2} /> : null}{a}</button>;
            })}
          </div>
          {errors.areas ? <p className="err-text">{errors.areas}</p> : null}
        </div>
        <div className="note t"><Ic n="info" s={18} c="#00A896" /><span>Alihome has no fixed prices. You&apos;ll send an official quotation for each job after chatting with the customer.</span></div>
      </div>
    </MScreen>
  );
}

/* ================= P07 Wallet ================= */

export function PWallet() {
  const { db, ready, p, jobs } = useProviderData();
  const { withdraw, toast } = useActions();
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [all, setAll] = useState(false);
  const [amount, setAmount] = useState("");
  const [picked, setBank] = useState<string | null>(null);
  const [err, setErr] = useState("");
  if (!ready) return <MLoading tabs="provider" />;
  const bank = picked && p.bank.some((b) => b.id === picked) ? picked : (p.bank[0]?.id ?? "");
  const w = walletSummary(db);
  const latest = jobs.filter((b) => b.payment?.status === "released").sort((a, b) => b.payment!.settledAt!.localeCompare(a.payment!.settledAt!))[0];
  const tx = p.wallet.filter((t) => t.ref !== "OPENING");
  const value = Number(amount.replace(/\D/g, "")) || 0;

  const statement = () => {
    const rows = [["Date", "Description", "Reference", "Gross", "Commission", "Wallet", "Status"], ...p.wallet.map((t) => [t.at.slice(0, 10), t.title, t.ref, t.gross ?? "", t.commission ?? "", t.amount, t.status])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv" }));
    a.download = "alihome-statement.csv";
    a.click();
    toast("Statement downloaded");
  };

  return (
    <MScreen tabs="provider" label="Wallet">
      <AppBar title="Wallet" back={false} end={<IconBtn icon="file" label="Download statement" onClick={statement} />} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <div style={{ borderRadius: 24, padding: 20, color: "#fff", position: "relative", overflow: "hidden", background: "linear-gradient(135deg,#00A896 0%,#0B4A5A 55%,#0B1F3A 100%)", boxShadow: "0 16px 32px rgba(11,31,58,.18)" }}>
          <div style={{ position: "absolute", right: -50, top: -50, width: 180, height: 180, borderRadius: "50%", background: "rgba(255,255,255,.08)" }} />
          <div style={{ font: "500 13px/18px Plus Jakarta Sans", color: "rgba(255,255,255,.75)" }}>Available balance</div>
          <div style={{ font: "800 34px/42px Plus Jakarta Sans", letterSpacing: "-.02em" }}>{naira(w.available)}</div>
          <div style={{ display: "flex", gap: 14, justifyContent: "space-between", marginTop: 8, font: "400 12px/16px Plus Jakarta Sans", color: "rgba(255,255,255,.75)" }}>
            <div>Pending withdrawal<br /><b style={{ font: "700 14px/20px Plus Jakarta Sans", color: "#fff" }}>{naira(w.pending)}</b></div>
            <div>Held by Alihome<br /><b style={{ font: "700 14px/20px Plus Jakarta Sans", color: "#fff" }}>{naira(w.held)}</b></div>
            <div>Earned this month<br /><b style={{ font: "700 14px/20px Plus Jakarta Sans", color: "#fff" }}>{naira(w.month)}</b></div>
          </div>
          <button type="button" className="btn l" style={{ background: "#fff", color: "#0B1F3A", width: "100%", marginTop: 16, position: "relative" }} onClick={() => { setAmount(""); setErr(""); setSheet(true); }}>
            <Ic n="upload" s={18} c="#0B1F3A" />
            Request withdrawal
          </button>
        </div>
        {latest ? (
          <div className="m-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
            <b style={{ font: "700 13px/18px Plus Jakarta Sans" }}>Latest job · How your payout works</b>
            <div className="kv" style={{ fontSize: 13 }}><span>Customer paid, then confirmed</span><b>{naira(latest.payment!.amount - (latest.payment!.refunded ?? 0))}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Alihome commission 10%</span><b style={{ color: "#D13438" }}>−{naira(latest.payment!.commission)}</b></div>
            <div className="hr" />
            <div className="kv" style={{ fontSize: 13 }}><span>Released to wallet 90%</span><b style={{ color: "#00877A" }}>{naira(providerNet(latest.payment!))}</b></div>
          </div>
        ) : null}
        <section>
          <div className="sh" style={{ marginBottom: 10 }}>
            <h2 className="m-sec-t">Activity</h2>
            <button type="button" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }} onClick={() => setAll((v) => !v)}>{all ? "Show less" : "See all"}</button>
          </div>
          <ul className="m-card m-list" style={{ listStyle: "none" }}>
            {(all ? tx : tx.slice(0, 5)).map((t) => (
              <li key={t.id} style={{ display: "flex", gap: 12, alignItems: "center", padding: "14px 16px" }}>
                <span className="ibox" style={{ width: 40, height: 40, borderRadius: 12, background: t.kind === "earning" ? "#E6F6F4" : "#FFF4D6" }}>
                  <Ic n={t.kind === "earning" ? "download" : "upload"} s={18} c={t.kind === "earning" ? "#00A896" : "#C98A00"} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ font: "600 14px/20px Plus Jakarta Sans", display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.title}</b>
                  <span className="small">{fmtShort(t.at)}</span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <b style={{ font: "700 14px/20px Plus Jakarta Sans", color: t.amount > 0 ? "#00877A" : "#0B1F3A" }}>{t.amount > 0 ? "+" : "−"}{naira(Math.abs(t.amount))}</b>
                  <div><span className={`badge ${t.status === "credited" ? "b-teal" : t.status === "pending" ? "b-amber" : "b-gray"}`} style={{ height: 22 }}>{t.status === "credited" ? "Credited" : t.status === "pending" ? "Pending approval" : t.status === "paid" ? "Paid" : "Rejected"}</span></div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <Sheet open={sheet} onClose={() => setSheet(false)} title="Request withdrawal">
        <form
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            if (value < 5000) return setErr("The minimum withdrawal is ₦5,000.");
            if (value > w.available) return setErr(`You can withdraw up to ${naira(w.available)}.`);
            setBusy(true);
            const sent = await withdraw(value, bank);
            setBusy(false);
            if (!sent) return;
            setSheet(false);
            toast(`Withdrawal of ${naira(value)} sent for admin approval`);
          }}
        >
          <div>
            <label className="m-label" htmlFor="pw-amt">Amount</label>
            <div className={`inp ${err ? "err" : ""}`} style={{ height: 58, font: "800 22px/28px Plus Jakarta Sans" }}>
              <span style={{ color: "#6B7A90" }}>₦</span>
              <input id="pw-amt" inputMode="numeric" autoFocus value={amount} placeholder={Math.max(5000, w.available).toLocaleString("en-NG")} style={{ fontSize: 22, fontWeight: 800 }} onChange={(e) => { const n = e.target.value.replace(/\D/g, "").slice(0, 9); setAmount(n ? Number(n).toLocaleString("en-NG") : ""); setErr(""); }} />
            </div>
            {err ? <p className="err-text">{err}</p> : <p className="small" style={{ marginTop: 6 }}>Available: {naira(w.available)} · <button type="button" style={{ color: "#00A896", fontWeight: 600 }} onClick={() => setAmount(w.available.toLocaleString("en-NG"))}>Withdraw all</button></p>}
          </div>
          <div>
            <span className="m-label">To bank account</span>
            {!p.bank.length ? <AddBank compact /> : null}
            <div className="list">
              {p.bank.map((x) => (
                <button key={x.id} type="button" className={`row ${bank === x.id ? "sel" : ""}`} onClick={() => setBank(x.id)}>
                  <div className="rp"><Ic n="building" s={18} c="#00A896" /></div>
                  <div className="rt" style={{ textAlign: "left" }}><b>{x.name}</b><span>{x.holder}</span></div>
                  <div className="radio">{bank === x.id ? <Ic n="check" s={14} c="#FFFFFF" w={2.4} /> : null}</div>
                </button>
              ))}
            </div>
          </div>
          <PayoutAccounts accounts={p.bank} />
          <div className="note"><Ic n="clock" s={18} c="#C98A00" /><span>Requests are reviewed by the admin before payout. You&apos;ll be notified in-app and by email.</span></div>
          <button type="submit" className="btn p l pbtn"><Ic n="upload" s={18} c="#FFFFFF" />Request withdrawal</button>
        </form>
      </Sheet>
    </MScreen>
  );
}

/* ================= Provider chat ================= */

/** The provider's conversations, newest first. */
function useProviderThreads() {
  const { db } = useProviderData();
  return db.threads
    .filter((t) => t.providerId === PRO)
    .map((t) => ({ t, last: db.messages.filter((m) => m.threadId === t.id).at(-1), c: db.customers.find((c) => c.id === t.customerId) }))
    .filter((x): x is typeof x & { c: NonNullable<typeof x.c> } => !!x.c)
    .sort((a, b) => (b.last?.at ?? "").localeCompare(a.last?.at ?? ""));
}

function ThreadList({ threads }: { threads: ReturnType<typeof useProviderThreads> }) {
  if (!threads.length) return <Empty icon="chat" title="No conversations yet" body="Customers' messages and requests appear here." />;
  return (
    <ul className="m-card m-list" style={{ listStyle: "none", overflow: "hidden" }}>
      {threads.map(({ t, last, c }) => (
        <li key={t.id}>
          <Link href={`/provider/messages?with=${c.id}`} style={{ display: "flex", gap: 12, alignItems: "center", padding: "14px 16px" }}>
            <Avatar src={c.avatar} name={c.name} size={46} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{c.name}</b><span className="small">{last ? fmtAgo(last.at) : ""}</span></div>
              <div className="small" style={{ fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontWeight: t.unread.provider ? 600 : 400, color: t.unread.provider ? "#0B1F3A" : undefined }}>
                {!last ? "No messages yet" : last.kind === "quote" ? "You sent an official quotation" : last.kind === "image" ? "Photo" : `${last.from === "provider" ? "You: " : ""}${last.text}`}
              </div>
            </div>
            {t.unread.provider ? <span className="m-dot" /> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function PChatList() {
  const { ready } = useProviderData();
  const threads = useProviderThreads();
  if (!ready) return <MLoading tabs="provider" />;
  return (
    <MScreen tabs="provider" label="Chat">
      <AppBar title="Chat" back={false} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <ThreadList threads={threads} />
      </div>
    </MScreen>
  );
}

export function PChat({ customerId }: { customerId: string }) {
  const { db, ready, jobs, p } = useProviderData();
  const { sendMessage, readThread, toast } = useActions();
  const tId = threadId(customerId, PRO);
  const [draft, setDraft] = useState("");
  const [quoting, setQuoting] = useState(false);
  // The newest request from this customer still waiting for a quotation: quoted right from the chat.
  const open = jobs.find((b) => b.customerId === customerId && b.status === "requested");
  // No request waiting: the provider can still send an offer, which creates the order when the customer accepts and pays.
  const q = useQuoteDraft(open, open ? undefined : tId);
  const services = p.services.filter((x) => x.status === "live");
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const msgs = useMemo(() => db.messages.filter((m) => m.threadId === tId), [db.messages, tId]);
  const t = db.threads.find((x) => x.id === tId);
  const typing = useTyping(tId, "customer");
  useEffect(() => {
    if (ready && t?.unread.provider) readThread(tId, "provider");
  }, [ready, t?.unread.provider, tId, readThread]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs.length, typing]);
  if (!ready) return <MLoading />;
  const c = db.customers.find((x) => x.id === customerId);
  if (!c) return <MScreen><AppBar title="Chat" back="/provider/messages" /><Empty icon="chat" title="Conversation not found" body="" /></MScreen>;
  const startQuote = () => (open || services.length ? setQuoting(true) : toast("Add a live service first to send offers."));
  const sendQuote = async () => {
    setSending(true);
    const ok = await q.submit().finally(() => setSending(false));
    if (!ok) return;
    setQuoting(false);
    toast(`${open ? "Quotation" : "Offer"} of ${naira(q.value)} sent to ${c.name.split(" ")[0]}`);
  };
  return (
    <div className="m chat-shell">
      <header className="m-chat-top" style={{ marginTop: "calc(-1 * max(env(safe-area-inset-top), 12px))", paddingTop: "max(env(safe-area-inset-top), 12px)" }}>
        <Link href="/provider/messages" className="cbtn" aria-label="Back"><Ic n="arrowLeft" s={20} c="#0B1F3A" /></Link>
        <Avatar src={c.avatar} name={c.name} size={42} online />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ font: "700 16px/22px Plus Jakarta Sans" }}>{c.name}</h1>
          <span className="small" style={{ color: "#00A896" }}>{typing ? "typing…" : `Customer${c.area ? ` · ${c.area}` : ""}`}</span>
        </div>
        <ChatWarning />
      </header>
      {open ? (
        <button type="button" className="note t" style={{ margin: "12px 20px 0", alignItems: "center", textAlign: "left", flex: "none" }} onClick={startQuote}>
          <Ic n="receipt" s={18} c="#00A896" />
          <span style={{ flex: 1 }}>{c.name.split(" ")[0]} is waiting for your quote on {open.title}</span>
          <b>Send quote →</b>
        </button>
      ) : null}
      <main id="main" style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 10 }}>
        {!msgs.length ? <div className="small" style={{ alignSelf: "center", marginTop: 24 }}>Say hello to {c.name.split(" ")[0]}, or send an offer.</div> : null}
        {msgs.map((m, i) => {
          const mine = m.from === "provider";
          const next = msgs[i + 1];
          const showTime = !next || next.from !== m.from;
          if (m.kind === "quote") {
            const b = db.bookings.find((x) => x.id === m.bookingId);
            return (
              <div key={m.id} style={{ alignSelf: "flex-end", textAlign: "right" }}>
                <div className="qcard" style={{ width: 260 }}>
                  <div className="qh"><Ic n="receipt" s={18} c="#FFFFFF" /><div style={{ flex: 1, textAlign: "left" }}><b>Official quotation</b><br /><span>{b?.quotation?.ref}</span></div></div>
                  <div className="qb" style={{ textAlign: "left" }}><div className="amt" style={{ fontSize: 22 }}>{b?.quotation ? naira(b.quotation.amount) : ""}</div><span className="small">{b ? PROVIDER_STATUS[b.status].label : ""}</span></div>
                </div>
                <span className="btime">{fmtClock(m.at)}</span>
              </div>
            );
          }
          return (
            <div key={m.id} style={{ display: "flex", flexDirection: "column", alignItems: mine ? "flex-end" : "flex-start" }}>
              {m.kind === "image" ? <EvidencePhotos list={m.src ? [m.src] : []} size={160} /> : <div className={`bub ${mine ? "out" : "in"}`}>{m.text}</div>}
              {showTime ? <span className="btime">{fmtClock(m.at)}</span> : null}
            </div>
          );
        })}
        {typing ? <TypingBubble name={c.name.split(" ")[0]} /> : null}
        <div ref={end} />
      </main>
      <form className="m-composer" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) { sendMessage(tId, "provider", { text: draft.trim() }); setDraft(""); } }}>
        <button type="button" className="chat-offer" aria-label={open ? "Send a quotation" : "Send an offer"} onClick={startQuote}><Ic n="receipt" s={18} c="#00877A" />{open ? "Quote" : "Offer"}</button>
        <input ref={file} type="file" accept="image/*" className="sr-only" aria-label="Choose a photo to send" onChange={(e) => { readFiles(e.target.files, 1, ([src]) => src && sendMessage(tId, "provider", { src })); e.target.value = ""; }} />
        <button type="button" className="cbtn" style={{ border: "none", background: "#F1F4F8" }} aria-label="Send a photo" onClick={() => file.current?.click()}><Ic n="image" s={20} c="#6B7A90" /></button>
        <label className="inp" style={{ flex: 1, height: 46, borderRadius: 999, background: "#F7F9FB" }}>
          <span className="sr-only">Message</span>
          <input value={draft} onChange={(e) => { setDraft(e.target.value); if (e.target.value) sendTyping(tId, "provider"); }} placeholder="Type a message..." maxLength={2000} enterKeyHint="send" />
        </label>
        <button type="submit" className="cbtn t" aria-label="Send" disabled={!draft.trim()} style={{ opacity: draft.trim() ? 1 : 0.6 }}><Ic n="send" s={18} c="#FFFFFF" /></button>
      </form>
      <Sheet open={quoting} onClose={() => setQuoting(false)} title={open ? "Send official quotation" : `Send ${c.name.split(" ")[0]} an offer`}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {open ? (
            <div className="m-card" style={{ padding: 14, boxShadow: "none", border: "1px solid #EEF2F6" }}>
              <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{open.title}</b>
              <div className="small">{c.name} · {open.address.short} · asked for {fmtDay(open.date)}</div>
              {open.description ? <p className="small" style={{ marginTop: 6, fontSize: 13, color: "#3B4A60" }}>{open.description}</p> : null}
            </div>
          ) : (
            <p className="small" style={{ fontSize: 13, margin: 0 }}>{c.name.split(" ")[0]} sees it in this chat. When they accept and pay, it becomes an order in My jobs.</p>
          )}
          <QuoteFields q={q} idp="cq" services={open ? undefined : services} />
          <button type="button" className="btn p l pbtn" onClick={sendQuote} disabled={sending} aria-busy={sending}><Ic n="send" s={18} c="#FFFFFF" />{sending ? "Sending…" : open ? "Send quotation" : "Send offer"}</button>
        </div>
      </Sheet>
    </div>
  );
}

/* ================= Provider profile ================= */

export function PProfile() {
  const { ready, p, jobs } = useProviderData();
  const { setProvider, providerSignOut, toast } = useActions();
  const router = useRouter();
  const toCustomer = useSwitchToCustomer();
  if (!ready) return <MLoading tabs="provider" />;
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const done = jobs.filter((b) => b.status === "completed").length;
  const shownService = p.services.find((s) => s.status === "live");
  return (
    <MScreen tabs="provider" label="Profile">
      <AppBar title="Profile" back={false} end={<IconBtn icon="bell" label="Notifications" href="/provider/notifications" />} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
          <ProfilePhoto as="provider" src={p.avatar} name={p.name} size={64} />
          <div>
            <h2 style={{ font: "700 20px/26px Plus Jakarta Sans" }}>{p.name}</h2>
            <div className="small" style={{ fontSize: 13 }}>{p.business}</div>
            <div className="r" style={{ marginTop: 2 }}><Star s={13} /><b>{rate(p.rating)}</b>({p.reviews} reviews) · {done} paid jobs</div>
          </div>
        </div>
        <div className="m-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="kv"><b>Availability</b><Toggle on={p.available} label="Available" onChange={(v) => setProvider({ available: v })} /></div>
          <div style={{ display: "flex", gap: 6 }}>
            {DAYS.map((d, i) => (
              <button key={d} type="button" aria-pressed={p.days[i]} onClick={() => setProvider({ days: p.days.map((x, j) => (j === i ? !x : x)) })} style={{ flex: 1, padding: "10px 0", textAlign: "center", borderRadius: 12, background: p.available && p.days[i] ? "#E6F6F4" : "#F4F7FA", color: p.available && p.days[i] ? "#00877A" : "#98A4B5", font: "700 12px/16px Plus Jakarta Sans" }}>{d}</button>
            ))}
          </div>
          <span className="small">Working hours {p.hours} · {p.areas.join(", ")}</span>
        </div>
        <section id="details" className="m-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }} aria-label="Your details">
          <NameField as="provider" value={p.name} idp="pp" />
          <ContactField as="provider" kind="phone" value={p.phone} idp="pp" />
          <ContactField as="provider" kind="email" value={p.email ?? ""} idp="pp" />
          <div className="kv" style={{ gap: 12 }}><b>Email me about requests and payments</b><Toggle on={p.emails ?? true} label="Email notifications" onChange={(v) => setProvider({ emails: v })} /></div>
          <div id="notifications" style={{ margin: "-6px 0" }}><DeviceNotifySettings role="provider" /></div>
        </section>
        <div className="m-card m-list" style={{ overflow: "hidden" }}>
          <Row icon="map" title="Areas served & documents" sub={p.areas.join(", ")} href="/provider/join?step=2" />
          <Row icon="idcard" title="Verification documents" sub={p.verification === "approved" ? "Approved" : "Under review"} href={p.verification === "approved" ? "/provider/join?step=2" : "/provider/verification"} />
          <Row icon="building" title="Payout accounts" sub={p.bank.map((b) => b.name).join(" · ")} href="/provider/payouts" />
          {shownService ? <Row icon="eye" title="See your service as customers do" sub={shownService.title} href={`/services/${LIVE ? shownService.id : "deep-home-cleaning"}`} /> : null}
          <Row icon="chat" title="Contact support" href="/provider/support" />
          <Row icon="file" title="Terms & privacy policy" href="/terms" />
          {/* Live, a browser is signed in to one account at a time: using the customer account ends this session. */}
          {LIVE ? <Row icon="home" title="Switch to customer" sub="To book services. Your provider account stays as it is." onClick={toCustomer} /> : <Row icon="home" title="Switch to customer app" href="/" />}
          <Row icon="logout" title="Log out" danger onClick={() => { providerSignOut(); toast("Signed out of the provider app"); router.push("/become-a-provider"); }} />
        </div>
        <section className="m-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }} aria-label="Privacy and security">
          <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>Privacy &amp; security</b>
          <AccountSafety as="provider" />
        </section>
      </div>
    </MScreen>
  );
}

export function PNotifications() {
  const { ready } = useProviderData();
  if (!ready) return <MLoading tabs="provider" />;
  return <NotificationList audience="provider" tabs="provider" />;
}

/* ================= P01 Become a provider + P02 Verification ================= */

const CITIES = ["Lagos Island", "Lagos Mainland", "Ikeja"];
/** Lagos has its own list; elsewhere the places the admin added for the state. */
const citiesOf = (s?: { name: string; areas: string[] }) => (!s || s.name === "Lagos" ? CITIES : s.areas);
const EXPERIENCE = ["Less than 1 year", "1–3 years", "3–5 years", "5+ years"];
const DOC_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const DOC_MAX = 3 * 1024 * 1024;

/** A picked document as a data URL (sent with the application until file storage exists). */
function readDataUrl(f: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(f);
  });
}

/**
 * P01. Signed-out visitors fill a new application (saved as a draft as they go, then submitted
 * for admin review). A signed-in provider uses the same screen to update areas and documents.
 */
export function PJoin() {
  const categories = useCategories();
  const { state } = useStore();
  const { saveApplication, submitApplication, setProvider, toast } = useActions();
  const router = useRouter();
  const params = useSearchParams();
  const ready = state.hydrated;
  const p = state.db.provider;
  const editing = state.providerSignedIn;
  const app = state.db.application;

  const [step, setStep] = useState(Number(params.get("step") ?? 1) === 2 ? 2 : 1);
  const [form, setForm] = useState({ name: "", business: "", phone: "", email: "", category: "Cleaning", experience: "1–3 years" });
  const [areas, setAreas] = useState<string[]>([]);
  const [city, setCity] = useState("Lagos Island");
  // States and areas come from the admin desk. A provider who already has areas starts in the state of the first one.
  const states = useStates();
  const [chosen, setChosen] = useState<string | null>(null);
  const st = states.find((s) => s.name === chosen) ?? states.find((s) => s.live && s.areas.includes(areas[0] ?? "")) ?? states.find((s) => s.live);
  const cities = citiesOf(st);
  const areaChoices = [...new Set([...(st?.areas ?? []), ...areas])];
  const pickState = (name: string) => {
    const to = states.find((s) => s.name === name);
    if (!to?.live) return;
    setChosen(name);
    setCity(citiesOf(to)[0] ?? name);
    if (!editing) setAreas([]);
    setErr("");
  };
  const [docs, setDocs] = useState<{ nin?: string; address?: string }>({});
  // Live mode: the files themselves (docs holds the names shown on screen).
  const [docData, setDocData] = useState<{ nin?: string; address?: string }>({});
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const [upFor, setUpFor] = useState<"nin" | "address">("nin");

  useEffect(() => {
    if (!ready) return;
    if (editing) {
      setForm({ name: p.name, business: p.business, phone: p.phone, email: "", category: "Cleaning", experience: "3–5 years" });
      setAreas(p.areas);
      setCity(p.city);
      setDocs({ nin: p.documents.find((d) => d.id === "nin")?.file, address: p.documents.find((d) => d.id === "address")?.file });
      setAgree(true);
    } else if (app) {
      if (app.status === "submitted" || app.status === "approved") router.replace("/provider/verification");
      setForm({ name: app.name, business: app.business, phone: app.phone, email: app.email, category: app.category, experience: app.experience });
      setAreas(app.areas);
      setChosen(app.state);
      setCity(app.city);
      setDocs(app.documents);
    }
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return <MLoading />;

  const digits = form.phone.replace(/\D/g, "");
  const next = () => {
    if (step === 1) {
      if (form.name.trim().split(/\s+/).length < 2) return setErr("Enter your first and last name.");
      if (form.business.trim().length < 2) return setErr("Add a business name (your own name is fine).");
      if (!/^0?[789][01]\d{8}$/.test(digits) && !editing) return setErr("Enter a valid Nigerian mobile number.");
      if (LIVE && !editing && !form.email.trim()) return setErr("Enter your email. We send your approval and sign-in codes there.");
      if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return setErr("Enter a valid email or leave it empty.");
      setErr("");
      if (!editing) saveApplication({ ...form, name: form.name.trim(), business: form.business.trim() });
      setStep(2);
      window.scrollTo(0, 0);
      return;
    }
    if (!areas.length) return setErr("Pick at least one area you serve.");
    if (!docs.nin || !docs.address) return setErr("Upload both documents to submit.");
    if (!editing && !agree) return setErr("Please confirm the details are correct.");
    if (editing) {
      setProvider({ name: form.name.trim(), business: form.business.trim(), phone: form.phone, areas, city, documents: p.documents.map((d) => ({ ...d, file: d.id === "nin" ? docs.nin : docs.address })) });
      toast("Profile updated");
      router.push("/provider/profile");
      return;
    }
    if (LIVE) {
      if (!docData.nin || !docData.address) return setErr("Upload both documents again to submit.");
      if (busy) return;
      setBusy(true);
      void api<{ application: { id: string; status: "submitted"; submittedAt: string } }>(null, "POST", "/v1/provider-applications", {
        name: form.name.trim(),
        business: form.business.trim(),
        phone: form.phone,
        email: form.email.trim(),
        category: form.category,
        state: st?.name ?? "Lagos",
        city,
        areas,
        experience: form.experience,
        documents: { nin: docData.nin, address: docData.address },
      })
        .then(({ application }) => {
          saveApplication({ id: application.id, areas, state: st?.name ?? "Lagos", city, documents: docs, status: "submitted", submittedAt: application.submittedAt, note: undefined });
          toast("Application submitted for verification");
          router.push("/provider/verification");
        })
        .catch((e) => setErr(e instanceof ApiError ? e.message : "We couldn't send your application. Check your connection and try again."))
        .finally(() => setBusy(false));
      return;
    }
    saveApplication({ areas, state: st?.name ?? "Lagos", city, documents: docs, status: "draft" });
    submitApplication();
    toast("Application submitted for verification");
    router.push("/provider/verification");
  };

  return (
    <MScreen
      label="Become a provider"
      bottom={<button type="button" className="btn p l pbtn" onClick={next} disabled={busy} aria-busy={busy}>{step === 1 ? "Continue" : editing ? "Save changes" : busy ? "Sending…" : "Submit for verification"}</button>}
    >
      <AppBar
        title={editing ? "Profile & areas" : "Become a provider"}
        back={step === 2 ? false : editing ? "/provider/profile" : "/become-a-provider"}
        end={<span className="txt">{step} of {editing ? 2 : 3}</span>}
      />
      {step === 2 ? (
        <button type="button" className="cbtn" aria-label="Back to step 1" onClick={() => setStep(1)} style={{ position: "absolute", left: 24, top: "calc(max(env(safe-area-inset-top), 12px) + 12px)" }}>
          <Ic n="arrowLeft" s={20} c="#0B1F3A" />
        </button>
      ) : null}
      <div className="m-body" style={{ paddingTop: 6 }}>
        <div style={{ display: "flex", gap: 6 }} aria-hidden="true">
          {(editing ? [1, 2] : [1, 2, 3]).map((n) => <i key={n} style={{ flex: 1, height: 4, borderRadius: 2, background: n <= step ? "#00A896" : "#E6EBF1" }} />)}
        </div>
        {step === 1 ? (
          <>
            <div>
              <h1 className="h2" style={{ fontSize: 22 }}>Tell us about you</h1>
              <p className="small" style={{ fontSize: 13, marginTop: 4 }}>Customers see your name and business on every quotation.</p>
            </div>
            {([["name", "Full name", "name", "Emeka Nwosu", "text"], ["business", "Business name", "organization", "Sparkle Pro Cleaning", "text"], ["phone", "Phone number", "tel", "812 556 0193", "tel"], ["email", LIVE && !editing ? "Email" : "Email (optional)", "email", "you@example.com", "email"]] as const).map(([k, l, ac, ph, t]) => (
              <div key={k}>
                <label className="m-label" htmlFor={`pj-${k}`}>{l}</label>
                <div className="inp"><input id={`pj-${k}`} type={t} autoComplete={ac} placeholder={ph} value={form[k]} onChange={(e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErr(""); }} /></div>
              </div>
            ))}
            <div>
              <span className="m-label">Service category</span>
              <div className="chips">
                {categories.filter((c) => c.name !== "More").map((c) => (
                  <button key={c.name} type="button" aria-pressed={form.category === c.name} className={`fchip ${form.category === c.name ? "t" : ""}`} onClick={() => (c.live ? setForm((f) => ({ ...f, category: c.name })) : toast(`${c.name} opens soon. Apply for cleaning today.`))} style={c.live ? undefined : { opacity: 0.55 }}>
                    {form.category === c.name ? <Ic n="check" s={14} c="#00877A" w={2.2} /> : null}
                    {c.name}{c.live ? "" : " · soon"}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="m-label">Cleaning experience</span>
              <div className="chips">{EXPERIENCE.map((x) => <button key={x} type="button" aria-pressed={form.experience === x} className={`fchip ${form.experience === x ? "t" : ""}`} onClick={() => setForm((f) => ({ ...f, experience: x }))}>{x}</button>)}</div>
            </div>
          </>
        ) : (
          <>
            <div>
              <h1 className="h2" style={{ fontSize: 22 }}>Where do you work?</h1>
              <p className="small" style={{ fontSize: 13, marginTop: 4 }}>Customers in these areas will see your services.</p>
            </div>
            <div style={{ display: "flex", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label className="m-label" htmlFor="pj-state">State</label>
                <div className="inp"><Ic n="pin" s={18} c="#00A896" /><select id="pj-state" style={{ minWidth: 0, textOverflow: "ellipsis" }} value={st?.name ?? ""} onChange={(e) => pickState(e.target.value)}>{states.map((s) => <option key={s.name} value={s.name} disabled={!s.live}>{s.live ? s.name : `${s.name} (soon)`}</option>)}</select><Ic n="chevronDown" s={16} c="#6B7A90" /></div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label className="m-label" htmlFor="pj-city">City</label>
                <div className="inp"><select id="pj-city" style={{ minWidth: 0, textOverflow: "ellipsis" }} value={city} onChange={(e) => setCity(e.target.value)}>{(cities.includes(city) ? cities : [city, ...cities]).map((c) => <option key={c}>{c}</option>)}</select><Ic n="chevronDown" s={16} c="#6B7A90" /></div>
              </div>
            </div>
            <div>
              <span className="m-label">Areas served <span style={{ color: "#98A4B5", fontWeight: 400 }}>({areas.length} selected)</span></span>
              <div className="chips">{areaChoices.map((a) => { const on = areas.includes(a); return <button key={a} type="button" aria-pressed={on} className={`fchip ${on ? "t" : ""}`} onClick={() => { setAreas((x) => (on ? x.filter((y) => y !== a) : [...x, a])); setErr(""); }}>{on ? <Ic n="check" s={14} c="#00877A" w={2.2} /> : null}{a}</button>; })}</div>
            </div>
            <div>
              <span className="m-label">Verification documents</span>
              <input
                ref={file}
                type="file"
                accept={LIVE ? DOC_TYPES.join(",") : "image/*,application/pdf"}
                className="sr-only"
                aria-label="Upload document"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && LIVE && !editing) {
                    const key = upFor;
                    if (!DOC_TYPES.includes(f.type)) toast("Upload a JPG, PNG or PDF");
                    else if (f.size > DOC_MAX) toast("Each document must be under 3 MB");
                    else
                      void readDataUrl(f).then(
                        (url) => {
                          setDocData((d) => ({ ...d, [key]: url }));
                          setDocs((d) => ({ ...d, [key]: f.name }));
                          setErr("");
                          toast(`${f.name} uploaded`);
                        },
                        () => toast("That file could not be read"),
                      );
                  } else if (f) {
                    if (f.size > 8 * 1024 * 1024) toast("Files must be under 8 MB");
                    else {
                      setDocs((d) => ({ ...d, [upFor]: f.name }));
                      setErr("");
                      toast(`${f.name} uploaded`);
                    }
                  }
                  e.target.value = "";
                }}
              />
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {([["nin", "Government ID", "NIN slip, national ID or passport", "idcard"], ["address", "Proof of address", "Utility bill, last 3 months", "home"]] as const).map(([id, name, hint, icon]) => {
                  const f = docs[id];
                  return (
                    <div key={id} className="m-card" style={{ padding: 14, display: "flex", gap: 12, alignItems: "center" }}>
                      <span className="ibox" style={{ width: 40, height: 40, borderRadius: 12, background: f ? undefined : "#EEF2F6" }}><Ic n={icon} s={18} c={f ? "#00A896" : "#6B7A90"} /></span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <b style={{ font: "600 14px/20px Plus Jakarta Sans" }}>{name}</b>
                        <div className="small" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{f ? `${f} · uploaded` : hint}</div>
                      </div>
                      {f ? (
                        <button type="button" onClick={() => { setUpFor(id); file.current?.click(); }} aria-label={`Replace ${name}`}><Badge label="Uploaded" cls="b-teal" /></button>
                      ) : (
                        <button type="button" className="btn s" style={{ height: 34 }} onClick={() => { setUpFor(id); file.current?.click(); }}><Ic n="upload" s={14} c="#00A896" />Upload</button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            {!editing ? (
              <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
                <input type="checkbox" className="sr-only" checked={agree} onChange={(e) => { setAgree(e.target.checked); setErr(""); }} />
                <span className={`cbox ${agree ? "a" : ""}`} aria-hidden="true">{agree ? <Ic n="check" s={14} c="#FFFFFF" w={2.4} /> : null}</span>
                <span className="small" style={{ fontSize: 13 }}>I confirm these details are correct and agree to Alihome&apos;s <a href="/terms" target="_blank" style={{ color: "#00877A", fontWeight: 700 }}>Terms</a>. I will take payment only through Alihome, never in cash or by direct transfer.</span>
              </label>
            ) : null}
            <div className="note"><Ic n="shield" s={18} c="#C98A00" /><span>An admin reviews every provider before your profile goes live.</span></div>
          </>
        )}
        {err ? <p className="err-text" role="alert">{err}</p> : null}
      </div>
    </MScreen>
  );
}

/** P02. Shows the application's review status; approval opens the provider dashboard. */
export function PVerification() {
  const { state } = useStore();
  const { providerSignIn, saveApplication, toast } = useActions();
  const router = useRouter();
  const ready = state.hydrated;
  const p = state.db.provider;
  const app = state.db.application;
  useEffect(() => {
    if (ready && !state.providerSignedIn && !app) router.replace("/become-a-provider");
  }, [ready, state.providerSignedIn, app, router]);
  // Live: the decision is made on the admin desk, so ask the server: on opening, every minute, and on coming back to the tab.
  const waiting = LIVE && ready && !state.providerSignedIn && app?.status === "submitted" ? app.id : undefined;
  useEffect(() => {
    if (!waiting) return;
    let alive = true;
    const ask = () =>
      void api<{ application: { status: "submitted" | "approved" | "rejected"; note: string | null; reviewedAt: string | null } }>(null, "GET", `/v1/provider-applications/${waiting}`)
        .then(({ application: a }) => {
          if (alive && a.status !== "submitted") saveApplication({ status: a.status, note: a.note ?? undefined, reviewedAt: a.reviewedAt ?? undefined });
        })
        .catch(() => undefined);
    ask();
    const t = setInterval(ask, 60_000);
    const seen = () => document.visibilityState === "visible" && ask();
    document.addEventListener("visibilitychange", seen);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [waiting, saveApplication]);
  if (!ready || (!state.providerSignedIn && !app)) return <MLoading />;

  const status = state.providerSignedIn ? "approved" : app!.status;
  const name = state.providerSignedIn ? p.name : app!.name;
  const business = state.providerSignedIn ? p.business : app!.business;
  const approved = status === "approved";
  const rejected = status === "rejected";
  const steps = [
    { t: "Account created", s: `${name} · ${business}`, done: true },
    { t: "Documents submitted", s: app?.submittedAt ? `NIN and proof of address · ${fmtAgo(app.submittedAt)} ago` : "NIN and proof of address", done: true },
    { t: "Admin review", s: approved ? "Approved" : rejected ? "Changes needed" : "In progress · usually within 24 hours", done: approved, current: !approved },
    { t: "Set up your service", s: approved ? "Add photos and details in your dashboard" : "Photos and details of what you offer, then you go live", done: false, current: approved },
  ];
  return (
    <MScreen
      wash
      label="Verification"
      bottom={
        approved && LIVE && !state.providerSignedIn ? (
          // Live: the account exists now, and opening it takes a log in with the application's email or phone.
          <Link href="/provider/login" className="btn p l pbtn">Log in to my dashboard</Link>
        ) : approved ? (
          <button type="button" className="btn p l pbtn" onClick={() => { providerSignIn(); toast(`Welcome to Alihome, ${name.split(" ")[0]}!`); router.push("/provider"); }}>Open my dashboard</button>
        ) : rejected ? (
          <button type="button" className="btn p l pbtn" onClick={() => { saveApplication({ status: "draft" }); router.push("/provider/join?step=2"); }}>Update my application</button>
        ) : (
          <>
            <Link href="/services" className="btn o l">See how customers find you</Link>
            <button type="button" className="btn g" onClick={() => toast("Support: providers@alihome.ng · replies within 24 hours")}>Contact support</button>
          </>
        )
      }
    >
      <div className="m-body" style={{ paddingTop: 40, alignItems: "center", textAlign: "center" }}>
        <div style={{ width: 132, height: 132, borderRadius: "50%", background: "rgba(0,168,150,.1)", display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
          <div style={{ width: 84, height: 84, borderRadius: 26, background: rejected ? "linear-gradient(135deg,#F07B7E,#D13438)" : "linear-gradient(135deg,#14C2AD,#00897B)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 12px 24px rgba(0,168,150,.3)" }}>
            <Ic n={approved ? "shield" : rejected ? "alert" : "shieldClock"} s={38} c="#FFFFFF" />
          </div>
          <span style={{ position: "absolute", right: 18, top: 14, width: 24, height: 24, borderRadius: "50%", background: approved ? "#00A896" : rejected ? "#D13438" : "#FFB703", border: "3px solid #fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Ic n={approved ? "check" : rejected ? "close" : "clock"} s={12} c={approved || rejected ? "#FFFFFF" : "#0B1F3A"} w={2.4} />
          </span>
        </div>
        <h1 className="h2" style={{ fontSize: 24 }}>{approved ? "You're verified!" : rejected ? "We need a few changes" : "Verification in progress"}</h1>
        <p className="p" style={{ fontSize: 14 }}>
          {approved
            ? `Your account is approved. ${LIVE && !state.providerSignedIn ? `Log in with ${app?.email || "your email"} or your phone number. ` : ""}One step is left: add photos and details of your service. Customers see you once it's reviewed.`
            : rejected
              ? app?.note || "Please re-upload a clearer ID and a utility bill from the last 3 months."
              : `Thanks, ${name.split(" ")[0]}! Our team is checking your documents. We'll notify you in the app and by email once you're approved.`}
        </p>
        <div className="m-card" style={{ padding: 18, width: "100%", textAlign: "left" }}>
          <ol className="tline" style={{ listStyle: "none" }}>
            {steps.map((s) => (
              <li key={s.t} className={`ti ${s.done ? "d" : s.current ? "c" : ""}`}>
                <div className="dot">{s.done ? <Ic n="check" s={14} c="#FFFFFF" w={2.6} /> : s.current ? <i style={{ width: 10, height: 10, borderRadius: "50%", background: rejected ? "#D13438" : "#00A896" }} /> : null}</div>
                <div><b style={s.done || s.current ? undefined : { color: "#98A4B5" }}>{s.t}</b><span>{s.s}</span></div>
              </li>
            ))}
          </ol>
        </div>
        {status === "submitted" && LIVE ? (
          <div className="note t" style={{ width: "100%", textAlign: "left", alignItems: "center" }}>
            <Ic n="info" s={18} c="#00A896" />
            <span style={{ flex: 1 }}>Once approved, we email {app?.email || "you"}. Then <Link href="/provider/login" style={{ color: "#00877A", fontWeight: 700 }}>log in</Link> with that email or your phone number.</span>
          </div>
        ) : status === "submitted" ? (
          <Link href="/admin/providers?tab=pending" className="note t" style={{ width: "100%", textAlign: "left", alignItems: "center" }}>
            <Ic n="info" s={18} c="#00A896" />
            <span style={{ flex: 1 }}><b>Demo:</b> approve this application from Admin → Providers (opens in this browser) and this screen updates.</span>
            <Ic n="chevronRight" s={16} c="#00A896" />
          </Link>
        ) : null}
      </div>
    </MScreen>
  );
}
