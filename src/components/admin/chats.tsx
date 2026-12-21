"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { AdminHead, Who, useAdminSearch } from "@/components/admin/admin-shell";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { useDeskChat, useDeskChats, type ChatPerson, type DeskChat, type DeskChatMessage } from "@/lib/admin-desk";
import { useAdminDb, useAdminOverview } from "@/lib/admin-store";
import { fmtAgo } from "@/lib/data/view";
import { useStore } from "@/lib/store";

const REASON: Record<string, string> = { phone: "Phone number", email: "Email", bank: "Bank account", pay_outside: "Paying outside Alihome", other_app: "Another app", link: "Link", contact: "Contact details" };
const WARNING = "Keep contact details and payments inside Alihome. Payments made outside are not protected, and accounts that ask for them can be suspended.";
/** Several flagged messages from one person are a pattern, not a slip. */
const REPEAT = 3;

const Reasons = ({ list }: { list: string[] }) => <>{list.map((r) => <span key={r} className={`badge ${r === "bank" || r === "pay_outside" ? "b-red" : "b-amber"}`}>{REASON[r] ?? r}</span>)}</>;

function Person({ p, role, onWarn, onStatus }: { p: ChatPerson; role: "customer" | "provider"; onWarn: () => void; onStatus: () => void }) {
  const active = p.status === "active";
  return (
    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 10, padding: 12, borderRadius: 14, background: "#F7F9FB" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <Who name={p.name} src={p.avatarUrl ?? undefined} size={36} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: "block", font: "600 13px/18px Plus Jakarta Sans", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</b>
          <span className="small">{role === "provider" ? "Provider" : "Customer"}{active ? "" : p.status === "suspended" ? " · Suspended" : " · Blocked"}</span>
        </div>
        {p.flags ? <span className={`badge ${p.flags >= REPEAT ? "b-red" : "b-amber"}`} title="Flagged messages in all their chats">{p.flags} flagged</span> : null}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="sbtn o" onClick={onWarn}>Warn</button>
        <button type="button" className={`sbtn ${active ? "d" : "s"}`} onClick={onStatus}>{active ? (role === "provider" ? "Suspend" : "Block") : role === "provider" ? "Reactivate" : "Unblock"}</button>
      </div>
    </div>
  );
}

