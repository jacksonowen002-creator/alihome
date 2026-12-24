"use client";

import { useState } from "react";
import { AdminHead, Who, matches, useAdminSearch } from "@/components/admin/admin-shell";
import { EvidencePhotos } from "@/components/design/dispute-card";
import { SERVICE_STATE } from "@/components/provider/service-state";
import { useDeskServices } from "@/lib/admin-desk";
import { fmtAgo } from "@/lib/data/view";
import { useStore } from "@/lib/store";

type Tab = "review" | "edited" | "all";

/** Services providers want to offer: checked before customers see them. Edits to approved ones are marked. */
export function AdminServices() {
  const q = useAdminSearch();
  const { services, decide } = useDeskServices();
  const { toast } = useStore();
  const [tab, setTab] = useState<Tab>("review");
  const [sel, setSel] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const all = services ?? [];
  const lists: Record<Tab, typeof all> = { review: all.filter((s) => s.status === "review"), edited: all.filter((s) => s.edited), all };
  const rows = lists[tab].filter((s) => matches(q, s.title, s.provider.name, s.category, s.areas.join(" ")));
  const cur = rows.find((s) => s.id === sel) ?? rows[0];

  const go = async (approve: boolean) => {
    if (!cur) return;
    if (!approve && note.trim().length < 5) return toast("Tell the provider what to fix");
    setBusy(true);
    const ok = await decide(cur.id, approve, approve ? undefined : note.trim());
    setBusy(false);
    if (!ok) return;
    setNote("");
    toast(approve ? `${cur.title} is live` : `Sent back to ${cur.provider.name}`);
  };

  return (
    <>
      <AdminHead title="Services" sub="New services wait here until you approve them. Changes to approved services go live at once and are marked for a check.">
        <div className="seg" style={{ padding: 3 }} role="tablist" aria-label="Services">
          {([["review", "To review"], ["edited", "Edited"], ["all", "All"]] as const).map(([k, l]) => (
            <div key={k} role="tab" tabIndex={0} aria-selected={tab === k} className={tab === k ? "a" : ""} style={{ height: 34, padding: "0 14px" }} onClick={() => { setTab(k); setSel(null); setNote(""); }} onKeyDown={(e) => e.key === "Enter" && setTab(k)}>{l} ({lists[k].length})</div>
          ))}
        </div>
      </AdminHead>
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <section className="panel shadow" style={{ flex: 1, minWidth: 0 }} aria-label="Service list">
          <table>
            <thead><tr><th>Service</th><th>Provider</th><th>Areas</th><th>Status</th><th>Updated</th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} onClick={() => { setSel(s.id); setNote(""); }} style={{ cursor: "pointer", background: s.id === cur?.id ? "#F3FBFA" : undefined }}>
                  <td><button type="button" style={{ textAlign: "left" }}><b>{s.title}</b><div className="small">{s.category}</div></button></td>
                  <td><div className="who"><Who name={s.provider.name} src={s.provider.avatarUrl ?? undefined} /><b>{s.provider.name}</b></div></td>
                  <td className="small" style={{ whiteSpace: "normal" }}>{s.areas.join(", ")}</td>
                  <td><span className={`badge ${SERVICE_STATE[s.status].cls}`}><i />{SERVICE_STATE[s.status].label}</span>{s.edited ? <div className="small">Edited since approval</div> : null}</td>
                  <td className="small">{fmtAgo(s.updatedAt)}</td>
                </tr>
              ))}
              {!rows.length ? <tr><td colSpan={5} className="p">{services ? (tab === "review" ? "Nothing to review." : "No services here.") : "Loading…"}</td></tr> : null}
            </tbody>
          </table>
        </section>
        {cur ? (
          <aside className="panel shadow" style={{ width: 380, flex: "none", display: "flex", flexDirection: "column", gap: 12 }} aria-label={cur.title}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><h3>{cur.title}</h3><span className={`badge ${SERVICE_STATE[cur.status].cls}`}>{SERVICE_STATE[cur.status].label}</span></div>
            <div className="small">{cur.provider.name} · {cur.category} · {cur.areas.join(", ")}</div>
            <p className="p" style={{ fontSize: 14, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{cur.about || "No description."}</p>
            {cur.includes.length ? <ul className="small" style={{ fontSize: 13, paddingLeft: 18 }}>{cur.includes.map((x) => <li key={x}>{x}</li>)}</ul> : null}
            {cur.photos.length ? <EvidencePhotos list={cur.photos} size={84} /> : <p className="small">No photos.</p>}
            {cur.work?.length ? (
              <div>
                <div className="lbl" style={{ margin: "0 0 6px" }}>Before and after ({cur.work.length})</div>
                {cur.work.map((w, i) => (
                  <div key={i} style={{ marginBottom: 10 }}>
                    <EvidencePhotos list={[w.before, w.after]} size={84} />
                    {w.caption ? <div className="small" style={{ marginTop: 4, overflowWrap: "anywhere" }}>{w.caption}</div> : null}
                  </div>
                ))}
              </div>
            ) : null}
            {cur.reviewNote ? <div className="note"><span>Sent back: {cur.reviewNote}</span></div> : null}
            <label className="lbl" style={{ margin: 0 }} htmlFor="sv-note">What to fix (the provider sees this)</label>
            <textarea id="sv-note" className="ta" style={{ height: 72, fontSize: 13, width: "100%", resize: "none", outline: "none" }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Remove the phone number from the description." maxLength={300} />
            <div style={{ display: "flex", gap: 10 }}>
              <button type="button" className="sbtn o" style={{ flex: 1, height: 40 }} disabled={busy || cur.status === "rejected"} onClick={() => void go(false)}>{cur.status === "review" ? "Send back" : "Take off the site"}</button>
              {cur.status !== "live" || cur.edited ? <button type="button" className="sbtn p" style={{ flex: 1, height: 40 }} disabled={busy} onClick={() => void go(true)}>{cur.status === "live" ? "Changes are fine" : "Approve"}</button> : null}
            </div>
          </aside>
        ) : null}
      </div>
    </>
  );
}
