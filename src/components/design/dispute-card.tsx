"use client";

import { useEffect, useRef, useState } from "react";
import { Ic } from "@/components/design/ic";
import type { Booking, Complaint, DisputeDecision, DisputeMessage, DisputeWant } from "@/lib/data/types";
import { fmtAgo, fmtDayTime, naira } from "@/lib/data/view";
import { EVIDENCE_MAX, EVIDENCE_PX, readImages } from "@/lib/files";
import { getProvider } from "@/lib/catalog";
import { useActions, useStore } from "@/lib/store";

export const WANTS: Record<DisputeWant, string> = { fix: "Come back and fix the work", partial: "Partial refund", full: "Full refund" };
export const DECISIONS: Record<DisputeDecision, string> = { release: "Payment released to the provider", fix: "Provider returns to fix the work", partial: "Partial refund", full: "Full refund" };

const WHO: Record<DisputeMessage["from"], { bg: string; label: string }> = {
  customer: { bg: "#F7F9FB", label: "Customer" },
  provider: { bg: "#EEF6FF", label: "Provider" },
  admin: { bg: "#E6F6F4", label: "Alihome" },
};

/** Evidence thumbnails; a tap opens the photo full size. */
export function EvidencePhotos({ list, size = 56 }: { list: string[]; size?: number }) {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  if (!list.length) return null;
  return (
    <>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {list.map((src, i) => (
          <button key={i} type="button" className="thumb" aria-label={`Open photo ${i + 1}`} onClick={() => setOpen(src)} style={{ width: size, height: size, borderRadius: 12, backgroundImage: `url(${src})`, cursor: "zoom-in" }} />
        ))}
      </div>
      {open ? (
        <div role="dialog" aria-modal="true" aria-label="Photo" onClick={() => setOpen(null)} style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(11,31,58,.86)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, cursor: "zoom-out" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={open} alt="Evidence" style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 12, boxShadow: "0 20px 60px rgba(0,0,0,.4)" }} />
          <button type="button" aria-label="Close photo" onClick={() => setOpen(null)} style={{ position: "absolute", top: 16, right: 16, width: 40, height: 40, borderRadius: "50%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Ic n="close" s={18} c="#0B1F3A" />
          </button>
        </div>
      ) : null}
    </>
  );
}

/** The dispute's conversation, oldest first. `me` marks the viewer's own messages. */
export function DisputeThread({ c, me }: { c: Complaint; me: DisputeMessage["from"] }) {
  const d = c.dispute;
  if (!d) return null;
  const thread = d.thread ?? [];
  // A side given through the one-off response form (not in the conversation) is shown first.
  const legacy = d.response && !thread.some((m) => m.from === "provider" && m.at === d.response!.at) ? d.response : null;
  if (!thread.length && !legacy) return null;
  const line = { font: "400 13px/19px Plus Jakarta Sans", color: "#3B4A60", whiteSpace: "pre-wrap" as const, overflowWrap: "anywhere" as const };
  const bubble = (key: string, from: DisputeMessage["from"], name: string, at: string, text: string, photos: string[]) => (
    <li key={key} style={{ background: WHO[from].bg, borderRadius: 12, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 6, marginLeft: from === me ? 24 : 0, marginRight: from === me ? 0 : 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <b style={{ font: "600 12px/16px Plus Jakarta Sans", color: "#0B1F3A" }}>{from === me ? "You" : name}{from !== me ? <span className="small"> · {WHO[from].label}</span> : null}</b>
        <span className="small" style={{ fontSize: 11 }}>{fmtAgo(at)}</span>
      </div>
      <div style={line}>{text}</div>
      <EvidencePhotos list={photos} />
    </li>
  );
  return (
    <ol aria-label="Dispute conversation" style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8, margin: 0, padding: 0 }}>
      {legacy ? bubble("response", "provider", "Provider's side", legacy.at, legacy.text, legacy.photos) : null}
      {thread.map((m) => bubble(m.id, m.from, m.name, m.at, m.text, m.photos))}
    </ol>
  );
}

