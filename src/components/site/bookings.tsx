"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Star } from "@/components/design/glyphs";
import { ConfirmRelease } from "@/components/design/confirm-release";
import { DisputeCard } from "@/components/design/dispute-card";
import { Ic } from "@/components/design/ic";
import { CUSTOMER_PAY_RULE, HOLD_RULE, reportHref } from "@/lib/policy";
import { Photo } from "@/components/design/photo";
import { getProvider } from "@/lib/catalog";
import type { Booking } from "@/lib/data/types";
import { CUSTOMER_STATUS, autoReleaseAt, cancelNote, canDispute, coverOf, fmtDay, fmtDayTime, fmtShort, isActive, naira, paymentLine, timeline, rate } from "@/lib/data/view";
import { ME, useActions, useRequireUser, useStore } from "@/lib/store";

type Tab = "active" | "completed" | "cancelled";
const CARD_SHADOW = "0 1px 2px rgba(11,31,58,.04),0 8px 24px rgba(11,31,58,.06)";

/** Desktop frame 08 — bookings list and tracker. `initialId` selects a booking (/bookings/[id]). */
export function Bookings({ initialId }: { initialId?: string }) {
  const me = useRequireUser();
  const { state } = useStore();
  const params = useSearchParams();
  const db = state.db;
  const mine = db.bookings.filter((b) => b.customerId === ME);
  const lists: Record<Tab, Booking[]> = {
    active: mine.filter(isActive),
    completed: mine.filter((b) => b.status === "completed"),
    cancelled: mine.filter((b) => b.status === "cancelled" || b.status === "declined"),
  };
  const initialTab = (params.get("tab") as Tab) || (initialId ? (Object.keys(lists) as Tab[]).find((t) => lists[t].some((b) => b.id === initialId)) : undefined) || "active";
  const [tab, setTab] = useState<Tab>(initialTab);
  const [sel, setSel] = useState<string | undefined>(initialId);
  useEffect(() => {
    if (state.hydrated && initialId) {
      const t = (Object.keys(lists) as Tab[]).find((k) => lists[k].some((b) => b.id === initialId));
      if (t) setTab(t);
    }
  }, [state.hydrated, initialId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state.hydrated || !me) return <div style={{ height: 900 }} />;
  const current = lists[tab].find((b) => b.id === sel) ?? lists[tab][0];

  return (
    <div className="wrap" style={{ paddingTop: 28, paddingBottom: 64, display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
        <h1 className="wh1" style={{ fontSize: 32, lineHeight: "40px" }}>My bookings</h1>
        <div className="utabs" style={{ border: "none" }} role="tablist" aria-label="Booking status">
          {(["active", "completed", "cancelled"] as const).map((t) => (
            <div key={t} role="tab" tabIndex={0} aria-selected={tab === t} className={tab === t ? "a" : ""} style={{ cursor: "pointer" }} onClick={() => { setTab(t); setSel(undefined); }} onKeyDown={(e) => e.key === "Enter" && (setTab(t), setSel(undefined))}>
              {t[0].toUpperCase() + t.slice(1)} ({lists[t].length})
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", gap: 28, alignItems: "flex-start" }}>
        <ul style={{ width: 400, flex: "none", display: "flex", flexDirection: "column", gap: 12, listStyle: "none" }} aria-label={`${tab} bookings`}>
          {lists[tab].map((b) => {
            const p = getProvider(b.providerId);
            const on = current?.id === b.id;
            const st = CUSTOMER_STATUS[b.status];
            return (
              <li key={b.id}>
                <button type="button" onClick={() => setSel(b.id)} aria-current={on ? "true" : undefined} style={{ width: "100%", textAlign: "left", display: "flex", gap: 12, alignItems: "center", padding: 14, borderRadius: 18, background: "#fff", boxShadow: on ? "inset 0 0 0 1.5px #00A896,0 8px 24px rgba(11,31,58,.06)" : CARD_SHADOW }}>
                  <div className="ph" style={{ width: 56, height: 56, borderRadius: 14, backgroundImage: `url(${coverOf(b)})`, flex: "none" }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{b.title}</b>
                    <div className="small">{p.name} · {b.status === "requested" ? `Requested ${fmtShort(b.events[0].at)}` : fmtDay(b.date)}</div>
                    <div style={{ marginTop: 6 }}><span className={`badge ${st.badge}`}><i />{st.label}</span></div>
                  </div>
                </button>
              </li>
            );
          })}
          {lists[tab].length === 0 ? <li className="p" style={{ padding: 20 }}>No {tab} bookings.</li> : null}
        </ul>
        {current ? <Detail b={current} /> : null}
      </div>
    </div>
  );
}

function Detail({ b }: { b: Booking }) {
  const { cancel, review, toast } = useActions();
  const p = getProvider(b.providerId);
  const st = CUSTOMER_STATUS[b.status];
  const steps = timeline(b);
  const dead = b.status === "cancelled" || b.status === "declined";
  const [rating, setRating] = useState(0);

  return (
    <article className="wcard shadow" style={{ flex: 1, padding: 28, display: "flex", flexDirection: "column", gap: 20 }} aria-labelledby="bk-title">
      <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
        <div className="ph" style={{ width: 72, height: 72, borderRadius: 18, backgroundImage: `url(${coverOf(b)})`, flex: "none" }} />
        <div style={{ flex: 1 }}>
          <div className="small">{b.ref ?? b.id}</div>
          <h2 id="bk-title" className="h2" style={{ fontSize: 22 }}>{b.title}</h2>
          <div className="small" style={{ fontSize: 13 }}>{fmtDay(b.date)} · {b.address.line}</div>
        </div>
        <span className={`badge ${st.badge}`}><i />{st.label}</span>
      </div>
      <div style={{ display: "flex", gap: 24 }}>
        <div style={{ flex: 1 }}>
          <span className="lbl">Progress</span>
          {dead ? (
            <div className="note"><Ic n="info" s={18} c="#C98A00" /><span>{b.status === "cancelled" ? `Cancelled: ${b.cancelReason ?? "by you"}.` : "This request was declined."} {cancelNote(b)}</span></div>
          ) : (
            <ol className="tline" style={{ listStyle: "none" }}>
              {steps.map((s) => (
                <li key={s.title} className={`ti ${s.done ? "d" : s.current ? "c" : ""}`}>
                  <div className="dot">{s.done ? <Ic n="check" s={14} c="#FFFFFF" w={2.6} /> : s.current ? <i style={{ width: 10, height: 10, borderRadius: "50%", background: "#00A896" }} /> : null}</div>
                  <div><b style={s.done || s.current ? undefined : { color: "#98A4B5" }}>{s.title}</b><span>{s.sub}</span></div>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div style={{ width: 320, display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="card" style={{ background: "#F7F9FB", display: "flex", gap: 12, alignItems: "center" }}>
            <Photo src={p.avatar} alt="" className="avs" style={{ width: 44, height: 44 }} sizes="44px" />
            <div style={{ flex: 1 }}>
              <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{p.name}</b>
              <div className="r"><Star s={12} /><b style={{ fontSize: 12 }}>{rate(p.rating)}</b>· Provider</div>
            </div>
            <Link href={`/messages?with=${p.id}`} className="cbtn" aria-label={`Chat with ${p.name}`}><Ic n="chat" s={18} c="#00A896" /></Link>
            <button type="button" className="cbtn t" aria-label={`Call ${p.name}`} onClick={() => toast(`Calling ${p.name} through Alihome…`)}><Ic n="phone" s={18} c="#FFFFFF" /></button>
          </div>
          <div className="card" style={{ background: "#F7F9FB", display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="kv" style={{ fontSize: 13 }}><span>Quotation</span><b>{b.quotation?.ref ?? "Pending"}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>{b.quotation?.status === "accepted" ? "Approved amount" : "Quoted amount"}</span><b>{b.quotation ? naira(b.quotation.amount) : "—"}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Payment</span><b>{paymentLine(b)}</b></div>
          </div>
          <DisputeCard key={b.id} b={b} role="customer" />
          {b.status === "in_progress" ? <div className="note t"><Ic n="lock" s={18} c="#00A896" /><span>{autoReleaseAt(b) ? `Confirm or open a dispute by ${fmtDayTime(autoReleaseAt(b)!)}. After that the payment is released automatically.` : HOLD_RULE}</span></div> : null}
          {["awaiting_payment", "scheduled"].includes(b.status) ? (
            <div className="note"><Ic n="shield" s={18} c="#C98A00" /><span>{CUSTOMER_PAY_RULE} <Link href={reportHref(b.id)} style={{ fontWeight: 700, textDecoration: "underline" }}>Report</Link></span></div>
          ) : null}
          {b.status === "completed" ? (
            <div className="card" style={{ background: "#F7F9FB" }}>
              <span className="lbl">{b.review ? "Your review" : `Rate ${p.name.split(" ")[0]}`}</span>
              <div className="stars" role="radiogroup" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={(b.review?.stars ?? rating) === n} disabled={Boolean(b.review)} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setRating(n)}>
                    <Star s={24} c={n <= (b.review?.stars ?? rating) ? "#FFB703" : "#DCE3EA"} />
                  </button>
                ))}
              </div>
              {b.review ? <p className="small" style={{ marginTop: 6 }}>“{b.review.text}”</p> : rating ? (
                <button type="button" className="btn s" style={{ marginTop: 10, width: "100%" }} onClick={() => { review(b.id, { stars: rating, tags: [], text: `${["", "Poor", "Fair", "Good", "Great", "Excellent"][rating]} service.`, photos: [] }); toast("Thanks for your review!"); }}>Submit rating</button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      <div className="hr" />
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        {["requested", "quoted", "awaiting_payment", "scheduled"].includes(b.status) ? (
          <button type="button" style={{ font: "600 14px/20px Plus Jakarta Sans", color: "#D13438" }} onClick={() => { cancel(b.id, "Cancelled from My bookings"); toast(b.payment ? `Booking cancelled. ${naira(b.payment.amount)} will be refunded.` : "Booking cancelled. Nothing was charged."); }}>Cancel booking</button>
        ) : null}
        <Link href={`/help?booking=${b.id}`} style={{ font: "600 14px/20px Plus Jakarta Sans", color: "#6B7A90" }}>{canDispute(b) ? "Not happy? Open a dispute" : "Report a problem"}</Link>
        <div style={{ marginLeft: "auto", width: 300 }}>
          {b.status === "quoted" ? (
            <Link href={`/messages?with=${p.id}`} className="btn p l pbtn" style={{ width: "100%" }}><Ic n="receipt" s={18} c="#FFFFFF" />Review quotation</Link>
          ) : b.status === "awaiting_payment" ? (
            <Link href={`/checkout?booking=${b.id}`} className="btn p l pbtn" style={{ width: "100%" }}><Ic n="card" s={18} c="#FFFFFF" />Pay {naira(b.quotation!.amount)}</Link>
          ) : b.status === "in_progress" || b.status === "disputed" ? (
            <ConfirmRelease key={b.id} b={b} onDone={() => undefined} />
          ) : b.status === "completed" || dead ? (
            <Link href={`/quote?service=${b.listingSlug}`} className="btn o l" style={{ width: "100%" }}>Book again</Link>
          ) : (
            <button type="button" className="btn l dis" style={{ width: "100%" }} disabled title="Available once the job is in progress">
              <Ic n="check" s={18} c="#98A4B5" />
              Confirm job completed
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
