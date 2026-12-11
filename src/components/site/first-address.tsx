"use client";

import { useState } from "react";
import { Ic } from "@/components/design/ic";
import { useAreas } from "@/lib/live";
import { uid, useActions } from "@/lib/store";

/** Shown on the quote form when the account has no saved address yet (a new account). */
export function FirstAddress({ mobile = false }: { mobile?: boolean }) {
  const { saveAddress } = useActions();
  const areas = useAreas();
  const [label, setLabel] = useState("Home");
  const [line, setLine] = useState("");
  const [area, setArea] = useState(areas[0] ?? "Lekki");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className={mobile ? "m-card" : "wcard shadow"}
      style={{ padding: mobile ? 16 : 28, display: "flex", flexDirection: "column", gap: 12, ...(mobile ? {} : { maxWidth: 560 }) }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!label.trim() || line.trim().length < 6) return setErr("Add a name and the full street address.");
        setBusy(true);
        const short = line.split(",").map((x) => x.trim()).filter(Boolean).slice(-1)[0] ?? line;
        saveAddress({ id: uid(), label: label.trim(), line: line.trim(), short, area, icon: /office|work/i.test(label) ? "building" : "home", primary: true });
        // The form disappears once the saved address arrives; allow a retry if it didn't.
        setTimeout(() => setBusy(false), 4000);
      }}
    >
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <Ic n="pin" s={20} c="#00A896" />
        <b style={{ font: "700 16px/22px Plus Jakarta Sans" }}>Where is the job?</b>
      </div>
      <p className="small" style={{ margin: 0 }}>Add your address once. Providers see it with your request.</p>
      <label className="lbl" htmlFor="fa-label" style={{ marginBottom: -6 }}>Name</label>
      <div className="inp"><input id="fa-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Home" maxLength={40} /></div>
      <label className="lbl" htmlFor="fa-line" style={{ marginBottom: -6 }}>Street address</label>
      <div className="inp"><input id="fa-line" autoFocus value={line} onChange={(e) => setLine(e.target.value)} placeholder="12 Admiralty Way, Lekki Phase 1" maxLength={120} autoComplete="street-address" /></div>
      <label className="lbl" htmlFor="fa-area" style={{ marginBottom: -6 }}>Area</label>
      <div className="inp">
        <select id="fa-area" value={area} onChange={(e) => setArea(e.target.value)} style={{ width: "100%", border: 0, background: "transparent", font: "inherit" }}>
          {areas.map((a) => <option key={a}>{a}</option>)}
        </select>
      </div>
      {err ? <p className="err-text" style={{ margin: 0 }}>{err}</p> : null}
      <button type="submit" className="btn p l pbtn" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Save address"}</button>
    </form>
  );
}
