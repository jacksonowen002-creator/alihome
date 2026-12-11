"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Star, Verified } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { getListing, getProvider } from "@/lib/catalog";
import { FirstAddress } from "@/components/site/first-address";
import { useAreas, useBlocked, useUnavailableProviders } from "@/lib/live";
import { fmtDayTime, joinDateTime, rate } from "@/lib/data/view";
import { readImages } from "@/lib/files";
import { useActions, useRequireUser, useStore } from "@/lib/store";

const TIMES = ["8:00 AM", "9:00 AM", "11:00 AM", "1:00 PM", "3:00 PM"];
const MAX_PHOTOS = 6;

function nextDays(n: number) {
  const out: { iso: string; wd: string; day: number }[] = [];
  for (let i = 1; i <= n; i++) {
    const x = new Date();
    x.setDate(x.getDate() + i);
    out.push({ iso: x.toLocaleDateString("en-CA"), wd: x.toLocaleDateString("en-GB", { weekday: "short" }), day: x.getDate() });
  }
  return out;
}

const DAY = { flex: 1, height: 72, borderRadius: 16, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2 } as const;

/** Desktop frame 06 — request a quote. */
export function QuoteForm() {
  useRequireUser();
  const { state } = useStore();
  const { requestQuote, toast } = useActions();
  const router = useRouter();
  const params = useSearchParams();
  const listing = getListing(params.get("service") ?? "") ?? getListing("standard-home-cleaning")!;
  const provider = getProvider(listing.providerId);
  const addresses = state.db.addresses;
  const blocked = useBlocked();
  const paused = useUnavailableProviders().has(provider.id);
  const AREAS = useAreas();

  const days = useMemo(() => nextDays(7), []);
  const [description, setDescription] = useState("");
  const [pics, setPics] = useState<string[]>([]);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [addrOpen, setAddrOpen] = useState(false);
  const [area, setArea] = useState<string | null>(null);
  const [date, setDate] = useState(days[0].iso);
  const [time, setTime] = useState("9:00 AM");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const address = addresses.find((a) => a.id === addressId) ?? addresses.find((a) => a.primary) ?? addresses[0];
  const areaValue = area ?? address?.area ?? state.area;

  async function addFiles(files: FileList | null) {
    const room = MAX_PHOTOS - pics.length;
    if (files && files.length > room) toast(`You can add up to ${MAX_PHOTOS} photos`);
    const urls = await readImages(files, room);
    setPics((p) => [...p, ...urls]);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (blocked) return setError("Your account can't send new requests right now. Contact support@alihome.ng.");
    if (paused) return setError(`${provider.name} isn't taking new requests right now. Pick another provider.`);
    if (description.trim().length < 10) {
      setError("Tell the provider a little about the job (rooms, bathrooms, what needs attention).");
      return;
    }
    setSending(true);
    const id = await requestQuote({ slug: listing.slug, description: description.trim(), photos: pics, addressId: address.id, area: areaValue, date: joinDateTime(date, time) });
    setSending(false);
    if (!id) return;
    toast("Request sent. You'll get an official quotation in chat.");
    router.push(`/messages?with=${provider.id}&booking=${id}`);
  }

  if (!address) {
    return (
      <div className="wrap" style={{ paddingTop: 24, paddingBottom: 64, display: "flex", flexDirection: "column", gap: 20 }}>
        <h1 className="wh1" style={{ fontSize: 32, lineHeight: "40px" }}>Request a quote</h1>
        <FirstAddress />
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="wrap" style={{ paddingTop: 24, paddingBottom: 64, display: "flex", flexDirection: "column", gap: 20 }} noValidate>
      <nav className="crumb" aria-label="Breadcrumb">
        <Link href={`/services/${listing.slug}`}>{listing.title}</Link>
        <Ic n="chevronRight" s={14} c="#98A4B5" />
        <b aria-current="page">Request a quote</b>
      </nav>
      <h1 className="wh1" style={{ fontSize: 32, lineHeight: "40px" }}>Request a quote</h1>
      <div style={{ display: "flex", gap: 32, alignItems: "flex-start" }}>
        <div className="wcard shadow" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 22, padding: 32 }}>
          <div>
            <label className="lbl" htmlFor="desc">Describe the job</label>
            <textarea
              id="desc"
              className="ta"
              style={{ height: 120, width: "100%", resize: "none", outline: "none", display: "block", borderColor: error ? "#E5484D" : undefined }}
              value={description}
              onChange={(e) => { setDescription(e.target.value); setError(""); }}
              placeholder="3-bedroom flat, 2 bathrooms. Need a full clean before guests arrive on Saturday, especially kitchen and floors."
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "desc-err" : undefined}
              maxLength={1000}
            />
            {error ? <p id="desc-err" className="err-text">{error}</p> : null}
          </div>
          <div>
            <span className="lbl" id="photos-l">Photos <span style={{ color: "#98A4B5", fontWeight: 400 }}>(optional, up to 6)</span></span>
            <input ref={fileRef} type="file" accept="image/*" multiple className="sr-only" aria-labelledby="photos-l" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
            <div style={{ display: "flex", gap: 12 }}>
              {pics.map((src, i) => (
                <div key={i} className="thumb" style={{ width: 120, height: 110, backgroundImage: `url(${src})` }}>
                  <button type="button" className="x2" aria-label={`Remove photo ${i + 1}`} onClick={() => setPics((x) => x.filter((_, j) => j !== i))}><Ic n="close" s={12} c="#FFFFFF" w={2.4} /></button>
                </div>
              ))}
              {pics.length < MAX_PHOTOS ? (
                <>
                  <button type="button" className="upl" style={{ width: 120, height: 110 }} onClick={() => fileRef.current?.click()}><Ic n="camera" s={22} c="#00A896" />Add photo</button>
                  <button
                    type="button"
                    className="upl"
                    style={{ flex: 1, height: 110, flexDirection: "row", gap: 10, borderColor: drag ? "#00A896" : undefined, background: drag ? "#E6F6F4" : undefined }}
                    onClick={() => fileRef.current?.click()}
                    onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                    onDragLeave={() => setDrag(false)}
                    onDrop={(e) => { e.preventDefault(); setDrag(false); void addFiles(e.dataTransfer.files); }}
                  >
                    <Ic n="upload" s={20} c="#00A896" />
                    Drag photos here or browse
                  </button>
                </>
              ) : null}
            </div>
          </div>
          <div style={{ display: "flex", gap: 16 }}>
            <div style={{ flex: 1, position: "relative" }}>
              <span className="lbl">Service address</span>
              <div className="inp" style={{ height: 60 }}>
                <Ic n={address.icon} s={20} c="#00A896" />
                <div style={{ flex: 1, lineHeight: "18px" }}>
                  <b style={{ fontWeight: 600 }}>{address.label}</b>
                  <div className="small">{address.line}</div>
                </div>
                <button type="button" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }} aria-expanded={addrOpen} onClick={() => setAddrOpen((v) => !v)}>Change</button>
              </div>
              {addrOpen ? (
                <div role="listbox" aria-label="Saved addresses" className="wcard fade-in" style={{ position: "absolute", left: 0, right: 0, top: 92, zIndex: 5, padding: 8, boxShadow: "0 16px 40px rgba(11,31,58,.14)" }}>
                  {addresses.map((a) => (
                    <button key={a.id} type="button" role="option" aria-selected={a.id === address.id} className="pnav" style={{ height: 56, width: "100%" }} onClick={() => { setAddressId(a.id); setArea(a.area); setAddrOpen(false); }}>
                      <Ic n={a.icon} s={18} c="#00A896" />
                      <span style={{ textAlign: "left", lineHeight: "18px" }}>
                        <b style={{ fontWeight: 600, color: "#0B1F3A" }}>{a.label}</b>
                        <span className="small" style={{ display: "block" }}>{a.line}</span>
                      </span>
                    </button>
                  ))}
                  <Link href="/account#addresses" className="pnav" style={{ height: 44, color: "#00A896", fontWeight: 600 }}><Ic n="plus" s={18} c="#00A896" />Add a new address</Link>
                </div>
              ) : null}
            </div>
            <div style={{ width: 260 }}>
              <label className="lbl" htmlFor="area">Area</label>
              <div className="inp" style={{ height: 60, position: "relative" }}>
                <Ic n="pin" s={18} c="#00A896" />
                <select id="area" value={areaValue} onChange={(e) => setArea(e.target.value)} style={{ paddingRight: 24 }}>{(AREAS.includes(areaValue) ? AREAS : [areaValue, ...AREAS]).map((a) => <option key={a}>{a}</option>)}</select>
                <span style={{ position: "absolute", right: 16, pointerEvents: "none" }}><Ic n="chevronDown" s={16} c="#6B7A90" /></span>
              </div>
            </div>
          </div>
          <div role="radiogroup" aria-labelledby="date-l">
            <span className="lbl" id="date-l">Preferred date</span>
            <div style={{ display: "flex", gap: 10 }}>
              {days.map((d) => {
                const on = d.iso === date;
                return (
                  <button key={d.iso} type="button" role="radio" aria-checked={on} onClick={() => setDate(d.iso)} style={{ ...DAY, ...(on ? { background: "#0B1F3A", color: "#fff" } : { background: "#fff", border: "1px solid #E6EBF1" }) }}>
                    <span style={{ font: "500 12px/16px Plus Jakarta Sans", color: on ? "rgba(255,255,255,.7)" : "#6B7A90" }}>{d.wd}</span>
                    <b style={{ font: "700 18px/24px Plus Jakarta Sans" }}>{d.day}</b>
                  </button>
                );
              })}
            </div>
          </div>
          <div role="radiogroup" aria-labelledby="time-l">
            <span className="lbl" id="time-l">Preferred time</span>
            <div className="chips">{TIMES.map((t) => <button key={t} type="button" role="radio" aria-checked={t === time} className={`fchip${t === time ? " a" : ""}`} onClick={() => setTime(t)}>{t}</button>)}</div>
          </div>
        </div>
        <aside style={{ width: 380, flex: "none", display: "flex", flexDirection: "column", gap: 16, position: "sticky", top: 24 }}>
          <div className="wcard shadow" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <span className="lbl" style={{ margin: 0 }}>Your provider</span>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <Photo src={provider.avatar} alt={provider.name} className="avs" style={{ width: 52, height: 52 }} sizes="52px" />
              <div style={{ flex: 1 }}>
                <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>{provider.name}</b>
                <div className="r"><Star s={13} /><b>{rate(listing.rating)}</b>({listing.reviews}) · {listing.areas[0]}</div>
              </div>
              <Verified s={22} />
            </div>
            <div className="hr" />
            <div className="kv" style={{ fontSize: 13 }}><span>Service</span><b>{listing.title}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Date</span><b>{fmtDayTime(joinDateTime(date, time))}</b></div>
            <div className="kv" style={{ fontSize: 13 }}><span>Address</span><b>{address.short}</b></div>
          </div>
          <div className="note t"><Ic n="info" s={18} c="#00A896" /><span>Sending a request is free. You&apos;ll get an official quotation in chat and nothing is charged until you accept it.</span></div>
          <button type="submit" className="btn p l pbtn" disabled={sending} aria-busy={sending}><Ic n="send" s={18} c="#FFFFFF" />{sending ? "Sending…" : "Send request"}</button>
        </aside>
      </div>
    </form>
  );
}
