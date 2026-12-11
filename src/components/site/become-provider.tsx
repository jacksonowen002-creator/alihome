"use client";

import Link from "next/link";
import { useState } from "react";
import { LIVE } from "@/lib/mode";
import { Star, Verified } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { COMMISSION_RATE } from "@/lib/data/rules";
import { naira } from "@/lib/data/view";
import { AVG_JOB, BENEFITS, FAQ, HOW, REQUIREMENTS, STORIES } from "@/lib/provider-pitch";
import { useStore } from "@/lib/store";

/** Primary call to action, aware of where the visitor is in the provider journey. */
export function useProviderCta() {
  const { state } = useStore();
  const a = state.db.application;
  if (state.hydrated && state.providerSignedIn) return { href: "/provider", label: "Open provider dashboard" };
  if (state.hydrated && a && a.status !== "draft") return { href: "/provider/verification", label: a.status === "approved" ? "Open provider dashboard" : "View application status" };
  if (state.hydrated && a?.status === "draft") return { href: "/provider/join", label: "Continue application" };
  return { href: "/provider/join", label: "Apply now, it's free" };
}

function Slider({ id, label, value, min, max, step, onChange, fmt }: { id: string; label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt: (v: number) => string }) {
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
        <label htmlFor={id} className="lbl" style={{ margin: 0 }}>{label}</label>
        <b style={{ font: "700 14px/18px Plus Jakarta Sans", color: "#00877A" }}>{fmt(value)}</b>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ width: "100%", accentColor: "#00A896" }} />
    </div>
  );
}

export function Earnings({ compact = false }: { compact?: boolean }) {
  const [jobs, setJobs] = useState(8);
  const [avg, setAvg] = useState(AVG_JOB);
  const gross = jobs * avg * 4;
  const fee = Math.round(gross * COMMISSION_RATE);
  return (
    <div style={{ display: "flex", flexDirection: compact ? "column" : "row", gap: compact ? 16 : 24, alignItems: "stretch" }}>
      <div className="wcard shadow" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 20, padding: compact ? 18 : 28 }}>
        <Slider id="e-jobs" label="Jobs per week" value={jobs} min={1} max={20} step={1} onChange={setJobs} fmt={(v) => `${v} job${v > 1 ? "s" : ""}`} />
        <Slider id="e-avg" label="Average quotation" value={avg} min={10000} max={120000} step={2500} onChange={setAvg} fmt={naira} />
        <p className="small" style={{ fontSize: 12 }}>Average Alihome cleaning quotation in Lagos is {naira(AVG_JOB)}. You set every price yourself.</p>
      </div>
      <div style={{ flex: 1, borderRadius: compact ? 20 : 24, padding: compact ? 20 : 28, color: "#fff", background: "linear-gradient(135deg,#00A896 0%,#0B4A5A 55%,#0B1F3A 100%)", display: "flex", flexDirection: "column", gap: 10, boxShadow: "0 16px 32px rgba(11,31,58,.18)" }} aria-live="polite">
        <span style={{ font: "500 13px/18px Plus Jakarta Sans", color: "rgba(255,255,255,.75)" }}>You could earn per month</span>
        <b style={{ font: `800 ${compact ? 32 : 44}px/1.15 Plus Jakarta Sans`, letterSpacing: "-.02em" }}>{naira(gross - fee)}</b>
        <div style={{ height: 1, background: "rgba(255,255,255,.18)", margin: "6px 0" }} />
        <div className="kv" style={{ color: "rgba(255,255,255,.75)", fontSize: 13 }}><span>Customers pay</span><b style={{ color: "#fff" }}>{naira(gross)}</b></div>
        <div className="kv" style={{ color: "rgba(255,255,255,.75)", fontSize: 13 }}><span>Alihome commission (10%)</span><b style={{ color: "#FFD27A" }}>−{naira(fee)}</b></div>
        <div className="kv" style={{ color: "rgba(255,255,255,.75)", fontSize: 13 }}><span>Your wallet (90%)</span><b style={{ color: "#9BF0E4" }}>{naira(gross - fee)}</b></div>
      </div>
    </div>
  );
}

const H2 = { font: "800 30px/38px Plus Jakarta Sans", letterSpacing: "-.02em" } as const;
const KICK = { font: "600 13px/18px Plus Jakarta Sans", letterSpacing: ".1em", color: "#00A896" } as const;

