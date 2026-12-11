"use client";

import { useEffect, useState } from "react";
import { Ic } from "@/components/design/ic";
import { ApiError, LIVE, api } from "@/lib/api/client";
import { syncLive } from "@/lib/store";

type Bank = { name: string; code: string };

/**
 * Adds a payout account. The account holder's name comes from the bank (through Paystack), so a typo can't
 * send money to someone else. Until Paystack is connected the API answers "not switched on", shown here.
 */
export function AddBank({ compact = false }: { compact?: boolean }) {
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
      .catch((e) => setOff(e instanceof ApiError && e.status === 503 ? "Adding a bank account opens once Paystack is connected (needs the Paystack keys)." : "Couldn't load the bank list. Refresh to try again."));
  }, []);

  async function save() {
    if (!code) return setErr("Choose your bank.");
    if (!/^\d{10}$/.test(account)) return setErr("Enter your 10-digit account number.");
    setBusy(true);
    setErr("");
    try {
      await api("provider", "POST", "/v1/provider/banks", { bankCode: code, accountNumber: account });
      setAccount("");
      syncLive();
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
          <b style={{ fontWeight: 600 }}>Add a payout account</b>
          <div className="small">Withdrawals are sent to this account.</div>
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
