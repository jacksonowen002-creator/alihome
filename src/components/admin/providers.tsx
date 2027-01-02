"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Star } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import { AdminHead, Who, downloadCsv, matches, useAdminSearch } from "@/components/admin/admin-shell";
import type { AdminProvider, ProviderStatus } from "@/lib/data/types";
import { fmtShort } from "@/lib/data/view";
import { useAdminActions, useAdminDb, useAdminReady } from "@/lib/admin-store";
import { APP_PREFIX, loadApplicationDocument } from "@/lib/api/admin";
import { ApiError } from "@/lib/api/client";
import { LIVE } from "@/lib/mode";

const BADGE: Record<ProviderStatus, [string, string]> = {
  pending: ["Pending", "b-amber"],
  verified: ["Verified", "b-teal"],
  suspended: ["Suspended", "b-red"],
  rejected: ["Rejected", "b-gray"],
};
type Tab = "all" | ProviderStatus;

type OpenDoc = { name: string; application: string; kind: "nin" | "address" };

/** One ID document. Opens at once and shows that it is loading, so nobody has to click again on a slow connection. */
function DocumentViewer({ doc, onClose }: { doc: OpenDoc; onClose: () => void }) {
  const [file, setFile] = useState<{ src: string; pdf: boolean } | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { application, kind } = doc;

  useEffect(() => {
    let alive = true;
    let src = "";
    loadApplicationDocument(application, kind).then(
      (blob) => {
        if (!alive) return;
        src = URL.createObjectURL(blob);
        setFile({ src, pdf: blob.type.startsWith("application/pdf") });
      },
      (e) => alive && setError(e instanceof ApiError ? e.message : "Couldn't open the document. Try again."),
    );
    return () => {
      alive = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [application, kind, attempt]);

  return (
    <>
      <div className="m-scrim" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label={doc.name} className="wcard fade-in" style={{ position: "fixed", left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: "min(860px, 92vw)", height: "min(640px, 86vh)", padding: 16, zIndex: 41, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>{doc.name}</b>
          <button type="button" className="cbtn" autoFocus style={{ width: 32, height: 32 }} aria-label="Close" onClick={onClose}><Ic n="close" s={16} c="#0B1F3A" /></button>
        </div>
        {file?.pdf ? (
          <iframe title={doc.name} src={file.src} style={{ flex: 1, border: "1px solid #E6EBF1", borderRadius: 12 }} />
        ) : file ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={file.src} alt={doc.name} style={{ flex: 1, minHeight: 0, objectFit: "contain", background: "#F7F9FB", borderRadius: 12 }} />
        ) : (
          <div role="status" style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, background: "#F7F9FB", borderRadius: 12 }}>
            <p className="p">{error || "Opening the document…"}</p>
            {error ? <button type="button" className="btn o" style={{ height: 44 }} onClick={() => { setError(""); setAttempt((n) => n + 1); }}>Try again</button> : null}
          </div>
        )}
      </div>
    </>
  );
}

/** Admin providers & verification (frame A02) on the shared provider directory. */
export function AdminProviders() {
  const params = useSearchParams();
  const global = useAdminSearch();
  const db = useAdminDb();
  const ready = useAdminReady();
  const { setProviderStatus, decideApplication, toast } = useAdminActions();
  const [doc, setDoc] = useState<OpenDoc | null>(null);
  const app = db.application;

  const appRow: AdminProvider | null =
    app && app.status !== "draft"
      ? {
          id: "app",
          name: app.name,
          business: app.business,
          phone: app.phone.startsWith("+") ? app.phone : `+234 ${app.phone}`,
          city: app.city,
          areas: app.areas,
          status: app.status === "submitted" ? "pending" : app.status === "approved" ? "verified" : "rejected",
          submittedAt: app.submittedAt ?? new Date().toISOString(),
          decidedAt: app.reviewedAt,
          documents: [
            { name: "Government ID", file: app.documents.nin ?? "missing", kind: "id" },
            { name: "Proof of address", file: app.documents.address ?? "missing", kind: "address" },
          ],
          note: app.note,
        }
      : null;
  const rows = [...(appRow ? [appRow] : []), ...db.admin.providers];

  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState<null | { id: string; status: ProviderStatus }>(null);

  useEffect(() => {
    if (!ready || sel) return;
    const byName = rows.find((r) => r.name === params.get("review"));
    setSel(byName?.id ?? rows.find((r) => r.status === "pending")?.id ?? rows[0]?.id ?? null);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts: Record<Tab, number> = {
    all: rows.length,
    pending: rows.filter((r) => r.status === "pending").length,
    verified: rows.filter((r) => r.status === "verified").length,
    suspended: rows.filter((r) => r.status === "suspended").length,
    rejected: rows.filter((r) => r.status === "rejected").length,
  };
  const shown = rows.filter((r) => (tab === "all" || r.status === tab) && matches(q || global, r.name, r.business, r.areas.join(" "), r.phone));
  const current = rows.find((r) => r.id === sel);

  async function decide(id: string, status: ProviderStatus, reason?: string) {
    const r = rows.find((x) => x.id === id)!;
    setConfirm(null);
    let ok = true;
    if (id === "app" || id.startsWith(APP_PREFIX)) {
      if (status === "verified" || status === "rejected") ok = await decideApplication(id.slice(APP_PREFIX.length), status === "verified", status === "rejected" ? reason || "Please re-upload a clearer ID photo and a utility bill from the last 3 months." : reason);
    } else ok = await setProviderStatus(id, status, reason);
    if (!ok) return;
    toast(
      { verified: r.status === "suspended" ? `${r.name} is reactivated` : `${r.name} is verified. They add their service next, and it comes to Services for your review.`, rejected: `${r.name}'s application was rejected`, suspended: `${r.name} is suspended and hidden from search`, pending: `${r.name} moved back to review` }[status],
    );
    setNote("");
    setConfirm(null);
  }

  const actionButtons = (r: AdminProvider, small = true) => {
    const cls = small ? "sbtn" : "btn";
    const h = small ? undefined : { flex: 1, height: 44 };
    if (r.status === "pending")
      return (
        <>
          <button type="button" className={`${cls} ${small ? "p" : "p pbtn"}`} style={h} onClick={() => void decide(r.id, "verified", note.trim() || undefined)}>{small ? "Verify" : <><Ic n="check" s={18} c="#FFFFFF" />Approve provider</>}</button>
          <button type="button" className={`${cls} o`} style={h} onClick={() => setConfirm({ id: r.id, status: "rejected" })}>Reject</button>
        </>
      );
    if (r.status === "verified") return <button type="button" className={`${cls} d`} style={h} onClick={() => setConfirm({ id: r.id, status: "suspended" })}>{small ? "Suspend" : "Suspend provider"}</button>;
    if (r.status === "suspended") return <button type="button" className={`${cls} ${small ? "s" : "p"}`} style={h} onClick={() => void decide(r.id, "verified")}>{small ? "Reactivate" : "Reactivate provider"}</button>;
    return r.id === "app" || r.id.startsWith(APP_PREFIX) ? <span className="small">Waiting for resubmission</span> : <button type="button" className={`${cls} o`} style={h} onClick={() => void decide(r.id, "pending")}>Reopen review</button>;
  };

  return (
    <>
      <AdminHead title="Providers" sub="Verify new providers, suspend or reactivate accounts. Suspended providers are hidden from customers.">
        <button type="button" className="sbtn o" style={{ height: 40, padding: "0 16px", fontSize: 13 }} onClick={() => downloadCsv("alihome-providers.csv", [["Provider", "Business", "Phone", "City", "Areas", "Rating", "Status", "Submitted"], ...rows.map((r) => [r.name, r.business, r.phone, r.city, r.areas.join(" / "), r.rating ?? "New", BADGE[r.status][0], r.submittedAt.slice(0, 10)])])}>
          <Ic n="download" s={16} c="#0B1F3A" />
          Export
        </button>
        <button type="button" className="sbtn p" style={{ height: 40, padding: "0 16px", fontSize: 13 }} onClick={async () => { await navigator.clipboard?.writeText(`${window.location.origin}/become-a-provider`).catch(() => undefined); toast("Invite link copied: /become-a-provider"); }}>
          <Ic n="plus" s={16} c="#FFFFFF" />
          Invite provider
        </button>
      </AdminHead>
      <div className="panes">
        <section className="panel shadow" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }} aria-label="Providers">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div className="utabs" style={{ border: "none" }} role="tablist">
              {(["all", "pending", "verified", "suspended", "rejected"] as const).map((t) => (
                <div key={t} role="tab" tabIndex={0} aria-selected={tab === t} className={tab === t ? "a" : ""} style={{ cursor: "pointer" }} onClick={() => setTab(t)} onKeyDown={(e) => e.key === "Enter" && setTab(t)}>
                  {t[0].toUpperCase() + t.slice(1)} ({counts[t]})
                </div>
              ))}
            </div>
            <label className="tsearch" style={{ width: 220, height: 38 }}>
              <Ic n="search" s={16} c="#98A4B5" />
              <span className="sr-only">Search providers</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search providers" style={{ color: "#0B1F3A" }} />
            </label>
          </div>
          <table>
            <thead><tr><th>Provider</th><th>Areas served</th><th>Rating</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} style={{ background: sel === r.id ? "#F2FBFA" : undefined, cursor: "pointer" }} onClick={() => setSel(r.id)}>
                  <td><div className="who"><Who name={r.name} src={r.avatar} /><div><b>{r.name}</b><div className="small">{r.business}</div></div></div></td>
                  <td>{r.areas.join(", ").replace("Victoria Island", "V.I.")}<div className="small">{r.status === "pending" ? `Applied ${fmtShort(r.submittedAt)} · ${r.documents.length} documents` : `${BADGE[r.status][0]} ${fmtShort(r.decidedAt ?? r.submittedAt)}`}</div></td>
                  <td>{r.rating ? <span className="r"><Star s={13} /><b>{r.rating} ({r.reviews})</b></span> : <span className="small">New</span>}</td>
                  <td><span className={`badge ${BADGE[r.status][1]}`}><i />{BADGE[r.status][0]}</span></td>
                  <td onClick={(e) => e.stopPropagation()}><div style={{ display: "flex", gap: 6 }}>{actionButtons(r)}</div></td>
                </tr>
              ))}
              {shown.length === 0 ? <tr><td colSpan={5} className="p">No providers in this list.</td></tr> : null}
            </tbody>
          </table>
        </section>
        {current ? (
          <aside className="panel shadow" style={{ width: 360, flex: "none", display: "flex", flexDirection: "column", gap: 14 }} aria-labelledby="ver-h">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 id="ver-h">Verification</h3>
              <button type="button" className="cbtn" style={{ width: 32, height: 32 }} aria-label="Close panel" onClick={() => setSel(null)}><Ic n="close" s={16} c="#0B1F3A" /></button>
            </div>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <Who name={current.name} src={current.avatar} size={56} />
              <div>
                <b style={{ font: "700 16px/22px Plus Jakarta Sans" }}>{current.name}</b>
                <div className="small">{current.business} · {current.phone}</div>
                <div style={{ marginTop: 6 }}><span className={`badge ${BADGE[current.status][1]}`}><i />{current.status === "pending" ? "Pending review" : BADGE[current.status][0]}</span></div>
              </div>
            </div>
            <div className="hr" />
            <div className="kv" style={{ fontSize: 13 }}><span>State / city</span><b>Lagos · {current.city}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Areas</span><b>{current.areas.join(", ").replace("Victoria Island", "V.I.")}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Category</span><b>Cleaning</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Submitted</span><b>{new Date(current.submittedAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}</b></div>
            <span className="lbl" style={{ margin: "4px 0 0" }}>Documents</span>
            {current.documents.map((d) => (
              <div key={d.name} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 12px", border: "1px solid #E6EBF1", borderRadius: 14 }}>
                <div className="ibox" style={{ width: 36, height: 36, borderRadius: 10 }}><Ic n={d.kind === "id" ? "idcard" : "home"} s={18} c="#00A896" /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ font: "600 13px/18px Plus Jakarta Sans" }}>{d.name}</b>
                  <div className="small" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.file === "missing" ? "Not uploaded" : LIVE ? "Uploaded" : d.file}</div>
                </div>
                {d.file === "missing" ? null : (
                  <button
                    type="button"
                    aria-label={`View ${d.name}`}
                    onClick={() => {
                      if (!LIVE || !current.id.startsWith(APP_PREFIX)) return toast(`Opening ${d.file.split(" · ")[0]} in the secure viewer on the live system`);
                      setDoc({ name: `${d.name} · ${current.name}`, application: current.id.slice(APP_PREFIX.length), kind: d.kind === "id" ? "nin" : "address" });
                    }}
                  >
                    <Ic n="eye" s={18} c="#6B7A90" />
                  </button>
                )}
              </div>
            ))}
            {current.note ? <div className="note"><Ic n="info" s={18} c="#C98A00" /><span>{current.note}</span></div> : null}
            <label className="lbl" style={{ margin: "4px 0 0" }} htmlFor="ver-note">Internal note</label>
            <textarea id="ver-note" className="ta" style={{ height: 72, fontSize: 13, width: "100%", resize: "none", outline: "none" }} value={note} onChange={(e) => setNote(e.target.value)} placeholder={current.status === "pending" ? "ID matches name. Address confirmed on bill." : "Reason shown to the provider"} />
            <div style={{ display: "flex", gap: 10, marginTop: "auto" }}>{actionButtons(current, false)}</div>
          </aside>
        ) : null}
      </div>

      {doc ? <DocumentViewer key={`${doc.application}-${doc.kind}`} doc={doc} onClose={() => setDoc(null)} /> : null}
      {confirm ? (
        <>
          <div className="m-scrim" onClick={() => setConfirm(null)} aria-hidden="true" />
          <div role="dialog" aria-modal="true" aria-labelledby="cf-h" className="wcard fade-in" style={{ position: "fixed", left: "50%", top: "30%", transform: "translateX(-50%)", width: 440, padding: 28, zIndex: 41, display: "flex", flexDirection: "column", gap: 14, boxShadow: "0 30px 80px rgba(11,31,58,.3)" }}>
            <h2 id="cf-h" className="h2">{confirm.status === "suspended" ? "Suspend this provider?" : "Reject this application?"}</h2>
            <p className="p" style={{ fontSize: 14 }}>
              {confirm.status === "suspended" ? "They will be hidden from search and can't receive new requests. Active jobs continue." : "The applicant will see your reason and can resubmit."}
            </p>
            <label className="lbl" htmlFor="cf-reason" style={{ margin: 0 }}>Reason</label>
            <textarea id="cf-reason" className="ta" autoFocus style={{ height: 80, width: "100%", resize: "none", outline: "none" }} value={note} onChange={(e) => setNote(e.target.value)} placeholder={confirm.status === "suspended" ? "Two no-shows reported this month." : "ID photo is blurry. Please upload a clearer copy."} />
            <div style={{ display: "flex", gap: 10 }}>
              <button type="button" className="btn o" style={{ flex: 1, height: 44 }} onClick={() => setConfirm(null)}>Cancel</button>
              <button type="button" className="btn d" style={{ flex: 1, height: 44 }} onClick={() => void decide(confirm.id, confirm.status, note.trim() || undefined)}>{confirm.status === "suspended" ? "Suspend" : "Reject"}</button>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
