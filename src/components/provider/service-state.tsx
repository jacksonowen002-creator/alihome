"use client";

import { useState } from "react";
import { Ic } from "@/components/design/ic";
import type { ProviderService } from "@/lib/data/types";
import { useActions } from "@/lib/store";

export const SERVICE_STATE: Record<ProviderService["status"], { label: string; cls: string }> = {
  live: { label: "Live", cls: "b-teal" },
  paused: { label: "Paused", cls: "b-gray" },
  review: { label: "In review", cls: "b-amber" },
  rejected: { label: "Needs changes", cls: "b-red" },
  draft: { label: "Draft", cls: "b-gray" },
};

const SAYS: Record<ProviderService["status"], string> = {
  live: "Customers can see this service and request quotes.",
  paused: "Hidden from customers. Jobs you already have continue.",
  review: "Our team checks new services before customers see them.",
  rejected: "Fix this, then send it for review again",
  draft: "Only you can see this. Send it for review when it's ready.",
};

/** Where a service stands, with pause, resume and remove. */
export function ServiceControls({ s, onDeleted }: { s: ProviderService; onDeleted: () => void }) {
  const { setServiceStatus, toast } = useActions();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async (status: "live" | "paused" | "deleted", said: string) => {
    setBusy(true);
    const ok = await setServiceStatus(s.id, status);
    setBusy(false);
    if (!ok) return;
    toast(said);
    if (status === "deleted") onDeleted();
  };
  return (
    <div className={`note ${s.status === "live" ? "t" : ""}`} style={{ flexWrap: "wrap", alignItems: "center" }}>
      <Ic n="info" s={18} c={s.status === "live" ? "#00A896" : "#C98A00"} />
      <span style={{ flex: 1, minWidth: 180 }}><b>{SERVICE_STATE[s.status].label}.</b> {SAYS[s.status]}{s.status === "rejected" ? (s.reviewNote ? `: ${s.reviewNote}` : ".") : ""}</span>
      <span style={{ display: "flex", gap: 8 }}>
        {s.status === "live" ? <button type="button" className="btn o" style={{ height: 36 }} disabled={busy} onClick={() => void go("paused", "Service paused")}>Pause</button> : null}
        {s.status === "paused" ? <button type="button" className="btn p" style={{ height: 36 }} disabled={busy} onClick={() => void go("live", "Service is live again")}>Resume</button> : null}
        {sure ? (
          <>
            <button type="button" className="btn o" style={{ height: 36 }} onClick={() => setSure(false)}>Keep</button>
            <button type="button" className="btn d" style={{ height: 36 }} disabled={busy} onClick={() => void go("deleted", "Service removed")}>Yes, remove</button>
          </>
        ) : (
          <button type="button" className="btn g" style={{ height: 36, color: "#D13438" }} onClick={() => setSure(true)}>Remove</button>
        )}
      </span>
    </div>
  );
}