/** Message box with photos, for an open dispute. Resolves the send's result so the box clears only when saved. */
export function DisputeComposer({ label, placeholder, min = 2, photosAllowed = true, onSend }: { label: string; placeholder: string; min?: number; photosAllowed?: boolean; onSend: (text: string, photos: string[]) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const id = useRef(`dc-${Math.random().toString(36).slice(2, 8)}`).current;
  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 8 }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (text.trim().length < min) return setErr(min > 2 ? "Explain your side in a sentence or two." : "Write a message.");
        setBusy(true);
        const ok = await onSend(text.trim(), photos);
        setBusy(false);
        if (ok) {
          setText("");
          setPhotos([]);
        }
      }}
    >
      <label className="lbl" htmlFor={id} style={{ margin: 0 }}>{label}</label>
      <textarea id={id} className="ta" style={{ width: "100%", height: 76, resize: "none", outline: "none", display: "block" }} value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} placeholder={placeholder} maxLength={1000} />
      {err ? <p className="err-text">{err}</p> : null}
      {photos.length ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {photos.map((src, i) => (
            <div key={i} className="thumb" style={{ width: 56, height: 56, borderRadius: 12, backgroundImage: `url(${src})` }}>
              <button type="button" className="x2" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))}><Ic n="close" s={12} c="#FFFFFF" /></button>
            </div>
          ))}
        </div>
      ) : null}
      {photosAllowed ? (
        <input
          ref={file}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="sr-only"
          aria-label="Add photos"
          onChange={(e) => {
            void readImages(e.target.files, EVIDENCE_MAX - photos.length, EVIDENCE_PX).then((u) => setPhotos((x) => [...x, ...u].slice(0, EVIDENCE_MAX)));
            e.target.value = "";
          }}
        />
      ) : null}
      <div style={{ display: "flex", gap: 10 }}>
        {photosAllowed ? (
          <button type="button" className="btn o" style={{ flex: 1, height: 42 }} disabled={photos.length >= EVIDENCE_MAX} onClick={() => file.current?.click()}>
            <Ic n="camera" s={16} c="#0B1F3A" />Photos{photos.length ? ` (${photos.length}/${EVIDENCE_MAX})` : ""}
          </button>
        ) : null}
        <button type="submit" className="btn p" style={{ flex: 1.4, height: 42 }} disabled={busy} aria-busy={busy}>{busy ? "Sending…" : "Send"}</button>
      </div>
    </form>
  );
}

/** Where the provider's answer stands: time left, or that the time is up. */
export function respondState(c: Complaint, now = Date.now()) {
  const by = c.dispute?.respondBy;
  if (!c.dispute || c.dispute.decision || c.dispute.response || !by) return null;
  const left = new Date(by).getTime() - now;
  return { by, late: left <= 0, hours: Math.max(0, Math.ceil(left / 3_600_000)) };
}

/** The latest dispute on a booking, for the customer or the provider, with its conversation. */
export function DisputeCard({ b, role }: { b: Booking; role: "customer" | "provider" }) {
  const db = useStore().state.db;
  const { disputeMessage, toast } = useActions();
  const c = db.complaints.find((x) => x.bookingId === b.id && x.dispute);
  if (!c?.dispute) return null;
  const { want, response, decision } = c.dispute;
  const due = respondState(c);
  const line = { font: "400 13px/19px Plus Jakarta Sans", color: "#3B4A60", overflowWrap: "anywhere" as const };
  const provider = getProvider(b.providerId).name.split(" ")[0];

  return (
    <section className="m-card" style={{ background: "#fff", border: "1px solid #F3C9C9", borderRadius: 18, padding: 16, display: "flex", flexDirection: "column", gap: 10 }} aria-label={`Dispute ${c.ref ?? c.id}`}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>Dispute {c.ref ?? c.id}</b>
        <span className={`badge ${decision ? "b-gray" : "b-red"}`}><i />{decision ? "Decided" : "Under review"}</span>
      </div>
      <div style={line}><b>{c.reason}</b><br />“{c.details}”</div>
      <EvidencePhotos list={c.photos} />
      <div className="kv" style={{ fontSize: 13 }}><span>{role === "customer" ? "You asked for" : "Customer asked for"}</span><b>{WANTS[want]}</b></div>

      {due ? (
        <div className={`note${role === "provider" && !due.late ? "" : " t"}`} role="status">
          <Ic n="clock" s={18} c={role === "provider" ? "#C98A00" : "#00A896"} />
          <span>
            {role === "provider"
              ? due.late
                ? "Your time to respond has passed. Alihome will decide from the customer's side and the chat. Send your side now if you still can."
                : `Give your side by ${fmtDayTime(due.by)} (${due.hours}h left). After that Alihome decides without it.`
              : due.late
                ? `${provider} didn't respond in time. Alihome will decide from your side and the chat.`
                : `${provider} has until ${fmtDayTime(due.by)} to give their side. Add anything that helps below.`}
          </span>
        </div>
      ) : null}

      <DisputeThread c={c} me={role} />

      {decision ? (
        <div className="note t"><Ic n="shield" s={18} c="#00A896" /><span><b>{DECISIONS[decision.type]}{decision.type === "partial" ? ` · ${naira(decision.refund)}` : ""}</b><br />{decision.note}</span></div>
      ) : (
        <>
          <div className="note"><Ic n="lock" s={18} c="#C98A00" /><span>{naira(b.payment?.amount ?? 0)} stays with Alihome until our team decides. We look at both sides, the photos and the chat.</span></div>
          <DisputeComposer
            label={role === "provider" ? (response ? "Add to the conversation" : "Your side") : "Add details or photos"}
            placeholder={role === "provider" ? (response ? "Reply to the customer or the Alihome team." : "Explain what was done and add photos of the finished work.") : "What's still wrong? Photos help the team decide."}
            min={role === "provider" && !response ? 10 : 2}
            onSend={async (text, photos) => {
              const ok = await disputeMessage(c.id, role, text, photos);
              if (ok) toast(role === "provider" && !response ? "Your side was sent to the Alihome team" : "Message sent");
              return ok;
            }}
          />
        </>
      )}
    </section>
  );
}
