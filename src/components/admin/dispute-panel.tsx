"use client";

import { PAY_NAME } from "@/lib/pay-provider";
import { useState } from "react";
import { DECISIONS, DisputeComposer, DisputeThread, WANTS, respondState } from "@/components/design/dispute-card";
import { Ic } from "@/components/design/ic";
import type { Booking, Complaint, DisputeDecision } from "@/lib/data/types";
import { COMMISSION, fmtDayTime, naira } from "@/lib/data/view";
import { useAdminActions } from "@/lib/admin-store";

/** Admin: both sides of a dispute and the decision form. Mount with key={complaint.id}. */
export function DisputePanel({ c, b }: { c: Complaint; b: Booking }) {
  const { resolveDispute, disputeMessage, toast } = useAdminActions();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [type, setType] = useState<DisputeDecision>(c.dispute?.want ?? "fix");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const d = c.dispute;
  if (!d || !b.payment) return null;
  const total = b.payment.amount;
  const refund = type === "full" ? total : type === "partial" ? Number(amount.replace(/\D/g, "")) || 0 : 0;
  const fee = Math.round(Math.max(0, total - refund) * COMMISSION);
  const due = respondState(c);
  const waiting = !!due && !due.late;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="kv" style={{ fontSize: 13 }}><span>Customer wants</span><b>{WANTS[d.want]}</b></div>
      {d.decision ? null : due ? (
        <div className={`note${due.late ? "" : " t"}`} role="status">
          <Ic n="clock" s={18} c={due.late ? "#C98A00" : "#00A896"} />
          <span>{due.late ? <><b>The provider didn&apos;t respond in time.</b> You can decide from the customer&apos;s side and the chat.</> : <><b>Waiting for the provider&apos;s side</b> until {fmtDayTime(due.by)} ({due.hours}h left). They get a reminder when 24 hours are left.</>}</span>
        </div>
      ) : (
        <div className="note t" role="status"><Ic n="check" s={18} c="#00A896" /><span><b>Both sides are in.</b> Ready to decide.</span></div>
      )}
      <DisputeThread c={c} me="admin" />
      {!d.response && !(d.thread ?? []).length ? <p className="small">No messages yet.</p> : null}
      {d.decision ? null : (
        <DisputeComposer
          label="Message both parties"
          placeholder="Ask for photos, propose a fix date, or explain what happens next. Customer and provider both see it."
          photosAllowed={false}
          onSend={async (text) => {
            const ok = await disputeMessage(c.id, text);
            if (ok) toast("Sent to the customer and the provider");
            return ok;
          }}
        />
      )}
      {d.decision ? (
        <div className="note t"><span><b>{DECISIONS[d.decision.type]}{d.decision.refund ? ` · ${naira(d.decision.refund)}` : ""}</b><br />{d.decision.note}</span></div>
      ) : (
        <form
          style={{ display: "flex", flexDirection: "column", gap: 10 }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (type === "partial" && !(refund > 0 && refund < total)) return setErr(`Enter a refund between ₦1 and ${naira(total - 1)}.`);
            if (note.trim().length < 5) return setErr("Add a short reason. Both parties see it.");
            if (waiting && !agreed) return setErr("The provider still has time to respond. Wait, or confirm both parties agree to decide now.");
            setBusy(true);
            const ok = await resolveDispute(c.id, type, refund, note.trim(), waiting && agreed);
            setBusy(false);
            if (ok) toast(`${c.ref ?? c.id} decided. Both parties were notified.`);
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
              {refund ? <div className="small">Alihome covers the {PAY_NAME} refund fee.</div> : null}
            </div>
          )}
          <textarea className="ta" aria-label="Reason for the decision" style={{ height: 64, width: "100%", resize: "none", outline: "none" }} value={note} onChange={(e) => { setNote(e.target.value); setErr(""); }} placeholder="Reason, shown to both parties" maxLength={300} />
          {waiting ? (
            <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer", font: "400 13px/19px Plus Jakarta Sans", color: "#3B4A60" }}>
              <input type="checkbox" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); setErr(""); }} style={{ marginTop: 3 }} />
              <span>Decide now: both the customer and the provider agreed to this (on a call or in the conversation). Recorded in the activity log.</span>
            </label>
          ) : null}
          {err ? <p className="err-text" role="alert">{err}</p> : null}
          <button type="submit" className="btn p" style={{ height: 44 }} disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Save decision"}</button>
        </form>
      )}
    </div>
  );
}
