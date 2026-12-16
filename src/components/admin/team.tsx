"use client";

import { DeviceNotifySettings } from "@/components/design/notify-settings";
import { useState } from "react";
import { AdminHead, Who, downloadCsv, matches, useAdminSearch } from "@/components/admin/admin-shell";
import { Ic } from "@/components/design/ic";
import { useAnnounce, useDeskLog, useDeskTeam } from "@/lib/admin-desk";
import { fmtAgo, fmtLong } from "@/lib/data/view";
import { useStore } from "@/lib/store";

/** Who can open this desk, and everything admins did. */
export function AdminTeam() {
  const q = useAdminSearch();
  const { team, me, add, remove } = useDeskTeam();
  const log = useDeskLog();
  const { toast } = useStore();
  const [form, setForm] = useState({ name: "", email: "" });
  const [sure, setSure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lines = (log ?? []).filter((l) => matches(q, l.text, l.by));
  return (
    <>
      <AdminHead title="Team & activity" sub="Everyone here can see all customer data and move money. Add only people you trust, and remove them when they leave.">
        <button type="button" className="sbtn o" style={{ height: 40, padding: "0 16px", fontSize: 13 }} onClick={() => downloadCsv("alihome-activity.csv", [["Date", "Admin", "Action"], ...(log ?? []).map((l) => [l.at.slice(0, 16), l.by ?? "", l.text])])}><Ic n="download" s={16} c="#0B1F3A" />Export activity</button>
      </AdminHead>
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <section className="panel shadow" style={{ width: 460, flex: "none", display: "flex", flexDirection: "column", gap: 10 }} aria-labelledby="tm-h">
          <h3 id="tm-h">Admins ({team?.length ?? 0})</h3>
          {team?.map((t) => (
            <div key={t.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 0", borderBottom: "1px solid #EEF2F6" }}>
              <Who name={t.name} size={36} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <b style={{ font: "600 13px/18px Plus Jakarta Sans" }}>{t.name}{t.id === me ? " (you)" : ""}</b>
                <div className="small" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{t.email}</div>
                <div className="small">{t.lastSeen ? `Last seen ${fmtAgo(t.lastSeen)}` : `Added ${fmtLong(t.since)}`}</div>
              </div>
              {t.id === me ? null : sure === t.id ? (
                <>
                  <button type="button" className="sbtn o" onClick={() => setSure(null)}>Keep</button>
                  <button type="button" className="sbtn d" disabled={busy} onClick={async () => { setBusy(true); const ok = await remove(t.id); setBusy(false); setSure(null); if (ok) toast(`${t.name} can't sign in any more`); }}>Remove</button>
                </>
              ) : (
                <button type="button" className="sbtn o" onClick={() => setSure(t.id)}>Remove</button>
              )}
            </div>
          ))}
          <form
            style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}
            onSubmit={async (e) => {
              e.preventDefault();
              if (form.name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return toast("Add their name and email");
              setBusy(true);
              const ok = await add({ name: form.name.trim(), email: form.email.trim().toLowerCase() });
              setBusy(false);
              if (!ok) return;
              toast(`${form.name.trim()} can sign in with a code sent to their email`);
              setForm({ name: "", email: "" });
            }}
          >
            <b style={{ font: "700 14px/20px Plus Jakarta Sans" }}>Add an admin</b>
            <label className="inp" style={{ height: 42 }}><span className="sr-only">Name</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Full name" maxLength={80} /></label>
            <label className="inp" style={{ height: 42 }}><span className="sr-only">Email</span><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@alihome.ng" maxLength={254} /></label>
            <button type="submit" className="sbtn p" style={{ height: 40 }} disabled={busy}>Add admin</button>
          </form>
          <div style={{ marginTop: 8, borderTop: "1px solid #EEF2F6", paddingTop: 8 }}><DeviceNotifySettings role="admin" /></div>
        </section>
        <section id="log" className="panel shadow" style={{ flex: 1, minWidth: 0, scrollMarginTop: 24 }} aria-labelledby="al-h">
          <h3 id="al-h" style={{ marginBottom: 10 }}>Activity log</h3>
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
            {lines.map((l, i) => <li key={i} className="kv" style={{ fontSize: 13, gap: 12 }}><span style={{ color: "#0B1F3A", overflowWrap: "anywhere" }}>{l.text}</span><span className="small" style={{ flex: "none" }}>{fmtAgo(l.at)}</span></li>)}
            {!lines.length ? <li className="p">{log ? "No activity yet." : "Loading…"}</li> : null}
          </ul>
        </section>
      </div>
    </>
  );
}

const LINKS = { customers: [["/services", "All services"], ["/quote", "Request a quote"], ["/", "Home page"]], providers: [["/provider", "Dashboard"], ["/provider/services", "My services"], ["/provider/payouts", "Wallet"]] } as const;

/** One message in everyone's notifications. */
export function AdminAnnouncements() {
  const announce = useAnnounce();
  const { toast } = useStore();
  const [to, setTo] = useState<"customers" | "providers">("customers");
  const [f, setF] = useState({ title: "", body: "", href: "/services" });
  const [check, setCheck] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <AdminHead title="Announcements" sub="Send one message to the notifications of all customers or all providers. Customers who switched offers off don't get it." />
      <form
        className="panel shadow"
        style={{ maxWidth: 640, display: "flex", flexDirection: "column", gap: 14 }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (f.title.trim().length < 3 || f.body.trim().length < 5) return toast("Add a title and a message");
          if (!check) return setCheck(true);
          setBusy(true);
          const sent = await announce({ to, title: f.title.trim(), body: f.body.trim(), href: f.href });
          setBusy(false);
          setCheck(false);
          if (sent === null) return;
          toast(`Sent to ${sent} ${sent === 1 ? "person" : "people"}`);
          setF({ ...f, title: "", body: "" });
        }}
      >
        <div className="seg" style={{ padding: 3 }} role="radiogroup" aria-label="Who gets it">
          {(["customers", "providers"] as const).map((k) => (
            <div key={k} role="radio" tabIndex={0} aria-checked={to === k} className={to === k ? "a" : ""} style={{ height: 36 }} onClick={() => { setTo(k); setCheck(false); setF({ ...f, href: LINKS[k][0][0] }); }} onKeyDown={(e) => e.key === "Enter" && setTo(k)}>All {k}</div>
          ))}
        </div>
        <div><label className="lbl" htmlFor="an-t">Title</label><div className="inp"><input id="an-t" value={f.title} onChange={(e) => { setF({ ...f, title: e.target.value }); setCheck(false); }} maxLength={80} placeholder="We now serve Ikeja" /></div></div>
        <div><label className="lbl" htmlFor="an-b">Message</label><textarea id="an-b" className="ta" style={{ height: 90, width: "100%", resize: "none", outline: "none" }} value={f.body} onChange={(e) => { setF({ ...f, body: e.target.value }); setCheck(false); }} maxLength={300} placeholder="Book a verified cleaner in Ikeja from today." /></div>
        <div><label className="lbl" htmlFor="an-h">Opens</label><div className="inp"><select id="an-h" value={f.href} onChange={(e) => setF({ ...f, href: e.target.value })}>{LINKS[to].map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select></div></div>
        {check ? <div className="note"><Ic n="info" s={18} c="#C98A00" /><span>This goes to all {to} now and can&apos;t be taken back. Press send again to confirm.</span></div> : null}
        <button type="submit" className="btn p l pbtn" disabled={busy}><Ic n="megaphone" s={18} c="#FFFFFF" />{check ? `Yes, send to all ${to}` : "Send"}</button>
      </form>
    </>
  );
}
