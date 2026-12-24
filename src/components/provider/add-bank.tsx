"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Ic } from "@/components/design/ic";
import { ApiError, LIVE, api } from "@/lib/api/client";
import { syncLive, useActions } from "@/lib/store";

type Bank = { name: string; code: string };

/**
 * Adds a payout account. The account holder's name comes from the bank (through the payment provider), so a typo can't
 * send money to someone else. Until payments are connected the API answers "not switched on", shown here.
 */
export function AddBank({ compact = false, have, onAdded }: { compact?: boolean; /** How many accounts are saved already, when this adds a further one. */ have?: number; onAdded?: () => void }) {
  const another = have !== undefined;
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [off, setOff] = useState("");
  const [code, setCode] = useState("");
  const [account, setAccount] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!LIVE) return;
    api<{ banks: Bank[] }>("provider", "GET", "/v1/payments/banks")
      .then((r) => setBanks(r.banks))
      .catch((e) => setOff(e instanceof ApiError && e.status === 503 ? "Adding a bank account opens once payments are connected." : "Couldn't load the bank list. Refresh to try again."));
  }, []);

  async function save() {
    if (!code) return setErr("Choose your bank.");
    if (!/^\d{10}$/.test(account)) return setErr("Enter your 10-digit account number.");
    setBusy(true);
    setErr("");
    try {
      const r = await api<{ accounts: unknown[] }>("provider", "POST", "/v1/provider/banks", { bankCode: code, accountNumber: account });
      // The server keeps one copy of an account, so the same list back means it was there already.
      if (have !== undefined && r.accounts.length <= have) return setErr("You've already added this account.");
      setAccount("");
      setCode("");
      syncLive();
      onAdded?.();
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : "Couldn't add the account. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="group" style={{ display: "flex", flexDirection: "column", gap: compact ? 10 : 12 }} aria-label="Add a bank account">
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <div className="ibox" style={{ width: 36, height: 36, borderRadius: 10 }}><Ic n="building" s={18} c="#00A896" /></div>
        <div>
          <b style={{ fontWeight: 600 }}>{another ? "Add another account" : "Add a payout account"}</b>
          <div className="small">{another ? "You choose the account each time you withdraw." : "Withdrawals are sent to this account."}</div>
        </div>
      </div>
      {off ? (
        <div className="note"><Ic n="clock" s={18} c="#C98A00" /><span>{off}</span></div>
      ) : (
        <>
          <div className="inp">
            <select aria-label="Bank" value={code} onChange={(e) => { setCode(e.target.value); setErr(""); }} disabled={!banks} style={{ width: "100%", border: 0, background: "transparent", font: "inherit" }}>
              <option value="">{banks ? "Choose your bank" : "Loading banks…"}</option>
              {banks?.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
            </select>
          </div>
          <div className={`inp${err ? " err" : ""}`}>
            <input aria-label="Account number" onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void save())} inputMode="numeric" maxLength={10} value={account} placeholder="Account number (10 digits)" onChange={(e) => { setAccount(e.target.value.replace(/\D/g, "").slice(0, 10)); setErr(""); }} />
          </div>
          {err ? <p className="err-text" style={{ margin: 0 }}>{err}</p> : null}
          <button type="button" className="btn o" onClick={() => void save()} disabled={busy || !banks} aria-busy={busy}>{busy ? "Checking with the bank…" : "Add account"}</button>
        </>
      )}
    </div>
  );
}

/** The most payout accounts a provider can keep (the API refuses a fourth). */
const MAX_ACCOUNTS = 3;

/**
 * The provider's payout accounts, under the withdrawal form: add another (up to three) or remove one.
 * Removing asks first; the API refuses while a withdrawal to that account is still being processed.
 */
export function PayoutAccounts({ accounts }: { accounts: { id: string; name: string; holder: string }[] }) {
  const { toast } = useActions();
  const box = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useId();
  if (!LIVE || !accounts.length) return null;

  const remove = async () => {
    if (!target || busy) return;
    setBusy(true);
    try {
      await api("provider", "DELETE", `/v1/provider/banks/${target.id}`);
      // Closed first either way: a message would be hidden behind an open dialog.
      box.current?.close();
      toast(`${target.name} removed`);
      syncLive();
    } catch (x) {
      box.current?.close();
      toast(x instanceof ApiError ? x.message : "Couldn't remove the account. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="accts">
      <summary>Payout accounts ({accounts.length} of {MAX_ACCOUNTS})</summary>
      <ul>
        {accounts.map((a) => (
          <li key={a.id}>
            <div><b>{a.name}</b><span>{a.holder}</span></div>
            <button type="button" aria-label={`Remove ${a.name}`} onClick={() => { setTarget(a); box.current?.showModal(); keep.current?.focus(); }}>Remove</button>
          </li>
        ))}
      </ul>
      {accounts.length >= MAX_ACCOUNTS ? <p className="small">You can keep up to {MAX_ACCOUNTS} accounts. Remove one to add another.</p> : <AddBank compact have={accounts.length} onAdded={() => toast("Account added")} />}
      <dialog ref={box} className="ask" aria-labelledby={heading}>
        <h1 id={heading}>Remove this account?</h1>
        <p>{target?.name} will no longer be offered for withdrawals. You can add it again later.</p>
        <div className="ask-b">
          <button ref={keep} type="button" className="btn o" disabled={busy} onClick={() => box.current?.close()}>Keep account</button>
          <button type="button" className="btn" style={{ background: "#D13438", color: "#fff" }} disabled={busy} aria-busy={busy || undefined} onClick={() => void remove()}>Yes, remove</button>
        </div>
      </dialog>
    </details>
  );
}
