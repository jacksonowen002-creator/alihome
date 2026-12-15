"use client";

import { useState } from "react";
import { Ic } from "@/components/design/ic";
import { getProvider } from "@/lib/catalog";
import type { Audience, Booking } from "@/lib/data/types";
import { fmtDayTime } from "@/lib/data/view";
import { useActions } from "@/lib/store";

const BOX = { background: "#F7F9FB", display: "flex", flexDirection: "column", gap: 10 } as const;
const LINK = { font: "600 13px/18px Plus Jakarta Sans" } as const;

/**
 * Moving a booked job: one side proposes a time, the other accepts or keeps the booked one. The payment stays held
 * either way. Shown to both sides while the job is booked and not started.
 */
export function RescheduleCard({ b, role }: { b: Booking; role: Audience }) {
  const { reschedule, answerReschedule, toast } = useActions();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("09:00");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (b.status !== "scheduled") return null;
  const other = role === "provider" ? "The customer" : getProvider(b.providerId).name.split(" ")[0]!;
  const r = b.reschedule;

  const answer = async (accept: boolean, said: string) => {
    setBusy(true);
    const ok = await answerReschedule(role, b.id, accept);
    setBusy(false);
    if (ok) toast(said);
  };
  if (r) {
    const own = r.by === role;
    return (
      <div className="card" style={{ ...BOX, background: "#FFF8E6" }} role="status">
        <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{own ? "You asked to move this job" : `${other} asks to move this job`}</b>
        <div className="small" style={{ fontSize: 13 }}>Booked: {fmtDayTime(b.date)}<br /><b style={{ color: "#0B1F3A" }}>New time: {fmtDayTime(r.date)}</b></div>
        {r.note ? <p className="small" style={{ fontSize: 13, color: "#3B4A60" }}>“{r.note}”</p> : null}
        {own ? (
          <button type="button" className="btn o" disabled={busy} onClick={() => void answer(false, "Request withdrawn. The booked time stays.")}>Withdraw request</button>
        ) : (
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn o" style={{ flex: 1, minWidth: 0, padding: "0 8px" }} disabled={busy} onClick={() => void answer(false, "The booked time stays")}>Keep booked time</button>
            <button type="button" className="btn p" style={{ flex: 1, minWidth: 0, padding: "0 8px" }} disabled={busy} onClick={() => void answer(true, `Moved to ${fmtDayTime(r.date)}`)}>Accept new time</button>
          </div>
        )}
      </div>
    );
  }
  if (!open)
    return (
      <button type="button" style={{ ...LINK, color: "#00877A", alignSelf: "flex-start", display: "flex", gap: 6, alignItems: "center" }} onClick={() => { setDate(new Date(b.date).toLocaleDateString("en-CA")); setTime(new Date(b.date).toTimeString().slice(0, 5)); setOpen(true); }}>
        <Ic n="calendar" s={16} c="#00A896" />Change the date or time
      </button>
    );
  return (
    <form
      className="card"
      style={BOX}
      onSubmit={async (e) => {
        e.preventDefault();
        const to = new Date(`${date}T${time}`);
        if (!(to.getTime() > Date.now())) return toast("Pick a time in the future");
        setBusy(true);
        const ok = await reschedule(role, b.id, to.toISOString(), note.trim());
        setBusy(false);
        if (!ok) return;
        setOpen(false);
        setNote("");
        toast(`${other} will accept it or keep the booked time`);
      }}
    >
      <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>Propose a new time</b>
      <div style={{ display: "flex", gap: 8 }}>
        <label className="inp" style={{ flex: 1.3, minWidth: 0, height: 44 }}><span className="sr-only">New date</span><input type="date" required min={new Date().toLocaleDateString("en-CA")} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="inp" style={{ flex: 1, minWidth: 0, height: 44 }}><span className="sr-only">New start time</span><input type="time" required value={time} onChange={(e) => setTime(e.target.value)} /></label>
      </div>
      <label className="inp" style={{ height: 44 }}><span className="sr-only">Reason</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (optional)" maxLength={200} /></label>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="btn o" style={{ flex: 1 }} onClick={() => setOpen(false)}>Cancel</button>
        <button type="submit" className="btn p" style={{ flex: 1 }} disabled={busy}>Send request</button>
      </div>
    </form>
  );
}

/** The provider can't do a job they quoted or booked. Says what it means before it happens. */
export function CancelJob({ b, onDone }: { b: Booking; onDone?: () => void }) {
  const { cancelJob, toast } = useActions();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  if (!["quoted", "awaiting_payment", "scheduled"].includes(b.status)) return null;
  const paid = b.status === "scheduled";
  if (!open) return <button type="button" style={{ ...LINK, color: "#D13438", alignSelf: "flex-start" }} onClick={() => setOpen(true)}>{b.status === "quoted" ? "Withdraw quotation and cancel" : "I can't do this job"}</button>;
  return (
    <form
      className="card"
      style={{ ...BOX, background: "#FDF3F3" }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (reason.trim().length < 5) return toast("Tell the customer why");
        setBusy(true);
        const ok = await cancelJob(b.id, reason.trim());
        setBusy(false);
        if (!ok) return;
        toast(paid ? "Job cancelled. The customer gets a full refund." : "Job cancelled");
        onDone?.();
      }}
    >
      <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>Cancel this job?</b>
      <p className="small" style={{ fontSize: 13 }}>{paid ? "The customer is refunded in full. If only the time doesn't work, propose a new time instead." : "The customer is told, with your reason."}</p>
      <label className="inp" style={{ height: 44 }}><span className="sr-only">Reason for the customer</span><input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for the customer" maxLength={200} /></label>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="btn o" style={{ flex: 1 }} onClick={() => setOpen(false)}>Keep the job</button>
        <button type="submit" className="btn d" style={{ flex: 1 }} disabled={busy}>Cancel job</button>
      </div>
    </form>
  );
}
