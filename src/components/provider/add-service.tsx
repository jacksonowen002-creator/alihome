"use client";

import { SERVICE_STATE, ServiceControls } from "@/components/provider/service-state";
import { rate } from "@/lib/data/view";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Star, Verified } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { PageHead } from "@/components/provider/provider-shell";
import { WorkEditor, workError } from "@/components/provider/work-editor";
import { useCategories, useServiceAreas } from "@/lib/live";
import type { ProviderService, Work } from "@/lib/data/types";
import Link from "next/link";
import { readImages } from "@/lib/files";
import { uid, useActions, useStore } from "@/lib/store";

const SHORT: Record<string, string> = { "Victoria Island": "V.I." };
const MAX = 8;
const toLines = (s: string) => s.split("\n").map((x) => x.trim().slice(0, 80)).filter((x) => x.length > 1).slice(0, 12);
const SAVED: Record<ProviderService["status"], string> = { live: "Saved. Your service is up to date.", paused: "Saved. The service is still paused.", review: "Sent for review. We'll tell you when it's live.", draft: "Draft saved", rejected: "Saved" };

/** Desktop provider frame 02 — add a service (no price field). */
export function AddService() {
  const categories = useCategories();
  const { state } = useStore();
  const { saveService, toast } = useActions();
  const router = useRouter();
  const params = useSearchParams();
  const p = state.db.provider;
  const existing = p.services.find((s) => s.id === params.get("id"));
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Cleaning");
  const [description, setDescription] = useState("");
  const [includes, setIncludes] = useState("");
  const [saving, setSaving] = useState(false);
  const [pics, setPics] = useState<string[]>([]);
  const [work, setWork] = useState<Work[]>([]);
  // Until the provider picks: the areas on their profile.
  const [picked, setAreas] = useState<string[] | null>(null);
  const areas = picked ?? p.areas;
  const AREAS = useServiceAreas(areas);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [drag, setDrag] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!existing) return;
    setTitle(existing.title);
    setCategory(existing.category);
    setDescription(existing.description);
    setIncludes((existing.includes ?? []).join("\n"));
    setPics(existing.photos);
    setWork(existing.work ?? []);
    setAreas(existing.areas);
  }, [existing?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(files: FileList | null) {
    const urls = await readImages(files, MAX - pics.length);
    setPics((c) => [...c, ...urls]);
    if (urls.length) setErrors((e) => ({ ...e, photos: "" }));
  }

  const published = existing?.status === "live" || existing?.status === "paused";
  async function save(status: "draft" | "review") {
    const e: Record<string, string> = {};
    if (title.trim().length < 4) e.title = "Give your service a clear title.";
    if (status !== "draft" && description.trim().length < 20) e.description = "Describe what's included (at least 20 characters).";
    if (status !== "draft" && areas.length === 0) e.areas = "Pick at least one area.";
    // Customers choose by what they see: a new service isn't reviewed without a photo of the work.
    if (status !== "draft" && !published && pics.length === 0) e.photos = "Add at least one photo of your work.";
    if (workError(work)) e.work = workError(work);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    const saved = await saveService({ id: existing?.id ?? `svc-${uid()}`, title: title.trim(), category, description: description.trim(), includes: toLines(includes), photos: pics, work, areas, status, updatedAt: new Date().toISOString() });
    setSaving(false);
    if (!saved) return;
    toast(SAVED[saved]);
    // A new service now has its own address: leave the form so a second save can't add it twice.
    if (!existing) clear();
  }

  function clear() {
    setTitle("");
    setDescription("");
    setIncludes("");
    setPics([]);
    setWork([]);
    setErrors({});
    router.push("/provider/services");
  }

  const cover = pics[0] ?? "/design/offer_kitchen.jpg";
  const areaLabel = areas.length ? areas.slice(0, 3).map((a) => SHORT[a] ?? a).join(", ") + (areas.length > 3 ? ` +${areas.length - 3}` : "") : "No areas yet";

  return (
    <>
      <PageHead title={existing ? "Edit service" : "Add a service"} sub="Describe what you offer. Customers request a quote; you set the amount per job." />
      <div style={{ display: "flex", gap: 24, alignItems: "flex-start" }}>
        <form className="wcard shadow" style={{ flex: 1, padding: 32, display: "flex", flexDirection: "column", gap: 20 }} onSubmit={(e) => { e.preventDefault(); void save("review"); }} noValidate>
          {existing ? <ServiceControls s={existing} onDeleted={clear} /> : null}
          <div style={{ display: "flex", gap: 16 }}>
            <div style={{ flex: 1 }}>
              <label className="lbl" htmlFor="s-title">Service title</label>
              <div className={`inp${errors.title ? " err" : ""}`}><input id="s-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Deep home cleaning" maxLength={60} /></div>
              {errors.title ? <p className="err-text">{errors.title}</p> : null}
            </div>
            <div style={{ width: 280 }}>
              <label className="lbl" htmlFor="s-cat">Category</label>
              <div className="inp" style={{ position: "relative" }}>
                <Ic n={categories.find((c) => c.name === category)?.icon ?? "sparkles"} s={18} c="#00A896" />
                <select id="s-cat" value={category} onChange={(e) => (categories.find((c) => c.name === e.target.value)?.live ? setCategory(e.target.value) : toast(`${e.target.value} opens soon`))}>
                  {categories.filter((c) => c.name !== "More").map((c) => <option key={c.name} value={c.name}>{c.name}{c.live ? "" : " (coming soon)"}</option>)}
                </select>
                <span style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center", position: "absolute", right: 16, pointerEvents: "none" }}><span className="badge b-teal">Live</span><Ic n="chevronDown" s={16} c="#6B7A90" /></span>
              </div>
            </div>
          </div>
          <div>
            <label className="lbl" htmlFor="s-desc">Description</label>
            <textarea id="s-desc" className="ta" style={{ height: 120, width: "100%", resize: "none", outline: "none", display: "block", borderColor: errors.description ? "#E5484D" : undefined }} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Top-to-bottom clean of every room: kitchen degreasing, bathroom descaling, floors, windows and inside cabinets. I bring eco-friendly supplies and equipment." maxLength={1200} />
            {errors.description ? <p className="err-text">{errors.description}</p> : null}
          </div>
          <div>
            <label className="lbl" htmlFor="s-inc">What&apos;s included <span style={{ color: "#98A4B5", fontWeight: 400 }}>(one per line)</span></label>
            <textarea id="s-inc" className="ta" style={{ height: 96, width: "100%", resize: "none", outline: "none", display: "block" }} value={includes} onChange={(e) => setIncludes(e.target.value)} placeholder={"Kitchen and bathrooms\nFloors and windows\nOwn supplies and equipment"} maxLength={900} />
          </div>
          <div>
            <span className="lbl" id="s-photos">Photos of your work <span style={{ color: "#98A4B5", fontWeight: 400 }}>(at least 1, up to 8)</span></span>
            <input ref={file} type="file" accept="image/*" multiple className="sr-only" aria-labelledby="s-photos" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {pics.map((src, i) => (
                <div key={i} className="thumb" style={{ width: 120, height: 110, backgroundImage: `url(${src})` }}>
                  <button type="button" className="x2" aria-label={`Remove photo ${i + 1}`} onClick={() => setPics((c) => c.filter((_, j) => j !== i))}><Ic n="close" s={12} c="#FFFFFF" w={2.4} /></button>
                </div>
              ))}
              {pics.length < MAX ? (
                <button type="button" className="upl" style={{ flex: 1, minWidth: 240, height: 110, flexDirection: "row", gap: 10, borderColor: drag ? "#00A896" : undefined, background: drag ? "#E6F6F4" : undefined }} onClick={() => file.current?.click()} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void add(e.dataTransfer.files); }}>
                  <Ic n="upload" s={20} c="#00A896" />
                  Drag photos here or browse
                </button>
              ) : null}
            </div>
            {errors.photos ? <p className="err-text" role="alert">{errors.photos}</p> : null}
          </div>
          <WorkEditor work={work} onChange={(w) => { setWork(w); setErrors((e) => ({ ...e, work: "" })); }} error={errors.work} />
          <div id="areas" style={{ scrollMarginTop: 24 }}>
            <span className="lbl" id="s-areas">Areas for this service <span style={{ color: "#98A4B5", fontWeight: 400 }}>({areas.length} selected)</span></span>
            <div className="chips" role="group" aria-labelledby="s-areas">
              {AREAS.map((a) => {
                const on = areas.includes(a);
                return <button key={a} type="button" className={`fchip ${on ? "t" : ""}`} aria-pressed={on} onClick={() => setAreas(on ? areas.filter((x) => x !== a) : [...areas, a])}>{on ? <Ic n="check" s={14} c="#00877A" w={2.2} /> : null}{a}</button>;
              })}
            </div>
            {errors.areas ? <p className="err-text">{errors.areas}</p> : null}
          </div>
          <div className="note t"><Ic n="info" s={18} c="#00A896" /><span>Alihome has no fixed prices. There is no price field: you send an official quotation for each job after chatting with the customer.</span></div>
          <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
            {existing ? <button type="button" className="btn g l" onClick={clear}>Add another instead</button> : null}
            {published ? null : <button type="button" className="btn o l" style={{ width: 160 }} disabled={saving} onClick={() => void save("draft")}>Save draft</button>}
            <button type="submit" className="btn p l pbtn" style={{ width: 200 }} disabled={saving} aria-busy={saving}>{saving ? "Saving…" : published ? "Save changes" : "Send for review"}</button>
          </div>
        </form>
        <aside style={{ width: 360, flex: "none", display: "flex", flexDirection: "column", gap: 12, position: "sticky", top: 24 }} aria-label="Customer preview">
          <span className="lbl" style={{ margin: 0 }}>Customer preview</span>
          <div className="scard shadow">
            <Photo src={cover} alt="" className="sph" style={{ height: 168, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }} sizes="360px">
              <span className="tag t-ver shadow"><Verified s={14} />Verified</span>
              <div className="cbtn" style={{ width: 34, height: 34, border: "none" }}><Ic n="heart" s={16} c="#0B1F3A" /></div>
            </Photo>
            <div className="sbody" style={{ padding: 16, gap: 12 }}>
              <div className="info" style={{ gap: 8 }}>
                <div className="ct" style={{ fontSize: 16, color: title ? undefined : "#98A4B5" }}>{title || "Deep home cleaning"}</div>
                <div className="r" style={{ gap: 8 }}>
                  <Photo src={p.avatar} alt="" className="avs" style={{ width: 24, height: 24 }} sizes="24px" />
                  <span style={{ color: "#0B1F3A", fontWeight: 600, fontSize: 13 }}>{p.name}</span>
                </div>
                <div className="r"><Star s={14} /><b>{rate(p.rating)}</b>({p.reviews} reviews)</div>
                <div className="r"><Ic n="pin" s={14} c="#6B7A90" />{areaLabel}</div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <div className="btn o" style={{ height: 40, flex: "none", width: 44, padding: 0 }}><Ic n="chat" s={16} c="#0B1F3A" /></div>
                <div className="btn s" style={{ height: 40, flex: 1 }}>Request quote</div>
              </div>
            </div>
          </div>
          <div className="small" style={{ textAlign: "center" }}>This is how your service appears in search.</div>
          <div className="wcard shadow" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
            <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>Your services</b>
            {p.services.map((s) => (
              <Link key={s.id} href={`/provider/services?id=${s.id}`} className="kv" style={{ fontSize: 13 }} aria-current={s.id === existing?.id ? "true" : undefined}>
                <span style={{ color: "#0B1F3A", fontWeight: s.id === existing?.id ? 700 : 400 }}>{s.title}</span>
                <span className={`badge ${SERVICE_STATE[s.status].cls}`}>{SERVICE_STATE[s.status].label}</span>
              </Link>
            ))}
          </div>
        </aside>
      </div>
    </>
  );
}
