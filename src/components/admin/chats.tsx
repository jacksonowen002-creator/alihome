"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useId, useRef, useState } from "react";
import { AdminHead, Who, useAdminSearch } from "@/components/admin/admin-shell";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { useChatRules, useDeskChat, useDeskChats, useDeskWarned, useDeskWarnings, type ChatPerson, type DeskChat, type DeskChatMessage, type WarnedPerson } from "@/lib/admin-desk";
import { useAdminDb, useAdminOverview } from "@/lib/admin-store";
import { flagLabel, flagSerious } from "@/lib/flag-labels";
import { fmtAgo } from "@/lib/data/view";
import { useStore } from "@/lib/store";

const WARNING = "Keep contact details and payments inside Alihome. Payments made outside are not protected, and accounts that ask for them can be suspended.";
/** Several flagged messages from one person are a pattern, not a slip. */
const REPEAT = 3;
const times = (n: number) => `${n} warning${n === 1 ? "" : "s"}`;

const Reasons = ({ list }: { list: string[] }) => <>{list.map((r) => <span key={r} className={`badge ${flagSerious(r) ? "b-red" : "b-amber"}`}>{flagLabel(r)}</span>)}</>;

function Person({ p, role, onWarn, onStatus, onHistory }: { p: ChatPerson; role: "customer" | "provider"; onWarn: () => void; onStatus: () => void; onHistory: () => void }) {
  const active = p.status === "active";
  return (
    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 10, padding: 12, borderRadius: 14, background: "#F7F9FB" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <Who name={p.name} src={p.avatarUrl ?? undefined} size={36} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: "block", font: "600 13px/18px Plus Jakarta Sans", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</b>
          <span className="small">{role === "provider" ? "Provider" : "Customer"}{active ? "" : p.status === "suspended" ? " · Suspended" : " · Blocked"}</span>
        </div>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {p.flags ? <span className={`badge ${p.flags >= REPEAT ? "b-red" : "b-amber"}`} title="Flagged messages in all their chats">{p.flags} flagged</span> : null}
        {p.warnings ? <button type="button" className={`badge ${p.warnings >= 2 ? "b-red" : "b-amber"}`} style={{ cursor: "pointer", textDecoration: "underline" }} onClick={onHistory} aria-label={`${p.name}: warned ${p.warnings} time${p.warnings === 1 ? "" : "s"}. See the warnings`}>Warned {p.warnings}×</button> : <span className="badge b-gray">Never warned</span>}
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

/** A person's warnings, newest first: when, which admin, why, and the words they were sent. */
function History({ userId, version, onChat }: { userId: string; version: number; onChat: (threadId: string) => void }) {
  const { list, failed } = useDeskWarnings(userId, version);
  if (failed) return <p className="p" role="alert">{failed}</p>;
  if (!list) return <p className="p">Loading…</p>;
  if (!list.length) return <p className="p">No warnings yet.</p>;
  return (
    <ol style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
      {list.map((w, i) => (
        <li key={w.id} style={{ padding: 12, borderRadius: 14, background: "#F7F9FB", display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <b style={{ font: "600 13px/18px Plus Jakarta Sans" }}>Warning {list.length - i}</b>
            <span className="small">{new Date(w.at).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })} · by {w.by}</span>
            {w.threadId ? <button type="button" className="small" style={{ color: "#00877A", fontWeight: 600, marginLeft: "auto", minHeight: 24 }} onClick={() => onChat(w.threadId!)}>Open the chat</button> : null}
          </span>
          {w.reasons.length ? <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}><Reasons list={w.reasons} /></span> : null}
          {w.note ? <span style={{ font: "400 13px/19px Plus Jakarta Sans", color: "#5B6B82", overflowWrap: "anywhere", whiteSpace: "normal" }}>“{w.note}”</span> : null}
        </li>
      ))}
    </ol>
  );
}

/** The admin's own list of words to flag, on top of the built-in checks. */
function WatchWords({ box, opened }: { box: React.RefObject<HTMLDialogElement | null>; /** How many times it was opened: the list is loaded again each time. */ opened: number }) {
  const { words, error, save, recheck } = useChatRules(opened);
  // Said inside the dialog: a toast would sit behind its backdrop.
  const [said, setSaid] = useState("");
  const [list, setList] = useState<string[]>([]);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const heading = useId();
  useEffect(() => {
    if (words) setList(words);
  }, [words]);
  useEffect(() => setSaid(""), [opened]);
  const add = () => {
    const w = word.trim().toLowerCase();
    if (w.length < 2) return;
    setList((l) => (l.includes(w) ? l : [...l, w].slice(0, 100)));
    setWord("");
    setSaid("");
  };
  const changed = !!words && (words.length !== list.length || words.some((w, i) => w !== list[i]));
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    await fn();
    setBusy(false);
  };
  return (
    <dialog ref={box} className="ask" style={{ width: "min(520px, calc(100vw - 32px))", maxHeight: "calc(100dvh - 32px)", overflowY: "auto" }} aria-labelledby={heading} {...{ closedby: "any" }}>
      <h1 id={heading}>Watch words</h1>
      <p style={{ marginBottom: 12 }}>A message with one of these words is flagged for you, in any language, even when it is spelled apart or with symbols (s-h-o-p, sh0p). The message is still delivered and nobody is told.</p>
      <form style={{ display: "flex", gap: 8 }} onSubmit={(e) => { e.preventDefault(); add(); }}>
        <label className="sr-only" htmlFor="ww-new">New watch word</label>
        <input id="ww-new" className="inp" style={{ flex: 1, minWidth: 0, height: 44 }} value={word} onChange={(e) => setWord(e.target.value)} maxLength={40} placeholder="A word or short phrase" autoComplete="off" autoFocus />
        <button type="submit" className="btn o" style={{ height: 44, flex: "none" }} disabled={word.trim().length < 2}>Add</button>
      </form>
      <ul aria-label="Watch words" style={{ listStyle: "none", display: "flex", flexWrap: "wrap", gap: 8, margin: "12px 0", minHeight: 32 }}>
        {list.map((w) => (
          <li key={w} className="badge b-gray" style={{ height: 32, paddingRight: 4, fontSize: 13 }}>
            {w}
            <button type="button" aria-label={`Remove ${w}`} style={{ width: 24, height: 24, display: "grid", placeItems: "center" }} onClick={() => setList((l) => l.filter((x) => x !== w))}><Ic n="close" s={12} c="#5B6B82" w={2} /></button>
          </li>
        ))}
        {words && !list.length ? <li className="small" style={{ whiteSpace: "normal" }}>No words of your own yet.</li> : null}
        {!words && !error ? <li className="small">Loading…</li> : null}
      </ul>
      <p className="small" style={{ whiteSpace: "normal", lineHeight: "19px", margin: "0 0 16px" }}>
        Always checked, without a list: phone numbers in any writing, emails, links, bank and account details, cash and other ways to pay outside Alihome, moving to another app, asking for contact details, words spelled to get past the checks, abuse and threats, and trading reviews.
      </p>
      <p role="status" style={{ margin: "0 0 12px", minHeight: 21, color: error ? "#D13438" : "#00877A", fontWeight: 600 }}>{error || said}</p>
      <div className="ask-b" style={{ flexWrap: "wrap" }}>
        <button type="button" className="btn o" disabled={busy || !words} onClick={() => void run(async () => { const r = await recheck(30); if (r) setSaid(r.flagged ? `Read ${r.checked.toLocaleString("en-NG")} older messages again: ${r.flagged} more to check.` : `Read ${r.checked.toLocaleString("en-NG")} older messages again: nothing new.`); })}>Check the last 30 days again</button>
        <button type="button" className="btn p" disabled={busy || !changed} onClick={() => void run(async () => { const saved = await save(list); if (saved) setSaid(`Saved: ${saved.length} watch word${saved.length === 1 ? "" : "s"}. New messages are checked from now; use the other button for older ones.`); })}>Save</button>
      </div>
      <form method="dialog" style={{ marginTop: 10 }}><button className="btn" style={{ width: "100%", height: 42, color: "#5B6B82" }}>Close</button></form>
    </dialog>
  );
}

