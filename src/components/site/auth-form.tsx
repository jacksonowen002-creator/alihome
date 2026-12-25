"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GoogleMark } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import { ApiError, LIVE, requestCode, verifyCode, type Target } from "@/lib/api/client";
import { codeSentTo, forgetCodeSent, haveCodeHint, rememberCodeSent, tooSoon } from "@/lib/api/code-step";
import { safePath } from "@/lib/safe-path";
import { useActions, useStore } from "@/lib/store";

type Mode = "phone" | "email";

/** Where to go after signing in: the page they came from (this site's pages only), or else their dashboard (on a phone that is the home screen). */
function safeNext(next: string | null, mobile: boolean) {
  return safePath(next, mobile ? "/" : "/bookings");
}

export function AuthForm({ mobile = false }: { mobile?: boolean }) {
  const { state } = useStore();
  const { signIn, providerSignIn, toast } = useActions();
  const W = mobile ? "100%" : 440;
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"), mobile);
  /** A provider asked for a customer account ("Use a customer account"): open that one, not the dashboard again. */
  const asCustomer = LIVE && params.get("as") === "customer";

  // Live: email first (SMS codes start once the SMS account is ready; the demo numbers work by phone).
  const [mode, setMode] = useState<Mode>(LIVE ? "email" : "phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(true);
  const [step, setStep] = useState<"details" | "code">("details");
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  /** Live: the code was right but there is no account yet, so ask for a name on the code step. */
  const [needName, setNeedName] = useState(false);
  /** Live: the code was right and this phone or email has a provider account and a customer account: ask which. */
  const [choose, setChoose] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  /** This form just opened the provider account and is taking them to the dashboard itself. */
  const opened = useRef(false);
  const chooseRef = useRef<HTMLHeadingElement>(null);
  // The question replaces the code box: move focus to it, so a screen reader reads it and the keyboard continues from there.
  useEffect(() => {
    if (choose) chooseRef.current?.focus();
  }, [choose]);

  useEffect(() => {
    if (!state.hydrated || opened.current) return;
    if (state.signedIn) router.replace(next);
    else if (LIVE && state.providerSignedIn && !asCustomer) {
      // Sent here from a customer page: say why it didn't open.
      if (params.get("next")) toast("You're logged in as a provider. To book as a customer, choose \"Use a customer account\" in your account menu.");
      router.replace("/provider");
    }
  }, [state.hydrated, state.signedIn, state.providerSignedIn, asCustomer, router, next, params, toast]);

  // Arrived from "Use a customer account": the note for the provider pages' guard has done its job.
  useEffect(() => {
    if (asCustomer) sessionStorage.removeItem("alihome:provider-logout");
  }, [asCustomer]);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  const digits = phone.replace(/\D/g, "");
  const target = (): Target => (mode === "phone" ? { phone: `0${digits}` } : { email: email.trim() });

  // Back from the inbox (or after a reload): straight to the code box.
  useEffect(() => {
    const sent = codeSentTo("customer");
    if (!sent) return;
    if (sent.email) setEmail(sent.email);
    else if (sent.phone) setPhone(sent.phone.replace(/^0/, "").replace(/^(\d{3})(\d{3})/, "$1 $2 "));
    setMode(sent.email ? "email" : "phone");
    setStep("code");
  }, []);

  /** Live: asks the API to send a code. Returns false (with the reason shown) if it couldn't. */
  async function send() {
    if (!LIVE) return true;
    setBusy(true);
    try {
      await requestCode(target(), "customer");
      rememberCodeSent("customer", target());
      return true;
    } catch (e) {
      if (step === "details" && tooSoon(e)) {
        rememberCodeSent("customer", target());
        setStep("code");
        setErrors({ code: haveCodeHint(e) });
        return false;
      }
      setErrors({ contact: e instanceof ApiError ? e.message : "Couldn't send the code. Try again." });
      return false;
    } finally {
      setBusy(false);
    }
  }

  /**
   * Live: checks the code. One log in for everyone: a provider's phone or email opens the provider dashboard, a
   * customer's the customer account, and someone with both is asked which (the same code then works for the answer).
   * A new account needs a name first.
   */
  async function verify(account: "any" | "customer" | "provider" = asCustomer ? "customer" : "any") {
    setBusy(true);
    try {
      const user = await verifyCode(target(), "customer", code, name.trim() || undefined, account);
      if (user.role !== "provider") return finish({ name: user.name });
      forgetCodeSent("customer");
      opened.current = true;
      providerSignIn();
      toast(`Welcome back, ${user.name.split(" ")[0]}`);
      const back = safePath(params.get("next"), "/provider");
      router.push(back.startsWith("/provider") ? back : "/provider");
    } catch (e) {
      if (e instanceof ApiError && e.code === "choose_account") {
        setChoose(true);
        setErrors({});
      } else if (e instanceof ApiError && e.code === "name_required") {
        setChoose(false);
        setNeedName(true);
        setErrors({ name: "Welcome! Tell us your name to create your account." });
      } else {
        setChoose(false);
        // An expired or locked code can't work any more: clear it so the next step is Resend.
        if (e instanceof ApiError && (e.code === "code_expired" || e.code === "code_locked")) setCode("");
        setErrors({ code: e instanceof ApiError ? (e.fields.name ?? e.message) : "Couldn't check the code. Try again." });
      }
    } finally {
      setBusy(false);
    }
  }

  function validate() {
    const e: Record<string, string> = {};
    if (mode === "phone" && !/^[789][01]\d{8}$/.test(digits)) e.contact = "Enter a valid Nigerian mobile number, like 803 412 7790.";
    if (mode === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.contact = "Enter a valid email address.";
    if (name.trim() && name.trim().length < 2) e.name = "Enter your full name.";
    if (!agree) e.agree = "Please accept the Terms and Privacy Policy to continue.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function finish(user: { name?: string; phone?: string; email?: string } = { name: name.trim() || undefined, phone: digits ? `+234 ${phone}` : undefined, email: email.trim() || undefined }) {
    forgetCodeSent("customer");
    signIn(user);
    toast(`Welcome${user.name ? `, ${user.name.split(" ")[0]}` : " back"}`);
    router.push(next);
  }

  if (step === "code" && choose) {
    const contact = mode === "phone" ? `+234 ${phone}` : email;
    return (
      <div style={{ width: W, display: "flex", flexDirection: "column", gap: 22 }}>
        <div>
          <h1 className="wh2" style={{ outline: "none", ...(mobile ? { fontSize: 26, lineHeight: "34px" } : { fontSize: 32, lineHeight: "40px" }) }} tabIndex={-1} ref={chooseRef}>Which account?</h1>
          <p className="p" style={{ marginTop: 8, fontSize: 15 }}>
            <b style={{ color: "#0B1F3A" }}>{contact}</b> has a provider account and a customer account. They are separate: choose the one to open.
          </p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <button type="button" className="acct" disabled={busy} onClick={() => void verify("provider")}>
            <span className="ibox" aria-hidden="true"><Ic n="briefcase" s={22} c="#00A896" /></span>
            <span>
              <b>Provider dashboard</b>
              <span className="small">Your services, requests, jobs and payouts</span>
            </span>
            <Ic n="arrowRight" s={18} c="#6B7A90" />
          </button>
          <button type="button" className="acct" disabled={busy} onClick={() => void verify("customer")}>
            <span className="ibox" aria-hidden="true"><Ic n="home" s={22} c="#00A896" /></span>
            <span>
              <b>Customer account</b>
              <span className="small">Book services and follow your bookings</span>
            </span>
            <Ic n="arrowRight" s={18} c="#6B7A90" />
          </button>
        </div>
        <p className="small" role="status" style={{ minHeight: 20 }}>{busy ? "Opening your account…" : ""}</p>
        <button type="button" className="btn g" style={{ alignSelf: "flex-start", padding: 0, height: 24 }} onClick={() => { forgetCodeSent("customer"); setErrors({}); setCode(""); setChoose(false); setStep("details"); }}>
          <Ic n="arrowLeft" s={18} c="#00A896" />
          Use a different email or number
        </button>
      </div>
    );
  }

  if (step === "code") {
    const target = mode === "phone" ? `+234 ${phone}` : email;
    return (
      <form
        style={{ width: W, display: "flex", flexDirection: "column", gap: 22 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!/^\d{6}$/.test(code)) {
            setErrors({ code: "Enter the 6-digit code." });
            return;
          }
          if (needName && name.trim().length < 2) {
            setErrors({ name: "Enter your full name." });
            return;
          }
          if (LIVE) return void verify();
          finish();
        }}
      >
        <button type="button" className="btn g" style={{ alignSelf: "flex-start", padding: 0, height: 24 }} onClick={() => { forgetCodeSent("customer"); setErrors({}); setCode(""); setChoose(false); setStep("details"); }}>
          <Ic n="arrowLeft" s={18} c="#00A896" />
          Back
        </button>
        <div>
          <h1 className="wh2" style={{ fontSize: 32, lineHeight: "40px" }}>Enter your code</h1>
          <p className="p" style={{ marginTop: 8, fontSize: 15 }}>
            We sent a 6-digit code to <b style={{ color: "#0B1F3A" }}>{target}</b>.
          </p>
        </div>
        <div>
          <label className="lbl" htmlFor="otp">Verification code</label>
          <div className={`inp${errors.code ? " err" : ""}`}>
            <input
              ref={codeRef}
              id="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              autoFocus
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="••••••"
              style={{ letterSpacing: ".5em", font: "700 18px/24px Plus Jakarta Sans" }}
              aria-invalid={Boolean(errors.code)}
              aria-describedby={errors.code ? "otp-err" : undefined}
            />
          </div>
          {errors.code ? <p id="otp-err" className="err-text">{errors.code}</p> : null}
          {needName ? (
            <div style={{ marginTop: 16 }}>
              <label className="lbl" htmlFor="newname">Full name</label>
              <div className={`inp${errors.name ? " err" : ""}`}>
                <input id="newname" autoComplete="name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ada Okafor" />
              </div>
              {errors.name ? <p className="err-text">{errors.name}</p> : null}
            </div>
          ) : null}
          <p className="small" style={{ marginTop: 8 }}>
            {seconds > 0 ? (
              <>Resend code in 0:{String(seconds).padStart(2, "0")}</>
            ) : (
              <button type="button" style={{ color: "#00A896", fontWeight: 600 }} onClick={async () => { if (!(await send())) return setErrors((x) => ({ ...x, code: "Couldn't send a new code. Wait a minute and try again." })); setSeconds(60); toast("A new code is on its way"); }}>
                Resend code
              </button>
            )}
          </p>
        </div>
        <button type="submit" className="btn p l pbtn" disabled={busy} aria-busy={busy}>
          <Ic n="check" s={18} c="#FFFFFF" />
          {busy ? "Checking…" : "Verify and continue"}
        </button>
      </form>
    );
  }

  return (
    <form
      noValidate
      style={{ width: W, display: "flex", flexDirection: "column", gap: mobile ? 18 : 22 }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!validate() || !(await send())) return;
        setStep("code");
        setSeconds(LIVE ? 60 : 30);
        setCode("");
        setNeedName(false);
        setChoose(false);
        setErrors({});
      }}
    >
      <div>
        <h1 className="wh2" style={mobile ? { fontSize: 26, lineHeight: "34px" } : { fontSize: 32, lineHeight: "40px" }}>
          {asCustomer ? "Use a customer account" : params.get("mode") === "signup" ? "Create your Alihome account" : "Welcome to Alihome"}
        </h1>
        <p className="p" style={{ marginTop: 8, fontSize: 15 }}>
          {asCustomer ? "Log in or create a customer account to book services. It is separate from your provider account." : LIVE ? "Log in or create an account. Providers log in here too: we open the right dashboard." : "Log in or create an account to request services."}
        </p>
      </div>
      <div className="seg" role="tablist" aria-label="Sign in with">
        {(LIVE ? (["email", "phone"] as const) : (["phone", "email"] as const)).map((m) => (
          <div
            key={m}
            role="tab"
            tabIndex={0}
            aria-selected={mode === m}
            className={mode === m ? "a" : ""}
            onClick={() => { setMode(m); setErrors({}); }}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setMode(m))}
          >
            {m === "phone" ? "Phone number" : "Email"}
          </div>
        ))}
      </div>
      <div>
        <label className="lbl" htmlFor="contact">{mode === "phone" ? "Phone number" : "Email address"}</label>
        <div className={`inp${errors.contact ? " err" : ""}`}>
          {mode === "phone" ? (
            <span style={{ display: "flex", alignItems: "center", gap: 6, paddingRight: 10, borderRight: "1px solid #E6EBF1" }} aria-label="Nigeria, +234">
              🇳🇬 +234
              <Ic n="chevronDown" s={14} c="#6B7A90" />
            </span>
          ) : (
            <Ic n="mail" s={18} c="#6B7A90" />
          )}
          {mode === "phone" ? (
            <input
              id="contact"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              autoFocus
              value={phone}
              onChange={(e) => {
                const d = e.target.value.replace(/\D/g, "").replace(/^0/, "").slice(0, 10);
                setPhone([d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(" "));
              }}
              placeholder="803 412 7790"
              aria-invalid={Boolean(errors.contact)}
              aria-describedby="contact-help"
            />
          ) : (
            <input
              id="contact"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              aria-invalid={Boolean(errors.contact)}
              aria-describedby="contact-help"
            />
          )}
        </div>
        {errors.contact ? (
          <p id="contact-help" className="err-text">{errors.contact}</p>
        ) : (
          <p id="contact-help" className="small" style={{ marginTop: 8 }}>
            {mode === "phone" ? (LIVE ? "SMS codes start soon. For now please use Email (demo numbers still work here)." : "We'll send a 6-digit code by SMS to verify your number.") : "We'll email you a 6-digit code to verify your address."}
          </p>
        )}
      </div>
      <div>
        <label className="lbl" htmlFor="fullname">
          Full name <span style={{ color: "#98A4B5", fontWeight: 400 }}>(new accounts)</span>
        </label>
        <div className={`inp${errors.name ? " err" : ""}`}>
          <input id="fullname" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ada Okafor" />
        </div>
        {errors.name ? <p className="err-text">{errors.name}</p> : null}
      </div>
      <div>
        <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
          <input type="checkbox" className="sr-only" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span className={`cbox${agree ? " a" : ""}`} aria-hidden="true">
            {agree ? <Ic n="check" s={14} c="#FFFFFF" w={2.4} /> : null}
          </span>
          <span className="small" style={{ fontSize: 13 }}>
            I agree to Alihome&apos;s <a href="/terms" target="_blank" style={{ color: "#00877A", fontWeight: 700 }}>Terms</a> and <a href="/privacy" target="_blank" style={{ color: "#00877A", fontWeight: 700 }}>Privacy Policy</a>
          </span>
        </label>
        {errors.agree ? <p className="err-text">{errors.agree}</p> : null}
      </div>
      <button type="submit" className="btn p l pbtn" disabled={busy} aria-busy={busy}>
        <Ic n="arrowRight" s={18} c="#FFFFFF" />
        {busy ? "Sending code…" : "Continue"}
      </button>
      {/* Live: shown once Google sign-in is connected */}
      {LIVE ? null : <>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }} className="small">
        <div className="hr" style={{ flex: 1 }} />
        or continue with
        <div className="hr" style={{ flex: 1 }} />
      </div>
      <div style={{ display: "flex", gap: 12 }}>
        <button type="button" className="btn o l " style={{ flex: 1 }} onClick={() => finish({ name: "Ada Okafor", phone: "+234 803 412 7790", email: "ada.okafor@gmail.com" })}>
          <GoogleMark />
          Google
        </button>
        <button type="button" className="btn o l " style={{ flex: 1 }} onClick={() => { setMode("email"); setErrors({}); }}>
          <Ic n="mail" s={18} c="#0B1F3A" />
          Email
        </button>
      </div>
      </>}
      <p className="small" style={{ textAlign: "center", fontSize: 13 }}>
        {asCustomer ? "Changed your mind? " : LIVE ? "Not a provider yet? " : "Are you a cleaner? "}
        <Link href={asCustomer ? "/provider/login" : "/become-a-provider"} style={{ color: "#00A896", fontWeight: 700 }}>
          {asCustomer ? "Back to the provider log in" : "Join as a provider"}
        </Link>
      </p>
    </form>
  );
}
