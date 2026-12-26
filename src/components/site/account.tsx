"use client";

import { DeviceNotifySettings } from "@/components/design/notify-settings";
import { AccountSafety, ContactField, NameField, ProfilePhoto } from "@/components/account/profile";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Ic, type IconName } from "@/components/design/ic";
import { useStates } from "@/lib/live";
import type { Address } from "@/lib/data/types";
import { uid, useActions, useRequireUser, useStore, useSwitchAccount } from "@/lib/store";

const NAV: { id: string; label: string; icon: IconName }[] = [
  { id: "personal", label: "Personal info", icon: "user" },
  { id: "addresses", label: "Saved addresses", icon: "home" },
  { id: "payments", label: "Payment history", icon: "card" },
  { id: "notifications", label: "Notifications", icon: "bell" },
  { id: "help", label: "Help & complaints", icon: "flag" },
  { id: "support", label: "Contact support", icon: "chat" },
  { id: "privacy", label: "Privacy & security", icon: "lock" },
];

const CARD_SEL = "inset 0 0 0 1.5px #00A896,0 8px 24px rgba(11,31,58,.06)";

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="ckl" style={{ padding: "12px 0", borderBottom: "1px solid #EEF2F6", cursor: "pointer" }}>
      {label}
      <input type="checkbox" role="switch" className="sr-only" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span className={`sw-t ${on ? "" : "off"}`} style={{ marginLeft: "auto" }} aria-hidden="true" />
    </label>
  );
}

function AddressForm({ initial, onSave, onCancel }: { initial?: Address; onSave: (a: Address) => void; onCancel: () => void }) {
  const [label, setLabel] = useState(initial?.label ?? "");
  const [line, setLine] = useState(initial?.line ?? "");
  const [err, setErr] = useState("");
  return (
    <form
      className="card shadow"
      style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10, boxShadow: CARD_SEL }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!label.trim() || line.trim().length < 6) return setErr("Add a name and the full street address.");
        const short = line.split(",").map((x) => x.trim()).filter(Boolean).slice(-1)[0] ?? line;
        onSave({ id: initial?.id ?? uid(), label: label.trim(), line: line.trim(), short, area: initial?.area ?? "Lekki", primary: initial?.primary ?? false, icon: initial?.icon ?? "home" });
      }}
    >
      <label className="inp" style={{ height: 44 }}>
        <span className="sr-only">Address name</span>
        <input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name, e.g. Home" maxLength={40} />
      </label>
      <label className="inp" style={{ height: 44 }}>
        <span className="sr-only">Street address</span>
        <input value={line} onChange={(e) => setLine(e.target.value)} placeholder="Street, area" maxLength={120} />
      </label>
      {err ? <p className="err-text" style={{ margin: 0 }}>{err}</p> : null}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="btn o" style={{ flex: 1 }} onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn p" style={{ flex: 1 }}>Save</button>
      </div>
    </form>
  );
}