function Bubble({ m, name }: { m: DeskChatMessage; name: string }) {
  const right = m.from === "provider";
  return (
    <li style={{ maxWidth: "78%", alignSelf: right ? "flex-end" : "flex-start", background: m.flag ? "#FFF4D6" : right ? "#E6F6F4" : "#F4F7FA", boxShadow: m.flag ? "inset 0 0 0 1px #F0C24B" : undefined, borderRadius: 14, padding: "10px 14px", display: "flex", flexDirection: "column", gap: 4 }}>
      <span className="small"><b>{name}</b> · {fmtAgo(m.at)}</span>
      {m.kind === "image" && m.src ? <a href={m.src} target="_blank" rel="noreferrer" style={{ position: "relative", width: 180, height: 130, borderRadius: 10, overflow: "hidden" }}><Photo src={m.src} alt={`Photo from ${name}`} sizes="180px" style={{ width: 180, height: 130, objectFit: "cover" }} /></a> : null}
      {m.kind === "quote" ? <span style={{ font: "600 14px/20px Plus Jakarta Sans" }}>Official quotation</span> : m.text ? <span style={{ font: "400 14px/20px Plus Jakarta Sans", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.text}</span> : null}
      {m.flag ? (
        <span style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <Reasons list={m.flag.reasons} />
          {m.flag.outcome ? <span className="small">{m.flag.outcome === "ok" ? "Checked: no problem" : "Checked: warned"}</span> : null}
        </span>
      ) : null}
    </li>
  );
}

type Ask = { kind: "warn" | "status"; who: "customer" | "provider" };

/** Conversations that look like a job or its money is leaving Alihome, and every other conversation when needed. */
export function AdminChats() {
  const q = useDeferredValue(useAdminSearch().trim());
  const params = useSearchParams();
  const asked = params.get("id");
  const [view, setView] = useState<"open" | "all">("open");
  const [sel, setSel] = useState<string | null>(asked);
  const [version, setVersion] = useState(0);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const { chats, failed, review, setStatus } = useDeskChats(view, q);
  const { toast } = useStore();
  const db = useAdminDb();
  const ids = useAdminOverview()?.providerIds;
  const open = useAdminOverview()?.counts.flagged;
  // From an alert: the chat may already be checked, so look among all of them.
  useEffect(() => {
    if (asked) {
      setSel(asked);
      setView("all");
    }
  }, [asked]);
  const row = chats?.find((c) => c.id === sel) ?? null;
  const last = row?.lastAt;
  const chat = useDeskChat(row?.id ?? null, `${version}:${last}`);
  const end = useRef<HTMLUListElement>(null);
  const shown = chat?.id;
  useEffect(() => {
    if (!end.current) return;
    const flagged = end.current.querySelector<HTMLElement>("[data-open-flag]");
    end.current.scrollTop = flagged ? flagged.offsetTop - end.current.offsetTop - 40 : end.current.scrollHeight;
  }, [shown]);

  const done = async (fn: () => Promise<boolean>, said: string) => {
    setBusy(true);
    const ok = await fn();
    setBusy(false);
    if (!ok) return;
    setAsk(null);
    setNote("");
    setVersion((v) => v + 1);
    toast(said);
  };
  const person = ask && row ? row[ask.who] : null;
  const booking = row ? db.bookings.find((b) => b.customerId === row.customer.id && b.providerId === (ids?.[row.provider.id] ?? row.provider.id)) : undefined;
  const start = (kind: Ask["kind"], who: Ask["who"]) => {
    setNote(kind === "warn" ? WARNING : "");
    setAsk({ kind, who });
  };
  const item = (c: DeskChat) => (
    <button key={c.id} type="button" onClick={() => setSel(c.id)} aria-current={c.id === row?.id ? "true" : undefined} style={{ width: "100%", textAlign: "left", padding: 12, borderRadius: 12, background: c.id === row?.id ? "#E6F6F4" : undefined, display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <b style={{ font: "600 13px/18px Plus Jakarta Sans", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.customer.name} and {c.provider.name}</b>
        <span className="small" style={{ flex: "none" }}>{c.lastAt ? fmtAgo(c.lastAt) : ""}</span>
      </span>
      <span className="small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}>{c.last}</span>
      {c.flagged ? <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{c.open ? <span className="badge b-navy">{c.open} to check</span> : <span className="badge b-gray">Checked</span>}<Reasons list={c.reasons} /></span> : null}
    </button>
  );

  return (
    <>
      <AdminHead title="Chat monitoring" sub="Messages that share contact or bank details, or ask to pay outside Alihome. They are delivered; people aren't told they were flagged.">
        <div className="seg" style={{ padding: 3 }} role="tablist" aria-label="Conversations">
          {(["open", "all"] as const).map((k) => (
            <div key={k} role="tab" tabIndex={0} aria-selected={view === k} className={view === k ? "a" : ""} style={{ height: 34, padding: "0 14px" }} onClick={() => setView(k)} onKeyDown={(e) => e.key === "Enter" && setView(k)}>{k === "open" ? `To check${open ? ` (${open})` : ""}` : "All chats"}</div>
          ))}
        </div>
      </AdminHead>
      <div style={{ display: "flex", gap: 16, alignItems: "stretch", flex: 1, minHeight: 420 }}>
        <section className="panel shadow" style={{ width: 360, flex: "none", padding: 8, overflowY: "auto", maxHeight: 720 }} aria-label="Conversations">
          {chats?.map(item)}
          {!chats?.length ? <p className="p" style={{ padding: 16 }}>{!chats ? "Loading…" : failed ? "Couldn't load the chats. You can still read one from its complaint or booking." : q ? "No chat with that name." : view === "open" ? "Nothing to check. Open All chats to look through the rest." : "No chats yet."}</p> : null}
        </section>
        {row ? (
          <section className="panel shadow" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }} aria-label={`Chat between ${row.customer.name} and ${row.provider.name}`}>
            <div style={{ display: "flex", gap: 12 }}>
              <Person p={row.customer} role="customer" onWarn={() => start("warn", "customer")} onStatus={() => start("status", "customer")} />
              <Person p={row.provider} role="provider" onWarn={() => start("warn", "provider")} onStatus={() => start("status", "provider")} />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span className="small" style={{ flex: 1 }}>
                {row.total} messages · {row.bookings} booking{row.bookings === 1 ? "" : "s"}
                {booking ? <> · <Link href={`/admin/bookings?id=${booking.id}`} style={{ color: "#00877A", fontWeight: 600 }}>Open {booking.ref ?? booking.id}</Link></> : row.flagged ? " · They talked but never booked" : ""}
              </span>
              {row.open ? <button type="button" className="sbtn p" disabled={busy} onClick={() => void done(() => review(row.id, { outcome: "ok" }), "Marked as checked")}><Ic n="check" s={14} c="#fff" />No problem</button> : null}
            </div>
            {chat ? (
              <ul ref={end} tabIndex={0} aria-label="Messages" style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8, overflowY: "auto", maxHeight: 520, padding: 2 }}>
                {chat.messages.map((m) => <div key={m.id} data-open-flag={m.flag && !m.flag.reviewedAt ? "" : undefined} style={{ display: "flex", flexDirection: "column" }}><Bubble m={m} name={m.from === "customer" ? row.customer.name : row.provider.name} /></div>)}
              </ul>
            ) : <p className="p">Loading…</p>}
          </section>
        ) : (
          <section className="panel shadow" style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10 }}>
            <Ic n="chat" s={28} c="#98A4B5" />
            <p className="p">Choose a chat to read it. Each chat you open is written to the activity log.</p>
          </section>
        )}
      </div>
      {ask && person && row ? (
        <div className="scrim fade-in" role="presentation" style={{ position: "fixed", inset: 0, background: "rgba(11,31,58,.45)", display: "grid", placeItems: "center", zIndex: 50 }} onClick={() => setAsk(null)} onKeyDown={(e) => e.key === "Escape" && setAsk(null)}>
          <form
            role="dialog" aria-modal="true" aria-labelledby="chk-h" className="wcard" style={{ width: 460, padding: 24, display: "flex", flexDirection: "column", gap: 12 }} onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const text = note.trim();
              if (ask.kind === "warn") return void done(() => review(row.id, { outcome: "warned", who: ask.who, ...(text ? { note: text } : {}) }), `${person.name} was warned`);
              const next = person.status !== "active" ? "active" : ask.who === "provider" ? "suspended" : "blocked";
              void done(() => setStatus(person.id, next, text || undefined), next === "active" ? `${person.name} is active again` : next === "suspended" ? `${person.name} is suspended` : `${person.name} is blocked from new requests`);
            }}
          >
            <h3 id="chk-h" style={{ font: "700 18px/24px Plus Jakarta Sans" }}>{ask.kind === "warn" ? `Warn ${person.name}` : person.status !== "active" ? `Let ${person.name} back in?` : ask.who === "provider" ? `Suspend ${person.name}?` : `Block ${person.name}?`}</h3>
            <p className="small" style={{ fontSize: 13, lineHeight: "20px", whiteSpace: "normal" }}>
              {ask.kind === "warn" ? "They get this as a notification, and their flagged messages here are marked as checked." : person.status !== "active" ? "They can use Alihome again." : ask.who === "provider" ? "They are signed out and hidden from search. Their booked jobs need your attention." : "They can't send new requests. Existing bookings continue."}
            </p>
            {ask.kind === "warn" || person.status === "active" ? (
              <>
                <label className="lbl" htmlFor="chk-note">{ask.kind === "warn" ? "Message" : "Reason (optional)"}</label>
                <textarea id="chk-note" autoFocus className="ta" style={{ height: 110, width: "100%", resize: "none" }} value={note} onChange={(e) => setNote(e.target.value)} maxLength={250} />
              </>
            ) : null}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button type="button" className="btn o" style={{ height: 42 }} onClick={() => setAsk(null)}>Cancel</button>
              <button type="submit" className="btn p" style={{ height: 42, background: ask.kind === "status" && person.status === "active" ? "#D13438" : undefined }} disabled={busy}>{ask.kind === "warn" ? "Send warning" : person.status !== "active" ? "Reactivate" : ask.who === "provider" ? "Suspend" : "Block"}</button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