type Ask = { kind: "warn" | "status"; who: "customer" | "provider"; /** Their warnings when the question was opened: the list reloads behind it. */ warnings: number };
type View = "open" | "all" | "warned";
const TAB: Record<View, string> = { open: "To check", all: "All chats", warned: "Warned" };

/** Conversations that look like a job or its money is leaving Alihome, every other conversation when needed, and who was warned. */
export function AdminChats() {
  const q = useDeferredValue(useAdminSearch().trim());
  const params = useSearchParams();
  const asked = params.get("id");
  const [view, setView] = useState<View>("open");
  const [sel, setSel] = useState<string | null>(asked);
  const [who, setWho] = useState<string | null>(null);
  const [past, setPast] = useState<ChatPerson | null>(null);
  const [version, setVersion] = useState(0);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const { chats, failed, review, setStatus } = useDeskChats(view === "open" ? "open" : "all", view === "warned" ? "" : q);
  const { people, failed: warnedFailed } = useDeskWarned(view === "warned" ? q : "");
  const { toast } = useStore();
  const db = useAdminDb();
  const ids = useAdminOverview()?.providerIds;
  const open = useAdminOverview()?.counts.flagged;
  const rules = useRef<HTMLDialogElement>(null);
  const [rulesOpened, setRulesOpened] = useState(0);
  const pastBox = useRef<HTMLDialogElement>(null);
  const pastHead = useId();
  // From an alert: the chat may already be checked, so look among all of them.
  useEffect(() => {
    if (asked) {
      setSel(asked);
      setView("all");
    }
  }, [asked]);
  const row = view === "warned" ? null : (chats?.find((c) => c.id === sel) ?? null);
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
  const start = (kind: Ask["kind"], side: Ask["who"]) => {
    setNote(kind === "warn" ? WARNING : "");
    setAsk({ kind, who: side, warnings: row?.[side].warnings ?? 0 });
  };
  const openChat = (threadId: string) => {
    pastBox.current?.close();
    setSel(threadId);
    setView("all");
  };
  const history = (p: ChatPerson) => {
    setPast(p);
    pastBox.current?.showModal();
  };
  const warned = view === "warned" ? (people?.find((p) => p.id === who) ?? null) : null;
  const item = (c: DeskChat) => (
    <button key={c.id} type="button" onClick={() => setSel(c.id)} aria-current={c.id === row?.id ? "true" : undefined} style={{ width: "100%", textAlign: "left", padding: 12, borderRadius: 12, background: c.id === row?.id ? "#E6F6F4" : undefined, display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <b style={{ font: "600 13px/18px Plus Jakarta Sans", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.customer.name} and {c.provider.name}</b>
        <span className="small" style={{ flex: "none" }}>{c.lastAt ? fmtAgo(c.lastAt) : ""}</span>
      </span>
      <span className="small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}>{c.last}</span>
      {c.flagged || c.customer.warnings || c.provider.warnings ? (
        <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {c.open ? <span className="badge b-navy">{c.open} to check</span> : c.flagged ? <span className="badge b-gray">Checked</span> : null}
          {c.customer.warnings + c.provider.warnings ? <span className="badge b-red">Warned before</span> : null}
          <Reasons list={c.reasons} />
        </span>
      ) : null}
    </button>
  );
  const personItem = (p: WarnedPerson) => (
    <button key={p.id} type="button" onClick={() => setWho(p.id)} aria-current={p.id === warned?.id ? "true" : undefined} style={{ width: "100%", textAlign: "left", padding: 12, borderRadius: 12, background: p.id === warned?.id ? "#E6F6F4" : undefined, display: "flex", gap: 10, alignItems: "center" }}>
      <Who name={p.name} src={p.avatarUrl ?? undefined} size={36} />
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
        <b style={{ font: "600 13px/18px Plus Jakarta Sans", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</b>
        <span className="small">{p.role === "provider" ? "Provider" : "Customer"}{p.status === "active" ? "" : p.status === "suspended" ? " · Suspended" : " · Blocked"} · last {fmtAgo(p.lastAt)}</span>
        <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          <span className={`badge ${p.warnings >= 2 ? "b-red" : "b-amber"}`}>{times(p.warnings)}</span>
          {p.since ? <span className="badge b-red">{p.since} flagged since</span> : null}
        </span>
      </span>
    </button>
  );

  return (
    <>
      <AdminHead title="Chat monitoring" sub="Messages that share contact or bank details, ask to pay outside Alihome, hide words from the checks, or are abusive. They are delivered; people aren't told they were flagged.">
        <button type="button" className="sbtn o" style={{ height: 40 }} onClick={() => { setRulesOpened((n) => n + 1); rules.current?.showModal(); }}><Ic n="shield" s={14} c="#0B1F3A" />Watch words</button>
        <div className="seg" style={{ padding: 3 }} role="tablist" aria-label="Conversations">
          {(["open", "all", "warned"] as const).map((k) => (
            <div key={k} role="tab" tabIndex={0} aria-selected={view === k} className={view === k ? "a" : ""} style={{ height: 34, padding: "0 14px" }} onClick={() => setView(k)} onKeyDown={(e) => e.key === "Enter" && setView(k)}>{k === "open" && open ? `${TAB[k]} (${open})` : TAB[k]}</div>
          ))}
        </div>
      </AdminHead>
      <div className="panes">
        {view === "warned" ? (
          <section className="panel shadow" style={{ width: 360, flex: "none", padding: 8 }} aria-label="People who were warned">
            {people?.map(personItem)}
            {!people?.length ? <p className="p" style={{ padding: 16 }}>{!people ? "Loading…" : warnedFailed ? "Couldn't load the list. Try again." : q ? "Nobody with that name was warned." : "Nobody has been warned yet. Warn someone from their chat and they appear here with a count."}</p> : null}
          </section>
        ) : (
          <section className="panel shadow" style={{ width: 360, flex: "none", padding: 8 }} aria-label="Conversations">
            {chats?.map(item)}
            {!chats?.length ? <p className="p" style={{ padding: 16 }}>{!chats ? "Loading…" : failed ? "Couldn't load the chats. You can still read one from its complaint or booking." : q ? "No chat with that name." : view === "open" ? "Nothing to check. Open All chats to look through the rest." : "No chats yet."}</p> : null}
          </section>
        )}
        {view === "warned" ? (
          warned ? (
            <section className="panel shadow" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }} aria-label={`Warnings for ${warned.name}`}>
              <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <Who name={warned.name} src={warned.avatarUrl ?? undefined} size={44} />
                <div style={{ flex: 1, minWidth: 160 }}>
                  <b style={{ display: "block", font: "700 16px/22px Plus Jakarta Sans" }}>{warned.name}</b>
                  <span className="small">{warned.role === "provider" ? "Provider" : "Customer"} · {warned.status === "active" ? "Active" : warned.status === "suspended" ? "Suspended" : "Blocked"}</span>
                </div>
                <Link href={warned.role === "provider" ? "/admin/providers" : "/admin/customers"} className="sbtn o">Open {warned.role === "provider" ? "Providers" : "Customers"}</Link>
                {warned.threadId ? <button type="button" className="sbtn p" onClick={() => openChat(warned.threadId!)}>Open the last chat</button> : null}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <span className={`badge ${warned.warnings >= 2 ? "b-red" : "b-amber"}`}>{times(warned.warnings)}</span>
                <span className="badge b-gray">{warned.flags} flagged message{warned.flags === 1 ? "" : "s"} in all</span>
                {warned.open ? <span className="badge b-navy">{warned.open} to check</span> : null}
                {warned.since ? <span className="badge b-red">{warned.since} flagged since the last warning</span> : <span className="badge b-teal">Nothing flagged since the last warning</span>}
              </div>
              <History userId={warned.id} version={version} onChat={openChat} />
            </section>
          ) : (
            <section className="panel shadow" style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10 }}>
              <Ic n="shield" s={28} c="#98A4B5" />
              <p className="p">Choose a person to see each warning: when, by whom, and why.</p>
            </section>
          )
        ) : row ? (
          <section className="panel shadow" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }} aria-label={`Chat between ${row.customer.name} and ${row.provider.name}`}>
            <div style={{ display: "flex", gap: 12 }}>
              <Person p={row.customer} role="customer" onWarn={() => start("warn", "customer")} onStatus={() => start("status", "customer")} onHistory={() => history(row.customer)} />
              <Person p={row.provider} role="provider" onWarn={() => start("warn", "provider")} onStatus={() => start("status", "provider")} onHistory={() => history(row.provider)} />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span className="small" style={{ flex: 1 }}>
                {row.total} messages · {row.bookings} booking{row.bookings === 1 ? "" : "s"}
                {booking ? <> · <Link href={`/admin/bookings?id=${booking.id}`} style={{ color: "#00877A", fontWeight: 600 }}>Open {booking.ref ?? booking.id}</Link></> : row.flagged ? " · They talked but never booked" : ""}
              </span>
              {row.open ? <button type="button" className="sbtn p" disabled={busy} onClick={() => void done(() => review(row.id, { outcome: "ok" }), "Marked as checked")}><Ic n="check" s={14} c="#fff" />No problem</button> : null}
            </div>
            {chat ? (
              <ul ref={end} tabIndex={0} aria-label="Messages" style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8, overflowY: "auto", flex: 1, minHeight: 160, padding: 2 }}>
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
      <WatchWords box={rules} opened={rulesOpened} />
      <dialog ref={pastBox} className="ask" style={{ width: "min(520px, calc(100vw - 32px))", maxHeight: "calc(100dvh - 32px)", overflowY: "auto" }} aria-labelledby={pastHead} onClose={() => setPast(null)} {...{ closedby: "any" }}>
        <h1 id={pastHead}>{past ? `${past.name}: ${times(past.warnings)}` : "Warnings"}</h1>
        <p style={{ marginBottom: 12 }}>Each time an admin warned this person about a chat.</p>
        {past ? <History userId={past.id} version={version} onChat={openChat} /> : null}
        <form method="dialog" style={{ marginTop: 16 }}><button className="btn o" style={{ width: "100%", height: 44 }} autoFocus>Close</button></form>
      </dialog>
      {ask && person && row ? (
        <div className="scrim fade-in" role="presentation" style={{ position: "fixed", inset: 0, background: "rgba(11,31,58,.45)", display: "grid", placeItems: "center", zIndex: 50 }} onClick={() => setAsk(null)} onKeyDown={(e) => e.key === "Escape" && setAsk(null)}>
          <form
            role="dialog" aria-modal="true" aria-labelledby="chk-h" className="wcard" style={{ width: 460, padding: 24, display: "flex", flexDirection: "column", gap: 12 }} onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const text = note.trim();
              if (ask.kind === "warn") return void done(() => review(row.id, { outcome: "warned", who: ask.who, ...(text ? { note: text } : {}) }), `${person.name} was warned (${times(ask.warnings + 1)} now)`);
              const next = person.status !== "active" ? "active" : ask.who === "provider" ? "suspended" : "blocked";
              void done(() => setStatus(person.id, next, text || undefined), next === "active" ? `${person.name} is active again` : next === "suspended" ? `${person.name} is suspended` : `${person.name} is blocked from new requests`);
            }}
          >
            <h3 id="chk-h" style={{ font: "700 18px/24px Plus Jakarta Sans" }}>{ask.kind === "warn" ? `Warn ${person.name}` : person.status !== "active" ? `Let ${person.name} back in?` : ask.who === "provider" ? `Suspend ${person.name}?` : `Block ${person.name}?`}</h3>
            <p className="small" style={{ fontSize: 13, lineHeight: "20px", whiteSpace: "normal" }}>
              {ask.kind === "warn" ? `They get this as a notification, their flagged messages here are marked as checked, and it is counted as warning ${ask.warnings + 1}.` : person.status !== "active" ? "They can use Alihome again." : ask.who === "provider" ? "They are signed out and hidden from search. Their booked jobs need your attention." : "They can't send new requests. Existing bookings continue."}
            </p>
            {ask.kind === "warn" && ask.warnings >= 2 ? <p className="small" role="note" style={{ fontSize: 13, lineHeight: "20px", whiteSpace: "normal", color: "#D13438", fontWeight: 600 }}>Already warned {ask.warnings} times. Consider {ask.who === "provider" ? "suspending" : "blocking"} the account instead.</p> : null}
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
