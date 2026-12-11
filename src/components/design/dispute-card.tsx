"use client";

import { useRef, useState } from "react";
import { Ic } from "@/components/design/ic";
import type { Booking, DisputeDecision, DisputeWant } from "@/lib/data/types";
import { fmtAgo, naira } from "@/lib/data/view";
import { readFiles } from "@/lib/files";
import { useActions, useStore } from "@/lib/store";

export const WANTS: Record<DisputeWant, string> = { fix: "Come back and fix the work", partial: "Partial refund", full: "Full refund" };
export const DECISIONS: Record<DisputeDecision, string> = { release: "Payment released to the provider", fix: "Provider returns to fix the work", partial: "Partial refund", full: "Full refund" };

/** The latest dispute on a booking, for the customer or the provider. The provider can respond once. */
export function DisputeCard({ b, role }: { b: Booking; role: "customer" | "provider" }) {
  const db = useStore().state.db;
  const { respondDispute, toast } = useActions();
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const c = db.complaints.find((x) => x.bookingId === b.id && x.dispute);
  if (!c?.dispute) return null;
  const { want, response, decision } = c.dispute;
  const line = { font: "400 13px/19px Plus Jakarta Sans", color: "#3B4A60" } as const;
  const pics = (list: string[]) => (list.length ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{list.map((src, i) => <div key={i} className="thumb" role="img" aria-label={`Evidence ${i + 1}`} style={{ width: 56, height: 56, borderRadius: 12, backgroundImage: `url(${src})` }} />)}</div> : null);

  return (
    <section className="m-card" style={{ background: "#fff", border: "1px solid #F3C9C9", borderRadius: 18, padding: 16, display: "flex", flexDirection: "column", gap: 10 }} aria-label={`Dispute ${c.ref ?? c.id}`}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>Dispute {c.ref ?? c.id}</b>
        <span className={`badge ${decision ? "b-gray" : "b-red"}`}><i />{decision ? "Decided" : "Under review"}</span>
      </div>
      <div style={line}><b>{c.reason}</b><br />“{c.details}”</div>
      {pics(c.photos)}
      <div className="kv" style={{ fontSize: 13 }}><span>{role === "customer" ? "You asked for" : "Customer asked for"}</span><b>{WANTS[want]}</b></div>
      {response ? (
        <>
          <div style={{ ...line, background: "#F7F9FB", borderRadius: 12, padding: "10px 12px" }}><b>{role === "provider" ? "Your response" : "Provider's response"}</b> <span className="small">{fmtAgo(response.at)}</span><br />{response.text}</div>
          {pics(response.photos)}
        </>
      ) : null}
      {decision ? (
        <div className="note t"><Ic n="shield" s={18} c="#00A896" /><span><b>{DECISIONS[decision.type]}{decision.type === "partial" ? ` · ${naira(decision.refund)}` : ""}</b><br />{decision.note}</span></div>
      ) : (
        <div className="note"><Ic n="lock" s={18} c="#C98A00" /><span>{naira(b.payment?.amount ?? 0)} stays with Alihome until our team decides. We look at both sides, the photos and the chat.</span></div>
      )}
      {role === "provider" && !response && !decision ? (
        <form
          style={{ display: "flex", flexDirection: "column", gap: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim().length < 10) return setErr("Explain your side in a sentence or two.");
            respondDispute(c.id, text.trim(), photos);
            toast("Response sent to the Alihome team");
          }}
        >
          <label className="lbl" htmlFor="dr-text" style={{ margin: 0 }}>Your side</label>
          <textarea id="dr-text" className="ta" style={{ width: "100%", height: 84, resize: "none", outline: "none", display: "block" }} value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} placeholder="Explain what was done and add photos of the finished work." maxLength={800} />
          {err ? <p className="err-text">{err}</p> : null}
          {pics(photos)}
          <input ref={file} type="file" accept="image/*" multiple className="sr-only" aria-label="Add photos of the work" onChange={(e) => { readFiles(e.target.files, 4 - photos.length, (u) => setPhotos((x) => [...x, ...u])); e.target.value = ""; }} />
          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" className="btn o" style={{ flex: 1, height: 42 }} disabled={photos.length >= 4} onClick={() => file.current?.click()}><Ic n="camera" s={16} c="#0B1F3A" />Photos</button>
            <button type="submit" className="btn p" style={{ flex: 1.4, height: 42 }}>Send response</button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
