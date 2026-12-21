"use client";

import { PAY_NAME } from "@/lib/pay-provider";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Star } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import Link from "next/link";
import { OFF_PLATFORM_REASON } from "@/lib/policy";
import { CaseFile } from "@/components/admin/case-file";
import { DisputePanel } from "@/components/admin/dispute-panel";
import { respondState } from "@/components/design/dispute-card";
import { AdminHead, Who, matches, useAdminSearch } from "@/components/admin/admin-shell";
import { getProvider } from "@/lib/catalog";
import type { Complaint } from "@/lib/data/types";
import { customerOf, fmtAgo, fmtShort, naira, netPaid } from "@/lib/data/view";
import { useAdminActions, useAdminDb } from "@/lib/admin-store";

const STATUS: Record<Complaint["status"], [string, string]> = {
  open: ["Open", "b-red"],
  investigating: ["Investigating", "b-amber"],
  refund_recorded: ["Refund recorded", "b-blue"],
  resolved: ["Resolved", "b-gray"],
};

/** Reviews shown at first, and added by each "Show more". */
const REVIEWS_STEP = 8;

/** Admin complaints, refunds & review moderation (frame A06) on shared data. */
export function AdminComplaints() {
  const q = useAdminSearch();
  const params = useSearchParams();
  const db = useAdminDb();
  const { setComplaint, setReviewHidden, toast } = useAdminActions();
  const cref = (c: Complaint) => c.ref ?? c.id;
  const bref = (id: string) => db.bookings.find((b) => b.id === id)?.ref ?? id;
  const [tab, setTab] = useState<"complaints" | "cancellations">("complaints");
  const [sel, setSel] = useState<string | null>(params.get("id"));
  const [note, setNote] = useState("");
  const [statusOpen, setStatusOpen] = useState(false);
  const [refund, setRefund] = useState<string | null>(null);
  const [reviewFilter, setReviewFilter] = useState<"all" | "flagged" | "hidden">("all");
  const [reviewCount, setReviewCount] = useState(REVIEWS_STEP);

  const booking = (id: string) => db.bookings.find((b) => b.id === id);
  const who = (bookingId: string) => {
    const b = booking(bookingId);
    const c = b ? customerOf(db, b) : undefined;
    return { b, c, p: b ? getProvider(b.providerId) : undefined };
  };
  const complaints = db.complaints.filter((c) => {
    const { b, c: cu, p } = who(c.bookingId);
    return matches(q, c.id, c.bookingId, c.reason, cu?.name, p?.name, b?.title);
  });
  const cancellations = db.bookings.filter((b) => (b.status === "cancelled" || b.status === "declined") && matches(q, b.id, b.title, b.cancelReason));
  const cur = db.complaints.find((c) => c.id === sel) ?? complaints[0];
  const curPay = cur ? booking(cur.bookingId)?.payment : undefined;
  // Only released money is refunded here. Held money is refunded by a dispute decision or by cancelling the booking.
  const paidAmount = curPay?.status === "released" ? netPaid(curPay) : 0;
  const disputed = Boolean(cur?.dispute);
  const reviews = db.bookings
    .filter((b) => b.review)
    .filter((b) => (reviewFilter === "all" ? true : reviewFilter === "flagged" ? b.review!.flagged : b.review!.hidden))
    .sort((a, b) => Number(Boolean(b.review!.flagged && !b.review!.hidden)) - Number(Boolean(a.review!.flagged && !a.review!.hidden)) || b.review!.at.localeCompare(a.review!.at));

  return (
    <>
      <AdminHead title="Complaints, refunds & reviews" sub="Track issues with notes and status, record refunds and moderate reviews." />
      <div style={{ display: "flex", gap: 16, flex: 1, minHeight: 0 }}>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          <section className="panel shadow" aria-labelledby="cmp-h">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h3 id="cmp-h">Complaints &amp; cancellations</h3>
              <div className="utabs" style={{ border: "none", gap: 18 }} role="tablist">
                {(["complaints", "cancellations"] as const).map((t) => (
                  <div key={t} role="tab" tabIndex={0} aria-selected={tab === t} className={tab === t ? "a" : ""} style={{ cursor: "pointer" }} onClick={() => setTab(t)} onKeyDown={(e) => e.key === "Enter" && setTab(t)}>
                    {t === "complaints" ? `Complaints (${db.complaints.length})` : `Cancellations (${cancellations.length})`}
                  </div>
                ))}
              </div>
            </div>
            {tab === "complaints" ? (
              <table>
                <thead><tr><th>Ticket</th><th>Customer</th><th>Provider</th><th>Reason</th><th>Status</th></tr></thead>
                <tbody>
                  {complaints.map((c) => {
                    const { c: cu, p } = who(c.bookingId);
                    return (
                      <tr key={c.id} style={{ background: c.id === cur?.id ? "#F2FBFA" : undefined, cursor: "pointer" }} onClick={() => { setSel(c.id); setStatusOpen(false); setRefund(null); }}>
                        <td><b>{cref(c)}</b><div className="small">{bref(c.bookingId)} · {fmtAgo(c.at)}</div></td>
                        <td><div className="who"><Who name={cu?.name ?? "Customer"} src={cu?.avatar} /><div><b>{cu?.name}</b></div></div></td>
                        <td>{p?.name}</td>
                        <td>{c.reason}{c.reason === OFF_PLATFORM_REASON ? <div style={{ marginTop: 4 }}><span className="badge b-red">Policy breach</span></div> : c.dispute ? <div style={{ marginTop: 4 }}><DisputeBadge c={c} /></div> : null}</td>
                        <td><span className={`badge ${STATUS[c.status][1]}`}><i />{STATUS[c.status][0]}</span></td>
                      </tr>
                    );
                  })}
                  {complaints.length === 0 ? <tr><td colSpan={5} className="p">No complaints. 🎉</td></tr> : null}
                </tbody>
              </table>
            ) : (
              <table>
                <thead><tr><th>Booking</th><th>Customer</th><th>Provider</th><th>Reason</th><th>When</th></tr></thead>
                <tbody>
                  {cancellations.map((b) => {
                    const cu = customerOf(db, b);
                    return (
                      <tr key={b.id}>
                        <td><b>{b.ref ?? b.id}</b><div className="small">{b.title}</div></td>
                        <td><div className="who"><Who name={cu.name} src={cu.avatar} /><div><b>{cu.name}</b></div></div></td>
                        <td>{getProvider(b.providerId).name}</td>
                        <td>{b.status === "declined" ? "Declined" : b.cancelReason ?? "Cancelled"}</td>
                        <td className="small">{fmtShort(b.events.at(-1)?.at ?? b.date)}</td>
                      </tr>
                    );
                  })}
                  {cancellations.length === 0 ? <tr><td colSpan={5} className="p">No cancellations.</td></tr> : null}
                </tbody>
              </table>
            )}
          </section>

          <section id="reviews" className="panel shadow" style={{ scrollMarginTop: 24 }} aria-labelledby="rv-h">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
              <h3 id="rv-h">Reviews moderation</h3>
              <div style={{ display: "flex", gap: 6 }}>
                {(["all", "flagged", "hidden"] as const).map((f) => (
                  <button key={f} type="button" className={`fchip ${reviewFilter === f ? "a" : ""}`} style={{ height: 30, padding: "0 12px" }} onClick={() => { setReviewFilter(f); setReviewCount(REVIEWS_STEP); }}>{f[0].toUpperCase() + f.slice(1)}</button>
                ))}
              </div>
            </div>
            {reviews.length === 0 ? <p className="small" style={{ padding: "12px 0" }}>No reviews in this list.</p> : null}
            {reviews.slice(0, reviewCount).map((b) => {
              const r = b.review!;
              const cu = customerOf(db, b);
              return (
                <div key={b.id} style={{ display: "flex", gap: 10, padding: "12px 0", borderBottom: "1px solid #EEF2F6", opacity: r.hidden ? 0.5 : 1 }}>
                  <Who name={cu.name} src={cu.avatar} size={34} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <b style={{ font: "600 13px/18px Plus Jakarta Sans" }}>{cu.name} → {getProvider(b.providerId).name}</b>
                      <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        {r.hidden ? <span className="badge b-gray">Hidden</span> : r.flagged ? <span className="badge b-red"><i />Flagged</span> : null}
                        <span className="small">{fmtAgo(r.at)}</span>
                      </span>
                    </div>
                    <div className="stars" role="img" aria-label={`${r.stars} out of 5`}>{[1, 2, 3, 4, 5].map((n) => (n <= r.stars ? <Star key={n} s={12} /> : <Ic key={n} n="starO" s={12} c="#D5DCE4" w={1.6} />))}</div>
                    <div className="small" style={{ fontSize: 12, marginTop: 4, whiteSpace: "normal" }}>{r.text}</div>
                    <div className="small" style={{ marginTop: 2 }}>{b.title} · {b.ref ?? b.id}</div>
                  </div>
                  <button type="button" className={`sbtn ${r.flagged && !r.hidden ? "d" : "o"}`} style={{ alignSelf: "center" }} onClick={async () => { if (await setReviewHidden(b.id, !r.hidden)) toast(r.hidden ? "Review is visible again" : "Review hidden from the provider profile"); }}>
                    <Ic n={r.hidden ? "eye" : "eyeOff"} s={14} c={r.flagged && !r.hidden ? "#D13438" : "#0B1F3A"} />
                    {r.hidden ? "Show" : "Hide"}
                  </button>
                </div>
              );
            })}
            {reviews.length > reviewCount ? <button type="button" className="sbtn o" style={{ marginTop: 14 }} onClick={() => setReviewCount((n) => n + REVIEWS_STEP)}>Show more ({reviews.length - reviewCount} left)</button> : null}
          </section>
        </div>

        {cur ? (
          <aside className="panel shadow keep" style={{ width: 380, flex: "none", display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="tk-h">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 id="tk-h">{cref(cur)}</h3>
              <span className={`badge ${STATUS[cur.status][1]}`}><i />{STATUS[cur.status][0]}</span>
            </div>
            <div className="kv" style={{ fontSize: 13 }}><span>Booking</span><b>{bref(cur.bookingId)}{who(cur.bookingId).b?.quotation ? ` · ${naira(who(cur.bookingId).b!.quotation!.amount)}` : ""}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Customer</span><b>{who(cur.bookingId).c?.name}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Reason</span><b>{cur.reason}</b></div>
            {cur.reason === OFF_PLATFORM_REASON ? <Link href={`/admin/providers?review=${encodeURIComponent(who(cur.bookingId).p?.name ?? "")}`} className="btn o" style={{ height: 40 }}>Review {who(cur.bookingId).p?.name}</Link> : null}
            {cur.refund ? <div className="kv" style={{ fontSize: 13 }}><span>Refund</span><b style={{ color: "#2D6CDF" }}>{naira(cur.refund)}</b></div> : null}
            <p className="small" style={{ fontSize: 13, lineHeight: "19px", color: "#3B4A60" }}>“{cur.details}”</p>
            {cur.photos.length ? (
              <div style={{ display: "flex", gap: 8 }}>
                {cur.photos.map((src, i) => <div key={i} className="thumb" role="img" aria-label="Evidence photo" style={{ width: 64, height: 64, borderRadius: 12, backgroundImage: `url(${src})` }} />)}
              </div>
            ) : null}
            {booking(cur.bookingId) ? <CaseFile key={cur.id} c={cur} b={booking(cur.bookingId)!} /> : null}
            <span className="lbl" style={{ margin: 0 }}>Status</span>
            <div style={{ position: "relative" }}>
              <button type="button" className="inp" style={{ height: 44, width: "100%" }} disabled={Boolean(cur.dispute?.decision)} aria-haspopup="listbox" aria-expanded={statusOpen} onClick={() => setStatusOpen((v) => !v)}>
                <span className={`badge ${STATUS[cur.status][1]}`}><i />{STATUS[cur.status][0]}</span>
                <span style={{ marginLeft: "auto" }}><Ic n="chevronDown" s={16} c="#6B7A90" /></span>
              </button>
              {statusOpen ? (
                <ul role="listbox" className="wcard fade-in" style={{ position: "absolute", left: 0, right: 0, top: 50, padding: 6, zIndex: 5, listStyle: "none", boxShadow: "0 16px 40px rgba(11,31,58,.14)" }}>
                  {(Object.keys(STATUS) as Complaint["status"][]).filter((s) => !disputed || s === "open" || s === "investigating").map((s) => (
                    <li key={s} role="option" aria-selected={s === cur.status} tabIndex={0} className="pnav" style={{ height: 40 }} onClick={() => { setStatusOpen(false); if (s === "refund_recorded") return paidAmount ? setRefund("") : toast("There is no released payment to refund"); void setComplaint(cur.id, { status: s }).then((ok) => ok && toast(`${cref(cur)} marked ${STATUS[s][0].toLowerCase()}`)); }}>
                      <span className={`badge ${STATUS[s][1]}`}><i />{STATUS[s][0]}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            {disputed && booking(cur.bookingId) ? <DisputePanel key={cur.id} c={cur} b={booking(cur.bookingId)!} /> : null}
            <span className="lbl" style={{ margin: 0 }}>Notes</span>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 200, overflowY: "auto" }}>
              {(cur.notes ?? []).length === 0 ? <p className="small">No notes yet.</p> : null}
              {(cur.notes ?? []).map((n, i) => (
                <div key={i} style={{ padding: "10px 12px", borderRadius: 12, background: "#F7F9FB" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ font: "600 12px/16px Plus Jakarta Sans" }}>{n.who}</b><span className="small">{fmtAgo(n.at)}</span></div>
                  <div className="small" style={{ fontSize: 13, lineHeight: "18px", color: "#3B4A60", marginTop: 4 }}>{n.text}</div>
                </div>
              ))}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); if (!note.trim()) return; void setComplaint(cur.id, {}, note.trim()); setNote(""); }}>
              <label className="inp" style={{ height: 44 }}>
                <span className="sr-only">Add a note</span>
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note…" maxLength={300} />
                {note.trim() ? <button type="submit" aria-label="Save note"><Ic n="send" s={16} c="#00A896" /></button> : null}
              </label>
            </form>
            {refund !== null ? (
              <form
                style={{ display: "flex", gap: 8 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = Number(refund.replace(/\D/g, ""));
                  if (!v || v > paidAmount) return toast(`Refund must be between ₦1 and ${naira(paidAmount)}`);
                  setRefund(null);
                  void setComplaint(cur.id, { status: "refund_recorded", refund: v }, `Refund of ${naira(v)} recorded (processed in ${PAY_NAME}).`).then((ok) => ok && toast(`Refund of ${naira(v)} recorded for ${cref(cur)}`));
                }}
              >
                <label className="inp" style={{ height: 44, flex: 1 }}><span style={{ color: "#6B7A90" }}>₦</span><span className="sr-only">Refund amount</span><input autoFocus inputMode="numeric" value={refund} onChange={(e) => { const n = e.target.value.replace(/\D/g, ""); setRefund(n ? Number(n).toLocaleString("en-NG") : ""); }} placeholder="Amount" /></label>
                <button type="submit" className="btn p" style={{ height: 44 }}>Record</button>
              </form>
            ) : null}
            {disputed ? null : <div style={{ display: "flex", gap: 10, marginTop: "auto" }}>
              <button type="button" className="btn o  " style={{ flex: 1, height: 44 }} disabled={!paidAmount || cur.status === "refund_recorded"} onClick={() => setRefund(refund === null ? "" : null)}>
                <Ic n="receipt" s={18} c="#0B1F3A" />
                Record refund
              </button>
              <button type="button" className="btn p  " style={{ flex: 1, height: 44 }} disabled={cur.status === "resolved"} onClick={() => void setComplaint(cur.id, { status: "resolved" }, "Marked resolved.").then((ok) => ok && toast(`${cref(cur)} resolved. The customer was notified.`))}>
                <Ic n="check" s={18} c="#FFFFFF" />
                Resolve
              </button>
            </div>}
            <div className="small" style={{ textAlign: "center" }}>{disputed ? "The decision moves the held money." : paidAmount ? `Refunds are processed in the ${PAY_NAME} dashboard, then recorded here.` : curPay?.status === "held" ? "This payment is still held. Cancel the booking to refund it." : "There is no released payment to refund."}</div>
          </aside>
        ) : null}
      </div>
    </>
  );
}

/** Where a dispute stands at a glance: waiting on the provider, provider late, or ready to decide. */
function DisputeBadge({ c }: { c: Complaint }) {
  if (c.dispute?.decision) return <span className="badge b-gray">Dispute decided</span>;
  const due = respondState(c);
  if (due && !due.late) return <span className="badge b-amber" title="The provider still has time to give their side">Dispute · provider has {due.hours}h</span>;
  if (due?.late) return <span className="badge b-red">Dispute · provider late</span>;
  return <span className="badge b-blue">Dispute · ready to decide</span>;
}
