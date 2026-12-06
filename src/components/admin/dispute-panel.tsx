"use client";

import { useState } from "react";
import { DECISIONS, WANTS } from "@/components/design/dispute-card";
import type { Booking, Complaint, DisputeDecision } from "@/lib/data/types";
import { COMMISSION, naira } from "@/lib/data/view";
import { useActions } from "@/lib/store";

/** Admin: both sides of a dispute and the decision form. Mount with key={complaint.id}. */
export function DisputePanel({ c, b }: { c: Complaint; b: Booking }) {
  const { resolveDispute, toast } = useActions();
  const [type, setType] = useState<DisputeDecision>(c.dispute?.want ?? "fix");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const d = c.dispute;
  if (!d || !b.payment) return null;
  const total = b.payment.amount;
  const refund = type === "full" ? total : type === "partial" ? Number(amount.replace(/\D/g, "")) || 0 : 0;
  const fee = Math.round(Math.max(0, total - refund) * COMMISSION);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="kv" style={{ fontSize: 13 }}><span>Customer wants</span><b>{WANTS[d.want]}</b></div>
      <div style={{ padding: "10px 12px", borderRadius: 12, background: "#F7F9FB", font: "400 13px/19px Plus Jakarta Sans", color: "#3B4A60" }}>
        <b>Provider&apos;s side</b><br />{d.response ? d.response.text : "No response yet."}
        {d.response?.photos.length ? <div style={{ display: "flex", gap: 8, marginTop: 8 }}>{d.response.photos.map((src, i) => <div key={i} className="thumb" role="img" aria-label="Provider photo" style={{ width: 56, height: 56, borderRadius: 12, backgroundImage: `url(${src})` }} />)}</div> : null}
      </div>
      {d.decision ? (
        <div className="note t"><span><b>{DECISIONS[d.decision.type]}{d.decision.refund ? ` · ${naira(d.decision.refund)}` : ""}</b><br />{d.decision.note}</span></div>
      ) : (
        <form
          style={{ display: "flex", flexDirection: "column", gap: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (type === "partial" && !(refund > 0 && refund < total)) return setErr(`Enter a refund between ₦1 and ${naira(total - 1)}.`);
            if (note.trim().length < 5) return setErr("Add a short reason. Both parties see it.");
            resolveDispute(c.id, type, refund, note.trim());
            toast(`${c.id} decided. Both parties were notified.`);
          }}
        >
          <span className="lbl" id="dp-l" style={{ margin: 0 }}>Decision · {naira(total)} held</span>
          <div role="radiogroup" aria-labelledby="dp-l" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {([["release", "Release payment"], ["fix", "Return to fix"], ["partial", "Partial refund"], ["full", "Full refund"]] as const).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={type === k} className={`fchip ${type === k ? "a" : ""}`} style={{ height: 38, justifyContent: "center" }} onClick={() => { setType(k); setErr(""); }}>{l}</button>
            ))}
          </div>
          {type === "partial" ? (
            <label className="inp" style={{ height: 44 }}><span style={{ color: "#6B7A90" }}>₦</span><span className="sr-only">Refund to customer</span><input inputMode="numeric" value={amount} onChange={(e) => { const n = e.target.value.replace(/\D/g, "").slice(0, 9); setAmount(n ? Number(n).toLocaleString("en-NG") : ""); setErr(""); }} placeholder="Refund to customer" /></label>
          ) : null}
          {type === "fix" ? (
            <p className="small">The full amount stays held. The job goes back to In progress.</p>
          ) : (
            <div className="card" style={{ background: "#F1F4F8", padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
              <div className="kv" style={{ fontSize: 12 }}><span>Customer refund</span><b>{naira(refund)}</b></div>
              <div className="kv" style={{ fontSize: 12 }}><span>Alihome commission</span><b>{naira(fee)}</b></div>
              <div className="kv" style={{ fontSize: 12 }}><span>Provider receives</span><b style={{ color: "#00877A" }}>{naira(Math.max(0, total - refund - fee))}</b></div>
              {refund ? <div className="small">Alihome covers the Paystack refund fee.</div> : null}
            </div>
          )}
          <textarea className="ta" aria-label="Reason for the decision" style={{ height: 64, width: "100%", resize: "none", outline: "none" }} value={note} onChange={(e) => { setNote(e.target.value); setErr(""); }} placeholder="Reason, shown to both parties" maxLength={300} />
          {err ? <p className="err-text">{err}</p> : null}
          <button type="submit" className="btn p" style={{ height: 44 }}>Save decision</button>
        </form>
      )}
    </div>
  );
}