/** "Become a provider" — desktop (no Figma frame; built in the Phase 1 design language). */
export function BecomeProvider() {
  const cta = useProviderCta();
  const { state } = useStore();
  const [open, setOpen] = useState<number | null>(0);

  return (
    <>
      <section className="wrap" style={{ paddingTop: 32 }} aria-labelledby="bp-h1">
        <div className="banner" style={{ width: 1200, height: 460, borderRadius: 32, padding: 56 }}>
          <Photo src="/design/banner_cleaner.jpg" alt="An Alihome cleaner smiling at work" className="ph" style={{ width: 720 }} sizes="720px" priority />
          <div className="fd" style={{ width: 720 }} />
          <div className="gl" style={{ width: 420, height: 420 }} />
          <div className="copy" style={{ width: 600, gap: 16 }}>
            <span className="tag t-offer"><Ic n="sparkles" s={12} c="#0B1F3A" />For cleaners and cleaning businesses in Lagos</span>
            <h1 id="bp-h1" style={{ font: "800 50px/58px Plus Jakarta Sans", letterSpacing: "-.03em", color: "#fff" }}>
              Grow your cleaning
              <br />
              business with Alihome
            </h1>
            <p style={{ font: "400 18px/28px Plus Jakarta Sans", color: "rgba(255,255,255,.82)" }}>
              Get job requests from verified customers, send your own official quotations and keep 90% of every job.
            </p>
          </div>
          <div style={{ position: "relative", display: "flex", gap: 12, alignItems: "center" }}>
            <Link href={cta.href} className="btn" style={{ background: "#fff", color: "#0B1F3A", height: 52, padding: "0 24px", fontSize: 15 }}>
              {cta.label}
              <Ic n="arrowRight" s={18} c="#0B1F3A" />
            </Link>
            {!state.providerSignedIn ? (
              <Link href="/provider/login" className="btn" style={{ border: "1px solid rgba(255,255,255,.4)", color: "#fff", height: 52, padding: "0 22px", fontSize: 15 }}>
                Already a provider? Log in
              </Link>
            ) : null}
          </div>
        </div>
        <div style={{ display: "flex", gap: 16, marginTop: 20 }}>
          {[
            LIVE ? ["Free", "to join, no monthly fee"] : ["214", "verified providers earning on Alihome"],
            [naira(AVG_JOB), "average cleaning quotation"],
            ["90%", "of every job goes to you"],
            ["24 hrs", "typical verification time"],
          ].map(([v, l]) => (
            <div key={l} className="wcard shadow" style={{ flex: 1, padding: "18px 20px" }}>
              <b style={{ display: "block", font: "800 26px/32px Plus Jakarta Sans", letterSpacing: "-.02em" }}>{v}</b>
              <span className="small" style={{ fontSize: 13 }}>{l}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ paddingTop: 72 }} aria-labelledby="bp-why">
        <div style={KICK}>WHY ALIHOME</div>
        <h2 id="bp-why" style={{ ...H2, marginTop: 8, marginBottom: 24 }}>Everything you need to run your jobs</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 20 }}>
          {BENEFITS.map((b) => (
            <div key={b.title} className="wcard shadow" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="ibox" style={{ width: 48, height: 48, borderRadius: 16 }}><Ic n={b.icon} s={22} c="#00A896" /></div>
              <h3 style={{ font: "700 17px/24px Plus Jakarta Sans" }}>{b.title}</h3>
              <p className="p" style={{ fontSize: 14 }}>{b.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ paddingTop: 72 }} aria-labelledby="bp-how">
        <div className="wcard shadow" style={{ padding: 48, display: "flex", flexDirection: "column", gap: 36 }}>
          <div>
            <div style={KICK}>HOW IT WORKS</div>
            <h2 id="bp-how" style={{ ...H2, marginTop: 8 }}>From application to first payout</h2>
          </div>
          <ol style={{ display: "flex", gap: 40, listStyle: "none" }}>
            {HOW.map((s, n) => (
              <li key={s.title} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}>
                <div className="sw"><div className="sc"><Ic n={s.icon} s={22} c="#00A896" /></div><div className="sn">{n + 1}</div></div>
                <h3 style={{ font: "700 17px/24px Plus Jakarta Sans" }}>{s.title}</h3>
                <p className="p" style={{ fontSize: 14 }}>{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="wrap" style={{ paddingTop: 72 }} aria-labelledby="bp-earn">
        <div style={KICK}>EARNINGS</div>
        <h2 id="bp-earn" style={{ ...H2, marginTop: 8, marginBottom: 24 }}>See what you could earn</h2>
        <Earnings />
      </section>

      <section className="wrap" style={{ paddingTop: 72, display: "flex", gap: 24 }} aria-labelledby="bp-req">
        <div className="wcard shadow" style={{ flex: 1, padding: 32 }}>
          <div style={KICK}>WHAT YOU NEED</div>
          <h2 id="bp-req" style={{ ...H2, fontSize: 26, lineHeight: "34px", marginTop: 8, marginBottom: 18 }}>Requirements</h2>
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 4 }}>
            {REQUIREMENTS.map((r) => (
              <li key={r} className="ckl" style={{ fontSize: 15, padding: "6px 0" }}><Ic n="check" s={20} c="#00A896" w={2.2} />{r}</li>
            ))}
          </ul>
        </div>
        <div className="wcard shadow" style={{ width: 420, flex: "none", padding: 32, display: "flex", flexDirection: "column", gap: 16, justifyContent: "center" }}>
          <div className="ibox" style={{ width: 56, height: 56, borderRadius: 18 }}><Ic n="shieldClock" s={26} c="#00A896" /></div>
          <h3 style={{ font: "800 22px/30px Plus Jakarta Sans" }}>Ready in 5 minutes</h3>
          <p className="p">Apply now and our team reviews your documents within 24 hours. No joining fee, no monthly subscription.</p>
          <Link href={cta.href} className="btn p l pbtn">{cta.label}<Ic n="arrowRight" s={18} c="#FFFFFF" /></Link>
        </div>
      </section>

      {/* Sample stories are demo content; live mode shows them once real providers have shared theirs. */}
      {LIVE ? null : <section className="wrap" style={{ paddingTop: 72 }} aria-labelledby="bp-stories">
        <div style={KICK}>PROVIDER STORIES</div>
        <h2 id="bp-stories" style={{ ...H2, marginTop: 8, marginBottom: 24 }}>Cleaners already growing with Alihome</h2>
        <div style={{ display: "flex", gap: 20 }}>
          {STORIES.map((s) => (
            <figure key={s.name} className="wcard shadow" style={{ flex: 1, padding: 24, display: "flex", flexDirection: "column", gap: 16, margin: 0 }}>
              <div className="stars" aria-label="5 out of 5">{[0, 1, 2, 3, 4].map((i) => <Star key={i} s={16} />)}</div>
              <blockquote style={{ font: "500 15px/24px Plus Jakarta Sans", color: "#3B4A60", margin: 0 }}>“{s.quote}”</blockquote>
              <figcaption style={{ display: "flex", gap: 12, alignItems: "center", marginTop: "auto" }}>
                <div style={{ position: "relative" }}>
                  <Photo src={s.avatar} alt={s.name} className="avs" style={{ width: 48, height: 48 }} sizes="48px" />
                  <span style={{ position: "absolute", right: -3, bottom: -3 }}><Verified s={18} /></span>
                </div>
                <div style={{ flex: 1 }}>
                  <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{s.name}</b>
                  <div className="small">{s.role}</div>
                </div>
                <span className="badge b-teal">{s.stat}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>}

      <section className="wrap" style={{ paddingTop: 72 }} aria-labelledby="bp-faq">
        <div style={{ display: "flex", gap: 48 }}>
          <div style={{ width: 360, flex: "none" }}>
            <div style={KICK}>FAQ</div>
            <h2 id="bp-faq" style={{ ...H2, marginTop: 8 }}>Questions providers ask</h2>
            <p className="p" style={{ marginTop: 12 }}>Still unsure? Email <b style={{ color: "#0B1F3A" }}>providers@alihome.ng</b> and our team replies within a day.</p>
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12 }}>
            {FAQ.map((f, i) => (
              <div key={f.q} className="wcard shadow" style={{ padding: 0, overflow: "hidden" }}>
                <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "18px 24px", textAlign: "left" }}>
                  <b style={{ flex: 1, font: "700 16px/22px Plus Jakarta Sans" }}>{f.q}</b>
                  <span style={{ transform: open === i ? "rotate(180deg)" : undefined, transition: "transform .2s" }}><Ic n="chevronDown" s={18} c="#6B7A90" /></span>
                </button>
                {open === i ? <p className="p fade-in" style={{ padding: "0 24px 20px", fontSize: 14 }}>{f.a}</p> : null}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="wrap" style={{ paddingTop: 72, paddingBottom: 80 }}>
        <div style={{ borderRadius: 32, padding: "48px 56px", background: "linear-gradient(135deg,#00A896 0%,#0B1F3A 70%)", color: "#fff", display: "flex", alignItems: "center", gap: 32 }}>
          <div style={{ flex: 1 }}>
            <h2 style={{ ...H2, color: "#fff" }}>Your next customer is already looking</h2>
            <p style={{ font: "400 16px/26px Plus Jakarta Sans", color: "rgba(255,255,255,.8)", marginTop: 8 }}>{LIVE ? "Join verified providers across Lagos." : "Join 214 verified providers across Lagos."} Free to join, paid after every job.</p>
          </div>
          <Link href={cta.href} className="btn" style={{ background: "#fff", color: "#0B1F3A", height: 56, padding: "0 28px", fontSize: 15 }}>{cta.label}<Ic n="arrowRight" s={18} c="#0B1F3A" /></Link>
        </div>
      </section>
    </>
  );
}
