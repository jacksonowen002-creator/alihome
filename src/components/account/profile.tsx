"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Ic } from "@/components/design/ic";
import { Avatar } from "@/components/mobile/kit";
import { readImages } from "@/lib/files";
import type { Audience } from "@/lib/data/types";
import { useActions } from "@/lib/store";

/** The person's photo with a button to change it. */
export function ProfilePhoto({ as, src, name, size }: { as: Audience; src?: string; name: string; size: number }) {
  const { updateProfile, toast } = useActions();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function pick(files: FileList | null) {
    const [photo] = await readImages(files, 1, 480);
    if (!photo) return files?.length ? toast("That photo could not be read. Choose a JPG or PNG.") : undefined;
    setBusy(true);
    const ok = await updateProfile(as, { avatar: photo });
    setBusy(false);
    if (ok) toast("Photo updated");
  }
  return (
    <span style={{ position: "relative", flex: "none", display: "inline-flex", opacity: busy ? 0.6 : 1 }}>
      <Avatar src={src} name={name || "?"} size={size} />
      <input ref={file} type="file" accept="image/*" className="sr-only" aria-label="Choose a profile photo" onChange={(e) => { void pick(e.target.files); e.target.value = ""; }} />
      <button type="button" disabled={busy} aria-label="Change photo" onClick={() => file.current?.click()} style={{ position: "absolute", right: -4, bottom: -4, width: 30, height: 30, borderRadius: "50%", background: "#00A896", border: "2px solid #fff", display: "grid", placeItems: "center" }}>
        <Ic n="camera" s={14} c="#FFFFFF" />
      </button>
    </span>
  );
}

/** Changes the sign-in email or phone: a code goes to the new one first. */
export function ContactField({ as, kind, value, idp }: { as: Audience; kind: "email" | "phone"; value: string; idp: string }) {
  const { requestContact, verifyContact, toast } = useActions();
  const [step, setStep] = useState<"view" | "edit" | "code">("view");
  const [next, setNext] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const label = kind === "email" ? "Email" : "Phone";
  const target = kind === "email" ? { email: next.trim().toLowerCase() } : { phone: next.trim() };
  const id = `${idp}-${kind}`;

  async function go() {
    if (step === "edit") {
      const ok = kind === "email" ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.trim()) : next.replace(/\D/g, "").length >= 10;
      if (!ok) return toast(kind === "email" ? "Enter a valid email" : "Enter a valid phone number");
      setBusy(true);
      const sent = await requestContact(as, target);
      setBusy(false);
      if (sent) setStep("code");
      return;
    }
    if (!/^\d{6}$/.test(code)) return toast("Enter the 6-digit code");
    setBusy(true);
    const saved = await verifyContact(as, target, code);
    setBusy(false);
    if (!saved) return;
    toast(`${label} changed`);
    setStep("view");
  }
  const close = () => setStep("view");

  return (
    <div>
      <label className="lbl" htmlFor={id}>{step === "code" ? `Code sent to ${next.trim()}` : step === "edit" ? `New ${label.toLowerCase()}` : label}</label>
      <div style={{ display: "flex", gap: 8 }}>
        <div className="inp" style={{ flex: 1, minWidth: 0 }}>
          {step === "view" ? (
            <input id={id} readOnly value={value || "Not added"} />
          ) : step === "edit" ? (
            <input id={id} autoFocus type={kind === "email" ? "email" : "tel"} autoComplete={kind === "email" ? "email" : "tel"} value={next} onChange={(e) => setNext(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void go())} placeholder={kind === "email" ? "you@example.com" : "0801 234 5678"} maxLength={254} />
          ) : (
            <input id={id} autoFocus inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void go())} placeholder="6-digit code" />
          )}
        </div>
        {step === "view" ? (
          <button type="button" className="btn o" style={{ height: "auto" }} onClick={() => { setNext(""); setCode(""); setStep("edit"); }}>{value ? "Change" : "Add"}</button>
        ) : (
          <button type="button" className="btn p" style={{ height: "auto" }} disabled={busy} aria-busy={busy} onClick={() => void go()}>{step === "edit" ? "Send code" : "Confirm"}</button>
        )}
      </div>
      {step !== "view" ? <button type="button" className="small" style={{ marginTop: 6, fontWeight: 600 }} onClick={close}>Cancel</button> : null}
    </div>
  );
}

/** The name, saved on its own. */
export function NameField({ as, value, idp }: { as: Audience; value: string; idp: string }) {
  const { updateProfile, toast } = useActions();
  const [name, setName] = useState(value);
  const [busy, setBusy] = useState(false);
  useEffect(() => setName(value), [value]);
  const changed = name.trim() !== value;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return toast("Enter your full name");
    setBusy(true);
    const ok = await updateProfile(as, { name: name.trim() });
    setBusy(false);
    if (ok) toast("Name updated");
  }
  return (
    <form onSubmit={save}>
      <label className="lbl" htmlFor={`${idp}-name`}>Full name</label>
      <div style={{ display: "flex", gap: 8 }}>
        <div className="inp" style={{ flex: 1, minWidth: 0 }}><input id={`${idp}-name`} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></div>
        {changed ? <button type="submit" className="btn p" style={{ height: "auto" }} disabled={busy}>Save</button> : null}
      </div>
    </form>
  );
}

/** Sign out on every device, and delete the account. */
export function AccountSafety({ as }: { as: Audience }) {
  const { signOutAll, deleteAccount, toast } = useActions();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<boolean>, said: string) => {
    setBusy(true);
    const ok = await fn();
    setBusy(false);
    if (!ok) return;
    toast(said);
    router.push(as === "provider" ? "/become-a-provider" : "/");
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <p className="small" style={{ fontSize: 13 }}>You sign in with a one-time code, so there is no password to steal. Lost a phone or used a shared computer? Sign out everywhere.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button type="button" className="btn o" disabled={busy} onClick={() => void run(() => signOutAll(as), "Signed out on all devices")}><Ic n="logout" s={16} c="#0B1F3A" />Sign out on all devices</button>
        {deleting ? null : <button type="button" className="btn g" style={{ color: "#D13438" }} onClick={() => setDeleting(true)}>Delete my account</button>}
      </div>
      {deleting ? (
        <form className="card" style={{ background: "#FDF3F3", display: "flex", flexDirection: "column", gap: 10 }} onSubmit={(e) => { e.preventDefault(); if (word !== "DELETE") return toast("Type DELETE to confirm"); void run(() => deleteAccount(as), "Your account is deleted"); }}>
          <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>Delete your account?</b>
          <p className="small" style={{ fontSize: 13 }}>This can&apos;t be undone. Your name, contacts, addresses and photo are removed. Payment records stay, without your name, because the law requires them. Finish or cancel open bookings first{as === "provider" ? ", and withdraw your wallet balance" : ""}.</p>
          <label className="inp"><span className="sr-only">Type DELETE to confirm</span><input autoFocus value={word} onChange={(e) => setWord(e.target.value.toUpperCase())} placeholder="Type DELETE" maxLength={6} /></label>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn o" style={{ flex: 1 }} onClick={() => { setDeleting(false); setWord(""); }}>Keep my account</button>
            <button type="submit" className="btn d" style={{ flex: 1 }} disabled={busy || word !== "DELETE"}>Delete for good</button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
