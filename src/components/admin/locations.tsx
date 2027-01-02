"use client";

import { useRef, useState } from "react";
import type { Banner } from "@/lib/data/types";
import { readImages } from "@/lib/files";
import { Ic, type IconName } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { AdminHead } from "@/components/admin/admin-shell";
import { listings } from "@/lib/catalog";
import { uid } from "@/lib/store";
import { useAdminActions, useAdminDb } from "@/lib/admin-store";
import { LIVE } from "@/lib/mode";

const ROW = { display: "flex", alignItems: "center", gap: 10, padding: "12px 0", borderBottom: "1px solid #EEF2F6" } as const;

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label style={{ cursor: "pointer", display: "flex" }}>
      <input type="checkbox" role="switch" className="sr-only" checked={on} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span className={`sw-t ${on ? "" : "off"}`} aria-hidden="true" />
    </label>
  );
}

function InlineAdd({ placeholder, onAdd, onCancel }: { placeholder: string; onAdd: (v: string) => void; onCancel: () => void }) {
  const [v, setV] = useState("");
  return (
    <form
      style={{ display: "flex", gap: 8, padding: "10px 0" }}
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onAdd(v.trim());
      }}
    >
      <label className="inp" style={{ flex: 1, height: 38 }}>
        <span className="sr-only">{placeholder}</span>
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} maxLength={40} onKeyDown={(e) => e.key === "Escape" && onCancel()} />
      </label>
      <button type="submit" className="sbtn p" style={{ height: 38 }}>Add</button>
      <button type="button" className="sbtn o" style={{ height: 38 }} onClick={onCancel}>Cancel</button>
    </form>
  );
}