export function Account() {
  const user = useRequireUser();
  const { state } = useStore();
  const STATES = useStates();
  const { signOut, setLocation, setNotify, saveAddress, removeAddress, setDefaultAddress, toast } = useActions();
  const router = useRouter();
  const [section, setSection] = useState("personal");
  const [addrEdit, setAddrEdit] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const toProvider = useSwitchAccount("customer");

  const u = user ?? state.db.customers[0];
  const addresses = state.db.addresses;

  function go(id: string) {
    setSection(id);
    if (id === "payments") return router.push("/bookings");
    if (id === "help") return router.push("/help");
    if (id === "support") return router.push("/support");
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="wrap" style={{ paddingTop: 28, paddingBottom: 64, display: "flex", flexDirection: "column", gap: 20 }}>
      <h1 className="wh1" style={{ fontSize: 32, lineHeight: "40px" }}>Account</h1>
      <div style={{ display: "flex", gap: 28, alignItems: "flex-start" }}>
        <nav className="wcard shadow" style={{ width: 280, flex: "none", padding: 16, display: "flex", flexDirection: "column", gap: 4, position: "sticky", top: 24 }} aria-label="Account sections">
          {NAV.map((n) => (
            <button key={n.id} type="button" className={`pnav ${section === n.id ? "a" : ""}`} onClick={() => go(n.id)} aria-current={section === n.id ? "true" : undefined}>
              <Ic n={n.icon} s={18} c={section === n.id ? "#00877A" : "#6B7A90"} />
              {n.label}
            </button>
          ))}
          {toProvider.can ? (
            <button type="button" className="pnav" disabled={toProvider.busy} onClick={() => void toProvider.go()}>
              <Ic n="briefcase" s={18} c="#6B7A90" />
              {toProvider.busy ? "Switching…" : "Switch to provider"}
            </button>
          ) : null}
          <button
            type="button"
            className="pnav "
            onClick={() => {
              signOut();
              toast("You are signed out");
              router.push("/");
            }}
          >
            <Ic n="logout" s={18} c="#6B7A90" />
            Log out
          </button>
        </nav>

        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
          <section className="wcard shadow" style={{ display: "flex", gap: 20, alignItems: "center" }} aria-label="Profile">
            <ProfilePhoto as="customer" src={u.avatar} name={u.name} size={80} />
            <div style={{ flex: 1 }}>
              <h2 className="h2" style={{ fontSize: 24 }}>{u.name}</h2>
              <div className="small" style={{ fontSize: 14, marginTop: 2 }}>{[u.phone, u.email, state.location].filter(Boolean).join(" · ")}</div>
            </div>
            <Link href="/bookings" style={{ textAlign: "center", padding: "0 18px", borderLeft: "1px solid #EEF2F6" }}>
              <b style={{ font: "800 22px/28px Plus Jakarta Sans" }}>{state.db.bookings.filter((b) => b.customerId === "ada").length}</b>
              <div className="small">Bookings</div>
            </Link>
            <div style={{ textAlign: "center", padding: "0 18px", borderLeft: "1px solid #EEF2F6" }}>
              <b style={{ font: "800 22px/28px Plus Jakarta Sans" }}>{state.db.bookings.filter((b) => b.customerId === "ada" && b.review).length}</b>
              <div className="small">Reviews</div>
            </div>
            <button
              type="button"
              className="btn o"
              style={{ height: 42 }}
              onClick={() => go("personal")}
            >
              <Ic n="edit" s={16} c="#0B1F3A" />
              Edit profile
            </button>
          </section>

          <section id="addresses" style={{ scrollMarginTop: 24 }} aria-labelledby="addr-h">
            <div className="sh" style={{ marginBottom: 12 }}>
              <h2 id="addr-h" style={{ font: "600 18px/24px Plus Jakarta Sans", letterSpacing: "-.005em" }}>Saved addresses</h2>
              <button type="button" style={{ font: "600 13px/18px Plus Jakarta Sans", color: "#00A896" }} onClick={() => setAddrEdit("new")}>+ Add new address</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 16 }}>
              {addresses.map((a) =>
                addrEdit === a.id ? (
                  <AddressForm key={a.id} initial={a} onCancel={() => setAddrEdit(null)} onSave={(n) => { saveAddress(n); setAddrEdit(null); toast("Address saved"); }} />
                ) : (
                  <div key={a.id} className="card shadow" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 8, position: "relative", boxShadow: a.primary ? CARD_SEL : undefined }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        <div className="ibox" style={{ width: 36, height: 36, borderRadius: 12 }}><Ic n={a.icon} s={18} c="#00A896" /></div>
                        <b style={{ font: "700 15px/20px Plus Jakarta Sans" }}>{a.label}</b>
                      </div>
                      {a.primary ? (
                        <span className="badge b-teal">Default</span>
                      ) : (
                        <button type="button" aria-label={`More options for ${a.label}`} aria-expanded={menu === a.id} onClick={() => setMenu(menu === a.id ? null : a.id)}>
                          <Ic n="more" s={18} c="#98A4B5" />
                        </button>
                      )}
                    </div>
                    {menu === a.id ? (
                      <div className="wcard fade-in" style={{ position: "absolute", right: 12, top: 48, padding: 6, zIndex: 5, boxShadow: "0 16px 40px rgba(11,31,58,.14)" }}>
                        <button type="button" className="pnav" style={{ height: 36, color: "#D13438" }} onClick={() => { removeAddress(a.id); setMenu(null); toast("Address removed"); }}>
                          <Ic n="trash" s={16} c="#D13438" />
                          Remove
                        </button>
                      </div>
                    ) : null}
                    <div className="small" style={{ fontSize: 13 }}>{a.line}{a.id === "home" ? ", Lagos" : ""}</div>
                    <div style={{ display: "flex", gap: 16, font: "600 13px/18px Plus Jakarta Sans", color: "#00A896", marginTop: 4 }}>
                      <button type="button" onClick={() => setAddrEdit(a.id)}>Edit</button>
                      {a.primary ? null : (
                        <button type="button" style={{ color: "#6B7A90" }} onClick={() => { setDefaultAddress(a.id); toast(`${a.label} is now your default address`); }}>
                          Set as default
                        </button>
                      )}
                    </div>
                  </div>
                ),
              )}
              {addrEdit === "new" ? (
                <AddressForm onCancel={() => setAddrEdit(null)} onSave={(n) => { saveAddress({ ...n, primary: addresses.length === 0 }); setAddrEdit(null); toast("Address added"); }} />
              ) : null}
            </div>
          </section>

          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <section id="personal" className="wcard shadow" style={{ scrollMarginTop: 24 }} aria-labelledby="pi-h">
              <h2 id="pi-h" style={{ font: "700 16px/22px Plus Jakarta Sans" }}>Personal info</h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 14, marginTop: 14 }}>
                <NameField as="customer" value={u.name} idp="pi" />
                <ContactField as="customer" kind="phone" value={u.phone} idp="pi" />
                <ContactField as="customer" kind="email" value={u.email} idp="pi" />
                <div>
                  <label className="lbl" htmlFor="pi-state">State</label>
                  <div className="inp" style={{ position: "relative" }}>
                    <select
                      id="pi-state"
                      value={state.location}
                      onChange={(e) => {
                        const s = STATES.find((x) => x.name === e.target.value);
                        if (!s?.live) return toast(`${e.target.value} is coming soon`);
                        setLocation(s.name, s.areas.includes(state.area) ? state.area : s.areas[0] ?? state.area);
                      }}
                    >
                      {STATES.map((s) => <option key={s.name} value={s.name}>{s.name}{s.live ? "" : " (coming soon)"}</option>)}
                    </select>
                    <span style={{ position: "absolute", right: 16, pointerEvents: "none" }}><Ic n="chevronDown" s={16} c="#6B7A90" /></span>
                  </div>
                </div>
              </div>
            </section>
            <section id="notifications" className="wcard shadow" style={{ scrollMarginTop: 24 }} aria-labelledby="notif-h">
              <h2 id="notif-h" style={{ font: "700 16px/22px Plus Jakarta Sans" }}>Notifications</h2>
              <DeviceNotifySettings role="customer" />
              <Toggle label="Quotations and booking updates (in-app)" on={state.notify.inApp} onChange={(v) => setNotify({ ...state.notify, inApp: v })} />
              <Toggle label="Quotations and booking updates (email)" on={state.notify.email} onChange={(v) => setNotify({ ...state.notify, email: v })} />
              <Toggle label="Offers and promotions" on={state.notify.offers} onChange={(v) => setNotify({ ...state.notify, offers: v })} />
            </section>
          </div>
          <section id="privacy" className="wcard shadow" style={{ scrollMarginTop: 24, display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="pr-h">
            <h2 id="pr-h" style={{ font: "700 16px/22px Plus Jakarta Sans" }}>Privacy &amp; security</h2>
            <AccountSafety as="customer" />
          </section>
        </div>
      </div>
    </div>
  );
}
