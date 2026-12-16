"use client";

import { useEffect, useState } from "react";
import { Ic } from "@/components/design/ic";
import type { Role } from "@/lib/api/client";
import { usePush, type PushState } from "@/lib/push";
import { chime, setSound, soundOn } from "@/lib/sound";
import { useStore } from "@/lib/store";

const WHY: Partial<Record<PushState, string>> = {
  install: "On iPhone: tap Share, then Add to Home Screen. Open Alihome from there to switch this on.",
  unsupported: "This browser can't show push notifications.",
  unavailable: "Not available yet.",
  blocked: "Blocked in this browser. Allow notifications for Alihome in its site settings.",
};

function Line({ label, hint, on, disabled, onChange }: { label: string; hint?: string; on: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", cursor: disabled ? "default" : "pointer" }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", font: "600 14px/20px Plus Jakarta Sans", color: "#0B1F3A" }}>{label}</span>
        {hint ? <span className="small" style={{ display: "block" }}>{hint}</span> : null}
      </span>
      <input type="checkbox" role="switch" className="sr-only" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className={`sw-t ${on ? "" : "off"}`} style={{ opacity: disabled ? 0.5 : 1 }} aria-hidden="true" />
    </label>
  );
}

/** Push and sound switches for this device. */
export function DeviceNotifySettings({ role }: { role: Role }) {
  const { state, toast } = useStore();
  const signedIn = role === "customer" ? state.signedIn : role === "provider" ? state.providerSignedIn : state.adminSignedIn;
  const push = usePush(role, signedIn);
  const [sound, setOn] = useState(true);
  useEffect(() => setOn(soundOn()), []);
  return (
    <>
      <Line
        label="Push notifications on this device"
        hint={WHY[push.state] ?? "Get told about messages, jobs and payments even when Alihome is closed."}
        on={push.state === "on"}
        disabled={push.busy || (push.state !== "on" && push.state !== "off")}
        onChange={async (v) => {
          const problem = await push.turn(v);
          toast(problem ?? (v ? "Push notifications are on" : "Push notifications are off"));
        }}
      />
      <Line label="Notification sound" hint="A short chime while Alihome is open." on={sound} onChange={(v) => { setSound(v); setOn(v); if (v) chime("test", true); }} />
    </>
  );
}

const LATER = "alihome:push-later";

/** One quiet offer to switch push on, above the notification list. It goes away for 30 days when dismissed. */
export function PushOffer({ role }: { role: Role }) {
  const { state, toast } = useStore();
  const push = usePush(role, role === "customer" ? state.signedIn : role === "provider" ? state.providerSignedIn : state.adminSignedIn);
  const [later, setLater] = useState(true);
  useEffect(() => setLater(Date.now() - Number(localStorage.getItem(LATER) ?? 0) < 30 * 86_400_000), []);
  if (later || push.state !== "off") return null;
  return (
    <section className="push-offer" aria-label="Push notifications">
      <span className="ibox" style={{ width: 40, height: 40, borderRadius: 12 }}><Ic n="bell" s={18} c="#00A896" /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <b>Don&apos;t miss a message or a job</b>
        <span className="small" style={{ display: "block" }}>Get notifications when Alihome is closed.</span>
      </span>
      <button type="button" className="sbtn p" disabled={push.busy} onClick={async () => { const problem = await push.turn(true); toast(problem ?? "Push notifications are on"); }}>Turn on</button>
      <button type="button" className="x" aria-label="Not now" onClick={() => { localStorage.setItem(LATER, String(Date.now())); setLater(true); }}><Ic n="close" s={16} c="#6B7A90" /></button>
    </section>
  );
}