const BADGE = { active: "b-teal", scheduled: "b-blue", paused: "b-gray" } as const;
const CAP = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Admin locations, categories & banners (frame A05) — saved in shared settings the customer app reads. */
export function AdminLocations() {
  const db = useAdminDb();
  const a = useAdminActions();
  const { toast } = a;
  const settings = db.settings;
  const verified = db.admin.providers.filter((p) => p.status === "verified").length;
  const [adding, setAdding] = useState<"state" | "area" | "cat" | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Banner | null>(null);
  const [drag, setDrag] = useState(false);
  const [areaState, setAreaState] = useState<string>("Lagos");
  const file = useRef<HTMLInputElement>(null);
  const cur = settings.states.find((s) => s.name === areaState) ?? settings.states[0];
  const listed = listings.length;

  async function upload(files: FileList | null) {
    const f = files?.[0];
    if (!f || !f.type.startsWith("image/")) return toast("Choose a JPG or PNG image");
    const [src] = await readImages(files, 1);
    if (!src) return toast("That image could not be read");
    const b: Banner = { id: uid(), tag: "New banner", title: f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 40), body: "Request a trusted cleaner in Lagos. We hold your payment until the job is done.", cta: "Request a quote", href: "/quote", image: src, status: "paused" };
    a.saveBanner(b);
    setEditing(b.id);
    setDraft(b);
    toast("Banner uploaded as paused. Edit the text, then set it active.");
  }

  return (
    <>
      <AdminHead title="Locations, categories & banners" sub="Control where Alihome is live, which services show, and the home carousel." />
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <section className="panel shadow" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }} aria-labelledby="st-h">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 id="st-h">States</h3>
            <button type="button" className="sbtn s" onClick={() => setAdding("state")}><Ic n="plus" s={14} c="#00877A" />Add state</button>
          </div>
          {settings.states.map((s) => (
            <div key={s.name} style={{ ...ROW, cursor: "pointer", background: s.name === cur?.name ? "#F7FBFB" : undefined }} onClick={() => setAreaState(s.name)}>
              <div className="ibox" style={{ width: 36, height: 36, borderRadius: 10, background: s.live ? undefined : "#EEF2F6" }}>
                <Ic n="pin" s={18} c={s.live ? "#00A896" : "#98A4B5"} />
              </div>
              <div style={{ flex: 1 }}>
                <b style={{ font: "600 14px/18px Plus Jakarta Sans" }}>{s.name}</b>
                <div className="small">{s.live ? `Live · ${s.areas.length} areas` : s.areas.length ? `Coming soon · ${s.areas.length} areas ready` : "Coming soon"}</div>
              </div>
              <span onClick={(e) => e.stopPropagation()}>
                <Switch
                  on={s.live}
                  label={`${s.name} live`}
                  onChange={(v) => {
                    if (v && s.areas.length === 0) return toast(`Add at least one area to ${s.name} first`);
                    if (!v && settings.states.filter((x) => x.live).length === 1) return toast("At least one state must stay live");
                    a.setStateLive(s.name, v);
                    toast(v ? `${s.name} is live for customers` : `${s.name} is hidden from customers`);
                  }}
                />
              </span>
            </div>
          ))}
          {adding === "state" ? (
            <InlineAdd
              placeholder="State name"
              onCancel={() => setAdding(null)}
              onAdd={(v) => {
                if (settings.states.some((s) => s.name.toLowerCase() === v.toLowerCase())) return toast(`${v} already exists`);
                a.addState(v);
                setAdding(null);
                setAreaState(v);
                toast(`${v} added as coming soon. Add its areas below.`);
              }}
            />
          ) : null}
          {cur ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16 }}>
                <h3 style={{ fontSize: 14 }}>{cur.name} · Areas</h3>
                <button type="button" className="sbtn o" onClick={() => setAdding("area")}><Ic n="plus" s={14} c="#0B1F3A" />Add area</button>
              </div>
              <div className="small" style={{ marginBottom: 6 }}>Customers pick from these areas when setting their location.</div>
              <div className="chips">
                {cur.areas.map((ar) => (
                  <span key={ar} className="fchip t" style={{ height: 32, gap: 6 }}>
                    {ar}
                    <button type="button" aria-label={`Remove ${ar}`} onClick={() => { a.setAreas(cur.name, cur.areas.filter((x) => x !== ar)); toast(`${ar} removed from ${cur.name}`); }}>
                      <Ic n="close" s={12} c="#00877A" w={2} />
                    </button>
                  </span>
                ))}
                {cur.areas.length === 0 ? <span className="small">No areas yet.</span> : null}
              </div>
              {adding === "area" ? (
                <InlineAdd
                  placeholder="Area name"
                  onCancel={() => setAdding(null)}
                  onAdd={(v) => {
                    if (cur.areas.some((x) => x.toLowerCase() === v.toLowerCase())) return toast(`${v} is already listed`);
                    a.setAreas(cur.name, [...cur.areas, v]);
                    setAdding(null);
                    toast(`${v} added to ${cur.name}`);
                  }}
                />
              ) : null}
            </>
          ) : null}
        </section>

        <section id="categories" className="panel shadow" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6, scrollMarginTop: 24 }} aria-labelledby="cat-h">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 id="cat-h">Service categories</h3>
            <button type="button" className="sbtn s" onClick={() => setAdding("cat")}><Ic n="plus" s={14} c="#00877A" />Add category</button>
          </div>
          {settings.categories.map((c) => (
            <div key={c.name} style={{ ...ROW, padding: "11px 0" }}>
              <div className="ibox" style={{ width: 36, height: 36, borderRadius: 10, background: c.live ? "linear-gradient(135deg,#14C2AD,#00897B)" : "#EEF2F6" }}>
                <Ic n={c.icon as IconName} s={18} c={c.live ? "#FFFFFF" : "#6B7A90"} />
              </div>
              <div style={{ flex: 1 }}>
                <b style={{ font: "600 14px/18px Plus Jakarta Sans" }}>{c.name}</b>
                <div className="small">{!c.live ? "Coming soon" : LIVE ? "Live in the app" : c.name === "Cleaning" ? `${178 + verified} providers · ${listed} listed` : "Live · no providers yet"}</div>
              </div>
              {c.live ? <span className="badge b-teal"><i />Live</span> : <span className="badge b-gray">Hidden</span>}
              <Switch
                on={c.live}
                label={`${c.name} live`}
                onChange={(v) => {
                  if (!v && settings.categories.filter((x) => x.live).length === 1) return toast("At least one category must stay live");
                  a.setCategoryLive(c.name, v);
                  toast(v ? `${c.name} now shows in the app` : `${c.name} is hidden`);
                }}
              />
            </div>
          ))}
          {adding === "cat" ? (
            <InlineAdd
              placeholder="Category name"
              onCancel={() => setAdding(null)}
              onAdd={(v) => {
                if (settings.categories.some((c) => c.name.toLowerCase() === v.toLowerCase())) return toast(`${v} already exists`);
                a.addCategory(v);
                setAdding(null);
                toast(`${v} added (hidden)`);
              }}
            />
          ) : null}
          <div className="note t" style={{ marginTop: 12 }}>
            <Ic n="info" s={18} c="#00A896" />
            <span>Turn a category on when providers are ready. It appears in the app instantly.</span>
          </div>
        </section>

        <section id="banners" className="panel shadow" style={{ flex: 1.1, display: "flex", flexDirection: "column", gap: 10, scrollMarginTop: 24 }} aria-labelledby="bn-h">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 id="bn-h">Promo banners</h3>
            <button type="button" className="sbtn p" onClick={() => file.current?.click()}><Ic n="upload" s={14} c="#FFFFFF" />Upload banner</button>
          </div>
          <input ref={file} type="file" accept="image/*" className="sr-only" aria-label="Upload banner image" onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
          {settings.banners.map((b) => {
            const open = editing === b.id && draft;
            return (
              <div key={b.id} style={{ display: "flex", gap: 12, alignItems: open ? "flex-start" : "center", padding: 10, border: "1px solid #E6EBF1", borderRadius: 16 }}>
                <Photo src={b.image} alt={b.title.replace("\n", " ")} className="ph" style={{ width: 110, height: 68, borderRadius: 12, flex: "none" }} sizes="110px" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  {open ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!draft.title.trim()) return toast("A banner needs a title");
                        a.saveBanner({ ...draft, title: draft.title.trim() });
                        setEditing(null);
                        toast("Banner saved");
                      }}
                      style={{ display: "flex", flexDirection: "column", gap: 6 }}
                    >
                      <label className="inp" style={{ height: 34, borderRadius: 10, padding: "0 10px" }}>
                        <span className="sr-only">Banner tag</span>
                        <input value={draft.tag} maxLength={40} onChange={(e) => setDraft({ ...draft, tag: e.target.value })} placeholder="Tag" />
                      </label>
                      <label className="inp" style={{ height: 34, borderRadius: 10, padding: "0 10px" }}>
                        <span className="sr-only">Banner title</span>
                        <input autoFocus value={draft.title.replace("\n", " / ")} maxLength={60} onChange={(e) => setDraft({ ...draft, title: e.target.value.replace(" / ", "\n") })} placeholder="Title (use / for a line break)" />
                      </label>
                      <label className="inp" style={{ height: 34, borderRadius: 10, padding: "0 10px" }}>
                        <span className="sr-only">Banner text</span>
                        <input value={draft.body} maxLength={160} onChange={(e) => setDraft({ ...draft, body: e.target.value })} placeholder="One or two lines under the title" />
                      </label>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {(["active", "scheduled", "paused"] as const).map((s) => (
                          <button key={s} type="button" className={`fchip ${draft.status === s ? "t" : ""}`} style={{ height: 28, padding: "0 10px" }} onClick={() => setDraft({ ...draft, status: s })}>{CAP(s)}</button>
                        ))}
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button type="submit" className="sbtn p" style={{ height: 30 }}>Save</button>
                        <button type="button" className="sbtn o" style={{ height: 30 }} onClick={() => setEditing(null)}>Cancel</button>
                        <button
                          type="button"
                          className="sbtn o"
                          style={{ height: 30, color: "#D13438", marginLeft: "auto" }}
                          onClick={() => {
                            if (settings.banners.filter((x) => x.status === "active" && x.id !== b.id).length === 0) return toast("Keep at least one active banner");
                            a.removeBanner(b.id);
                            setEditing(null);
                            toast("Banner removed");
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <b style={{ font: "600 14px/18px Plus Jakarta Sans" }}>{b.title.replace("\n", " ")}</b>
                      <div className="small">{b.tag} · Home carousel</div>
                      <div style={{ marginTop: 6 }}><span className={`badge ${BADGE[b.status]}`}><i />{CAP(b.status)}</span></div>
                    </>
                  )}
                </div>
                {open ? null : (
                  <button type="button" aria-label={`Edit ${b.title.replace("\n", " ")}`} onClick={() => { setEditing(b.id); setDraft(b); }}>
                    <Ic n="edit" s={18} c="#6B7A90" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            className="upl"
            style={{ width: "100%", height: 96, flexDirection: "row", gap: 10, borderColor: drag ? "#00A896" : undefined, background: drag ? "#E6F6F4" : undefined }}
            onClick={() => file.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}
          >
            <Ic n="image" s={20} c="#00A896" />
            Drop a 1200×720 image or click to upload
          </button>
        </section>
      </div>
    </>
  );
}
