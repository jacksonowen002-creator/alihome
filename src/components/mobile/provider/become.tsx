"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Star } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { AppBar, Avatar, BackButton, MScreen } from "@/components/mobile/kit";
import { Earnings, useProviderCta } from "@/components/site/become-provider";
import { naira } from "@/lib/data/view";
import { AVG_JOB, BENEFITS, FAQ, HOW, REQUIREMENTS, STORIES } from "@/lib/provider-pitch";
import { ApiError, LIVE, requestCode, verifyCode, type Target } from "@/lib/api/client";
import { codeSentTo, forgetCodeSent, haveCodeHint, rememberCodeSent, tooSoon } from "@/lib/api/code-step";
import { safePath } from "@/lib/safe-path";
import { useActions, useStore, useSwitchAccount } from "@/lib/store";

/** "Become a provider" — mobile PWA version. */
export function MBecomeProvider() {
  const cta = useProviderCta();
  const { state } = useStore();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <MScreen
      label="Become a provider"
      bottom={
        <>
          <Link href={cta.href} className="btn p l pbtn">{cta.label}</Link>
          {!state.providerSignedIn ? <Link href="/provider/login" className="btn g" style={{ height: 32 }}>Already a provider? Log in</Link> : null}
        </>
      }
    >
      <div style={{ position: "relative", height: 340, marginTop: "calc(-1 * max(env(safe-area-inset-top), 12px))" }}>
        <Photo src="/design/banner_cleaner.jpg" alt="An Alihome cleaner at work" className="ph" style={{ position: "absolute", inset: 0 }} sizes="480px" priority />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,rgba(11,31,58,.25) 0%,rgba(11,31,58,.15) 40%,rgba(11,31,58,.9) 100%)" }} />
        <div style={{ position: "absolute", left: 24, right: 24, top: "max(env(safe-area-inset-top), 16px)", display: "flex", alignItems: "center", gap: 12 }}>
          <BackButton fallback="/" />
          <Logo scale={1} word="#FFFFFF" accent="#9BF0E4" href={null} />
        </div>
        <div style={{ position: "absolute", left: 24, right: 24, bottom: 24, color: "#fff", display: "flex", flexDirection: "column", gap: 10 }}>
          <span className="tag t-offer" style={{ alignSelf: "flex-start" }}><Ic n="sparkles" s={12} c="#0B1F3A" />For cleaners in Lagos</span>
          <h1 style={{ font: "800 28px/34px Plus Jakarta Sans", letterSpacing: "-.025em" }}>Grow your cleaning business with Alihome</h1>
          <p style={{ font: "400 14px/20px Plus Jakarta Sans", color: "rgba(255,255,255,.82)" }}>Get requests from verified customers, quote your own price and keep 90% of every job.</p>
        </div>
      </div>
      <div className="m-body" style={{ paddingTop: 18, gap: 24 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          {[LIVE ? ["Free", "To join"] : ["214", "Providers"], ["90%", "Your share"], ["24h", "Verification"]].map(([v, l]) => (
            <div key={l} className="m-card" style={{ padding: "12px 10px", textAlign: "center" }}>
              <b style={{ display: "block", font: "800 18px/24px Plus Jakarta Sans" }}>{v}</b>
              <span className="small">{l}</span>
            </div>
          ))}
        </div>
        <section>
          <h2 className="m-sec-t" style={{ marginBottom: 12 }}>Why Alihome</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {BENEFITS.map((b) => (
              <div key={b.title} className="m-card" style={{ padding: 14, display: "flex", gap: 12 }}>
                <span className="ibox" style={{ width: 40, height: 40, borderRadius: 12 }}><Ic n={b.icon} s={18} c="#00A896" /></span>
                <div>
                  <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>{b.title}</b>
                  <p className="small" style={{ fontSize: 13, lineHeight: "18px", marginTop: 2 }}>{b.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h2 className="m-sec-t" style={{ marginBottom: 12 }}>How it works</h2>
          <div className="m-card" style={{ padding: 16 }}>
            <ol className="tline" style={{ listStyle: "none" }}>
              {HOW.map((s) => (
                <li key={s.title} className="ti d">
                  <div className="dot"><Ic n={s.icon} s={14} c="#FFFFFF" w={2} /></div>
                  <div><b>{s.title}</b><span>{s.body}</span></div>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section>
          <h2 className="m-sec-t" style={{ marginBottom: 12 }}>See what you could earn</h2>
          <Earnings compact />
          <p className="small" style={{ marginTop: 8 }}>Average quotation in Lagos: {naira(AVG_JOB)}.</p>
        </section>
        <section>
          <h2 className="m-sec-t" style={{ marginBottom: 8 }}>What you need</h2>
          <ul style={{ listStyle: "none" }} className="m-card" >
            {REQUIREMENTS.map((r) => <li key={r} className="ckl" style={{ fontSize: 13, padding: "10px 14px", alignItems: "flex-start" }}><Ic n="check" s={18} c="#00A896" w={2.2} />{r}</li>)}
          </ul>
        </section>
        {LIVE ? null : (
        <section>
          <h2 className="m-sec-t" style={{ marginBottom: 12 }}>Provider stories</h2>
          <div className="m-scroll-x" style={{ gap: 12 }}>
            {STORIES.map((s) => (
              <figure key={s.name} className="m-card" style={{ width: 280, flex: "none", padding: 16, margin: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="stars">{[0, 1, 2, 3, 4].map((i) => <Star key={i} s={13} />)}</div>
                <blockquote style={{ font: "500 13px/20px Plus Jakarta Sans", color: "#3B4A60", margin: 0 }}>“{s.quote}”</blockquote>
                <figcaption style={{ display: "flex", gap: 10, alignItems: "center", marginTop: "auto" }}>
                  <Avatar src={s.avatar} name={s.name} size={36} verified />
                  <div><b style={{ font: "700 13px/18px Plus Jakarta Sans" }}>{s.name}</b><div className="small">{s.role}</div></div>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
        )}
        <section style={{ paddingBottom: 8 }}>
          <h2 className="m-sec-t" style={{ marginBottom: 12 }}>FAQ</h2>
          <div className="m-card m-list" style={{ overflow: "hidden" }}>
            {FAQ.map((f, i) => (
              <div key={f.q}>
                <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} style={{ width: "100%", display: "flex", gap: 10, alignItems: "center", padding: "14px 16px", textAlign: "left" }}>
                  <b style={{ flex: 1, font: "600 14px/20px Plus Jakarta Sans" }}>{f.q}</b>
                  <span style={{ transform: open === i ? "rotate(180deg)" : undefined, transition: "transform .2s" }}><Ic n="chevronDown" s={16} c="#6B7A90" /></span>
                </button>
                {open === i ? <p className="small fade-in" style={{ padding: "0 16px 14px", fontSize: 13, lineHeight: "19px" }}>{f.a}</p> : null}
              </div>
            ))}
          </div>
        </section>
      </div>
    </MScreen>
  );
}

/** Provider log in: a one-time code by email or SMS. Demo mode signs in to the demo provider account. */
export function ProviderLogin({ desktop = false }: { desktop?: boolean }) {
  const { state } = useStore();
  const { providerSignIn, toast } = useActions();
  const router = useRouter();
  const params = useSearchParams();
  const asked = safePath(params.get("next"), "/provider");
  const next = asked === "/provider" || asked.startsWith("/provider/") ? asked : "/provider";
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  // Live: email first, like the customer form (SMS codes start once the SMS account is ready).
  const [mode, setMode] = useState<"email" | "phone">(LIVE ? "email" : "phone");
  const [step, setStep] = useState<"contact" | "code">("contact");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const digits = phone.replace(/\D/g, "");
  const target = (): Target => (mode === "phone" ? { phone: `0${digits}` } : { email: email.trim().toLowerCase() });
  // Live: a logged-in customer who also has a provider account on the same phone or email needs no new code.
  const toProvider = useSwitchAccount("customer");

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  useEffect(() => {
    if (state.hydrated && state.providerSignedIn) router.replace(next);
  }, [state.hydrated, state.providerSignedIn, router, next]);

  // Back from the inbox (or after a reload): straight to the code box.
  useEffect(() => {
    const sent = codeSentTo("provider");
    if (!sent) return;
    if (sent.email) setEmail(sent.email);
    else if (sent.phone) setPhone(sent.phone.replace(/^0/, "").replace(/^(\d{3})(\d{3})/, "$1 $2 "));
    setMode(sent.email ? "email" : "phone");
    setStep("code");
  }, []);

  /** Asks the API for a code. Returns false, with the reason shown, if it couldn't. */
  async function send() {
    setErr("");
    if (LIVE) {
      setBusy(true);
      try {
        await requestCode(target(), "provider");
        rememberCodeSent("provider", target());
      } catch (x) {
        if (tooSoon(x)) {
          rememberCodeSent("provider", target());
          setStep("code");
          setErr(haveCodeHint(x));
          return false;
        }
        setErr(x instanceof ApiError ? x.message : "Couldn't send the code. Try again.");
        return false;
      } finally {
        setBusy(false);
      }
    }
    setSeconds(60);
    return true;
  }

  const body = (
    <form
      noValidate
      style={{ display: "flex", flexDirection: "column", gap: 18, width: "100%" }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (step === "contact") {
          if (mode === "phone" && !/^[789][01]\d{8}$/.test(digits)) return setErr("Enter the phone number on your provider account, like 812 556 0193.");
          if (mode === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErr("Enter the email on your provider account.");
          if (!(await send())) return;
          setCode("");
          setStep("code");
          return;
        }
        if (!/^\d{6}$/.test(code)) return setErr("Enter the 6-digit code.");
        let name = state.db.provider.name;
        if (LIVE) {
          setBusy(true);
          try {
            name = (await verifyCode(target(), "provider", code)).name;
          } catch (x) {
            if (x instanceof ApiError && (x.code === "code_expired" || x.code === "code_locked")) setCode("");
            // The API answers the same for an account that doesn't exist, so it can't be used to look people up.
            return setErr(x instanceof ApiError ? x.message : "Couldn't check the code. Try again.");
          } finally {
            setBusy(false);
          }
        }
        forgetCodeSent("provider");
        providerSignIn();
        toast(`Welcome back, ${name.split(" ")[0]}`);
        router.push(next);
      }}
    >
      <div className="ibox" style={{ width: 56, height: 56, borderRadius: 18 }}><Ic n="briefcase" s={26} c="#00A896" /></div>
      <div>
        <h1 className="h2" style={{ fontSize: 26, lineHeight: "34px" }}>{step === "contact" ? "Provider log in" : "Enter your code"}</h1>
        <p className="p" style={{ marginTop: 6 }}>{step === "contact" ? "Manage requests, quotations, jobs and payouts." : `If ${mode === "phone" ? `+234 ${phone}` : email.trim()} has a provider account, a 6-digit code is on its way.`}</p>
      </div>
      {step === "contact" && toProvider.can ? (
        <div style={{ padding: 14, borderRadius: 14, background: "#E6F6F4", display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={{ font: "500 14px/20px Plus Jakarta Sans", color: "#0B1F3A" }}>You&apos;re already logged in to Alihome. Open your provider account without a new code.</span>
          <button type="button" className="btn p" disabled={toProvider.busy} aria-busy={toProvider.busy} onClick={() => void toProvider.go()}>{toProvider.busy ? "Switching…" : "Continue as provider"}</button>
        </div>
      ) : null}
      {step === "contact" ? (
        <div className="seg" role="tablist" aria-label="Log in with">
          {(LIVE ? (["email", "phone"] as const) : (["phone", "email"] as const)).map((m) => (
            <div key={m} role="tab" tabIndex={0} aria-selected={mode === m} className={mode === m ? "a" : ""} onClick={() => { setMode(m); setErr(""); }} onKeyDown={(e) => { if (e.key !== "Enter" && e.key !== " ") return; e.preventDefault(); setMode(m); setErr(""); }}>
              {m === "phone" ? "Phone number" : "Email"}
            </div>
          ))}
        </div>
      ) : null}
      {step === "contact" && mode === "email" ? (
        <div>
          <label className="lbl" htmlFor="pl-email">Email address</label>
          <div className={`inp ${err ? "err" : ""}`}>
            <Ic n="mail" s={18} c="#6B7A90" />
            <input id="pl-email" type="email" autoComplete="email" autoFocus maxLength={254} value={email} placeholder="you@example.com" onChange={(e) => { setEmail(e.target.value); setErr(""); }} />
          </div>
          <p className="small" style={{ marginTop: 8 }}>Use the email from your provider application.</p>
        </div>
      ) : step === "contact" ? (
        <div>
          <label className="lbl" htmlFor="pl-phone">Phone number</label>
          <div className={`inp ${err ? "err" : ""}`}>
            <span style={{ display: "flex", alignItems: "center", gap: 6, paddingRight: 10, borderRight: "1px solid #E6EBF1" }}>🇳🇬 +234</span>
            <input id="pl-phone" type="tel" inputMode="tel" autoComplete="tel-national" autoFocus value={phone} placeholder="812 556 0193" onChange={(e) => { const d = e.target.value.replace(/\D/g, "").replace(/^0/, "").slice(0, 10); setPhone([d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(" ")); setErr(""); }} />
          </div>
        </div>
      ) : (
        <div>
          <label className="lbl" htmlFor="pl-code">Verification code</label>
          <div className={`inp ${err ? "err" : ""}`}>
            <input id="pl-code" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} placeholder="••••••" style={{ letterSpacing: ".5em", fontWeight: 700 }} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setErr(""); }} />
          </div>
          <div className="small" style={{ marginTop: 8, display: "flex", justifyContent: "space-between", gap: 12 }}>
            {seconds > 0 ? <span>Resend code in 0:{String(seconds).padStart(2, "0")}</span> : <button type="button" disabled={busy} style={{ color: "#00A896", fontWeight: 600 }} onClick={async () => { if (await send()) { setCode(""); toast("A new code is on its way"); } }}>Resend code</button>}
            <button type="button" style={{ color: "#00A896", fontWeight: 600 }} onClick={() => { forgetCodeSent("provider"); setStep("contact"); setCode(""); setErr(""); }}>Use another {mode === "phone" ? "number" : "email"}</button>
          </div>
        </div>
      )}
      {err ? <p className="err-text" role="alert" style={{ marginTop: -8 }}>{err}</p> : null}
      <button type="submit" className="btn p l pbtn" disabled={busy} aria-busy={busy}>{busy ? "Please wait…" : step === "contact" ? "Send code" : "Log in"}</button>
      <p className="small" style={{ textAlign: "center", fontSize: 13 }}>
        New to Alihome? <Link href="/become-a-provider" style={{ color: "#00A896", fontWeight: 700 }}>Become a provider</Link>
      </p>
    </form>
  );

  if (desktop) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: "72px 0 96px" }}>
        <div className="wcard shadow" style={{ width: 480, padding: 40 }}>{body}</div>
      </div>
    );
  }
  return (
    <MScreen label="Provider log in">
      <AppBar back="/become-a-provider" />
      <div className="m-body" style={{ paddingTop: 12 }}>{body}</div>
    </MScreen>
  );
}
