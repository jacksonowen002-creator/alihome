"use client";

import Link from "next/link";
import { useState } from "react";
import { Ic } from "@/components/design/ic";
import { AppBar, MScreen } from "@/components/mobile/kit";
import type { Audience, Ticket } from "@/lib/data/types";
import { fmtAgo } from "@/lib/data/view";
import { useStore } from "@/lib/store";
import { SUPPORT_TOPICS, useSupport } from "@/lib/support";

const CARD = { padding: 16, display: "flex", flexDirection: "column", gap: 12 } as const;

/** Contact the Alihome team and read the answers. Visitors can write too, with an email address to answer to. */
export function Support({ app }: { app: Audience }) {
  const { state } = useStore();
  const signedIn = app === "provider" ? state.providerSignedIn : state.signedIn;
  const as = state.hydrated && signedIn ? app : null;
  const { tickets, send, reply } = useSupport(as);
  const { toast } = useStore();
  const [topic, setTopic] = useState(SUPPORT_TOPICS[0]!);
  const [message, setMessage] = useState("");
  const [who, setWho] = useState({ name: "", email: "" });
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (message.trim().length < 10) return toast("Tell us a little more, so we can help");
    if (!as && (who.name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(who.email.trim()))) return toast("Add your name and a valid email, so we can answer");
    setBusy(true);
    const ok = await send({ topic, message: message.trim(), ...(as ? {} : { name: who.name.trim(), email: who.email.trim() }) });
    setBusy(false);
    if (!ok) return;
    setMessage("");
    toast(as ? "Sent. You'll get a notification when we answer." : "Sent. We'll answer by email.");
  }

  return (
    <MScreen tabs={app} label="Support">
      <AppBar title="Support" back={app === "provider" ? "/provider/profile" : "/account"} />
      <div className="m-body" style={{ paddingTop: 6 }}>
        <p className="p" style={{ fontSize: 14 }}>
          Questions about your account, a payment or the app? Write to us.
          {app === "customer" ? <> A problem with one booking? <Link href="/help" style={{ color: "#00877A", fontWeight: 600 }}>Report it from the booking</Link>, so we see the details.</> : null}
        </p>
        {tickets.map((t) => <TicketCard key={t.id} t={t} reply={reply} />)}
        <form className="m-card" style={CARD} onSubmit={submit} noValidate>
          <h2 className="m-sec-t" style={{ fontSize: 16 }}>{tickets.length ? "New message" : "Write to us"}</h2>
          <div>
            <label className="lbl" htmlFor="sp-topic">Topic</label>
            <div className="inp"><select id="sp-topic" value={topic} onChange={(e) => setTopic(e.target.value)}>{SUPPORT_TOPICS.map((x) => <option key={x}>{x}</option>)}</select></div>
          </div>
          {as ? null : (
            <>
              <div><label className="lbl" htmlFor="sp-name">Your name</label><div className="inp"><input id="sp-name" autoComplete="name" value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} maxLength={80} /></div></div>
              <div><label className="lbl" htmlFor="sp-email">Email for our answer</label><div className="inp"><input id="sp-email" type="email" autoComplete="email" value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} maxLength={254} /></div></div>
            </>
          )}
          <div>
            <label className="lbl" htmlFor="sp-msg">Message</label>
            <textarea id="sp-msg" className="ta" style={{ width: "100%", height: 110, resize: "none", outline: "none", display: "block" }} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What happened, and what do you need?" maxLength={2000} />
          </div>
          <button type="submit" className="btn p l pbtn" disabled={busy} aria-busy={busy}><Ic n="send" s={18} c="#FFFFFF" />{busy ? "Sending…" : "Send"}</button>
        </form>
      </div>
    </MScreen>
  );
}

function TicketCard({ t, reply }: { t: Ticket; reply: (id: string, text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section className="m-card" style={CARD} aria-label={`${t.topic}, ${t.ref}`}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <div><b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{t.topic}</b><div className="small">{t.ref} · {fmtAgo(t.updatedAt)}</div></div>
        <span className={`badge ${t.open ? "b-amber" : "b-gray"}`} style={{ alignSelf: "flex-start" }}><i />{t.open ? (t.messages.at(-1)?.from === "admin" ? "Answered" : "Open") : "Closed"}</span>
      </div>
      <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
        {t.messages.map((m, i) => (
          <li key={i} style={{ background: m.from === "admin" ? "#E6F6F4" : "#F7F9FB", borderRadius: 12, padding: "10px 12px", marginLeft: m.from === "user" ? 24 : 0, marginRight: m.from === "user" ? 0 : 24 }}>
            <div className="small"><b>{m.from === "admin" ? "Alihome" : "You"}</b> · {fmtAgo(m.at)}</div>
            <p style={{ font: "400 13px/19px Plus Jakarta Sans", color: "#3B4A60", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.text}</p>
          </li>
        ))}
      </ul>
      <form style={{ display: "flex", gap: 8 }} onSubmit={async (e) => { e.preventDefault(); if (text.trim().length < 2) return; setBusy(true); if (await reply(t.id, text.trim())) setText(""); setBusy(false); }}>
        <label className="inp" style={{ flex: 1, minWidth: 0, height: 44 }}><span className="sr-only">Reply</span><input value={text} onChange={(e) => setText(e.target.value)} placeholder={t.open ? "Reply…" : "Reply to open it again…"} maxLength={2000} /></label>
        <button type="submit" className="btn p" style={{ height: 44 }} disabled={busy || text.trim().length < 2}>Send</button>
      </form>
    </section>
  );
}
