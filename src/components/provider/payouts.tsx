"use client";

import { useState } from "react";
import { Ic } from "@/components/design/ic";
import { AddBank, PayoutAccounts } from "@/components/provider/add-bank";
import { PageHead } from "@/components/provider/provider-shell";
import { fmtShort, naira } from "@/lib/data/view";
import { useActions, useStore, walletSummary } from "@/lib/store";

/** Desktop provider frame 04 — earnings and wallet. */
export function Payouts() {
  const { state } = useStore();
  const { withdraw, toast } = useActions();
  const p = state.db.provider;
  const [filter, setFilter] = useState<"all" | "earning" | "withdrawal">("all");
  const [amount, setAmount] = useState("");
  const [picked, setBank] = useState<string | null>(null);
  const bank = picked && p.bank.some((b) => b.id === picked) ? picked : (p.bank[0]?.id ?? "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const w = walletSummary(state.db);
  const tx = p.wallet.filter((t) => t.ref !== "OPENING" && (filter === "all" || t.kind === filter));
  const value = Number(amount.replace(/\D/g, "")) || 0;
  const commissionMonth = p.wallet.filter((t) => t.kind === "earning" && t.commission && new Date(t.at).getMonth() === new Date().getMonth()).reduce((s, t) => s + (t.commission ?? 0), 0);

  async function request(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (value < 5000) return setErr("The minimum withdrawal is ₦5,000.");
    if (value > w.available) return setErr(`You can withdraw up to ${naira(w.available)}.`);
    if (!bank) return setErr("Add a bank account first.");
    setErr("");
    setBusy(true);
    const sent = await withdraw(value, bank);
    setBusy(false);
    if (!sent) return;
    setAmount("");
    toast(`Withdrawal of ${naira(value)} sent for admin approval`);
  }

  function statement() {
    const rows = [["Date", "Transaction", "Reference", "Job amount", "Commission", "Wallet", "Status"], ...p.wallet.map((t) => [t.at.slice(0, 10), t.title, t.ref, t.gross ?? "", t.commission ?? "", t.amount, t.status])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "alihome-statement.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <PageHead title="Earnings & wallet" sub="Your 90% is released when the customer confirms, or 3 days after you mark the job done.">
        <button type="button" className="btn o " style={{ height: 44 }} onClick={statement}><Ic n="download" s={16} c="#0B1F3A" />Statement</button>
      </PageHead>
      <div style={{ display: "flex", gap: 20 }}>
        <section className="wcard" style={{ flex: 1.3, background: "linear-gradient(135deg,#00A896 0%,#0B1F3A 75%)", color: "#fff", padding: 28, position: "relative", overflow: "hidden", boxShadow: "0 16px 32px rgba(11,31,58,.18)" }} aria-label="Wallet">
          <div style={{ position: "absolute", right: -60, top: -60, width: 220, height: 220, borderRadius: "50%", background: "rgba(255,255,255,.08)" }} />
          <div style={{ font: "500 14px/20px Plus Jakarta Sans", color: "rgba(255,255,255,.75)" }}>Available balance</div>
          <div style={{ font: "800 44px/52px Plus Jakarta Sans", letterSpacing: "-.02em" }}>{state.hydrated ? naira(w.available) : "–"}</div>
          <div style={{ display: "flex", gap: 28, marginTop: 14, font: "400 13px/18px Plus Jakarta Sans", color: "rgba(255,255,255,.75)" }}>
            <div>Pending withdrawal<br /><b style={{ font: "700 16px/22px Plus Jakarta Sans", color: "#fff" }}>{naira(w.pending)}</b></div>
            <div>Held by Alihome<br /><b style={{ font: "700 16px/22px Plus Jakarta Sans", color: "#fff" }}>{naira(w.held)}</b></div>
            <div>Earned this month<br /><b style={{ font: "700 16px/22px Plus Jakarta Sans", color: "#fff" }}>{naira(w.month)}</b></div>
            <div>Commission paid<br /><b style={{ font: "700 16px/22px Plus Jakarta Sans", color: "#fff" }}>{naira(commissionMonth)}</b></div>
          </div>
        </section>
        <section className="wcard shadow" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }} aria-labelledby="how-h">
          <b id="how-h" style={{ font: "700 15px/20px Plus Jakarta Sans" }}>How your payout works</b>
          <div className="kv" style={{ fontSize: 13 }}><span>Customer pays upfront, Alihome holds it</span><b>100%</b></div>
          <div className="kv" style={{ fontSize: 13 }}><span>Alihome commission</span><b style={{ color: "#D13438" }}>10%</b></div>
          <div className="kv" style={{ fontSize: 13 }}><span>Released on confirmation or after 3 days</span><b style={{ color: "#00877A" }}>90%</b></div>
          <div style={{ height: 10, borderRadius: 5, background: "#E6F6F4", overflow: "hidden", display: "flex", marginTop: 4 }} aria-hidden="true">
            <i style={{ width: "90%", background: "#00A896" }} />
            <i style={{ width: "10%", background: "#FFB703" }} />
          </div>
          <div className="small">Withdrawals are approved by the Alihome admin, then sent to your bank.</div>
        </section>
      </div>
      <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
        <section className="wcard shadow" style={{ flex: 1, minWidth: 0 }} aria-labelledby="tx-h">
          <div className="sh" style={{ marginBottom: 12 }}>
            <h2 id="tx-h" style={{ font: "600 18px/24px Plus Jakarta Sans" }}>Transactions</h2>
            <div className="hs" role="tablist" aria-label="Filter transactions" style={{ display: "flex", gap: 8 }}>
              {(["all", "earning", "withdrawal"] as const).map((f) => (
                <button key={f} type="button" role="tab" aria-selected={filter === f} className={`fchip ${filter === f ? "a" : ""}`} style={{ height: 32 }} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "earning" ? "Earnings" : "Withdrawals"}</button>
              ))}
            </div>
          </div>
          <table className="t">
            <thead><tr><th>Transaction</th><th>Job amount</th><th>Commission</th><th>Wallet</th><th>Status</th></tr></thead>
            <tbody>
              {!tx.length ? <tr><td colSpan={5} className="small" style={{ textAlign: "center", padding: "28px 0" }}>No transactions yet. Earnings show here once customers pay for jobs.</td></tr> : null}
              {tx.slice(0, 8).map((t) => (
                <tr key={t.id}>
                  <td><b style={{ fontWeight: 600 }}>{t.title}</b><div className="small">{fmtShort(t.at)} · {t.ref}</div></td>
                  <td>{t.gross ? naira(t.gross) : "—"}</td>
                  <td style={{ color: "#D13438" }}>{t.commission ? `−${naira(t.commission)}` : "—"}</td>
                  <td><b style={t.amount > 0 ? { color: "#00877A" } : undefined}>{t.amount > 0 ? "+" : "−"}{naira(Math.abs(t.amount))}</b></td>
                  <td><span className={`badge ${t.status === "credited" ? "b-teal" : t.status === "pending" ? "b-amber" : "b-gray"}`}><i />{t.status === "credited" ? "Credited" : t.status === "pending" ? "Pending approval" : t.status === "paid" ? "Paid" : "Rejected"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <form className="wcard shadow" style={{ width: 360, flex: "none", display: "flex", flexDirection: "column", gap: 14 }} onSubmit={request} noValidate aria-labelledby="wd-h">
          <b id="wd-h" style={{ font: "700 17px/24px Plus Jakarta Sans" }}>Request withdrawal</b>
          <div>
            <label className="lbl" htmlFor="wd-amt">Amount</label>
            <div className={`inp${err ? " err" : ""}`} style={{ font: "800 20px/26px Plus Jakarta Sans" }}>
              <span style={{ color: "#6B7A90" }}>₦</span>
              <input id="wd-amt" inputMode="numeric" value={amount} placeholder={Math.max(5000, w.available).toLocaleString("en-NG")} onChange={(e) => { const n = e.target.value.replace(/\D/g, "").slice(0, 9); setAmount(n ? Number(n).toLocaleString("en-NG") : ""); setErr(""); }} />
            </div>
            {err ? <p className="err-text">{err}</p> : <div className="small" style={{ marginTop: 6 }}>Available: {naira(w.available)}</div>}
          </div>
          {!p.bank.length ? <AddBank compact /> : (
          <div>
            <label className="lbl" htmlFor="wd-bank">To bank account</label>
            <div className="inp" style={{ height: 60, position: "relative" }}>
              <div className="ibox" style={{ width: 36, height: 36, borderRadius: 10 }}><Ic n="building" s={18} c="#00A896" /></div>
              <div style={{ flex: 1, lineHeight: "18px", position: "relative" }}>
                <b style={{ fontWeight: 600 }}>{p.bank.find((b) => b.id === bank)?.name}</b>
                <div className="small">{p.name}</div>
                <select id="wd-bank" value={bank} onChange={(e) => setBank(e.target.value)} style={{ position: "absolute", inset: 0, opacity: 0 }}>{p.bank.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
              </div>
              <Ic n="chevronDown" s={16} c="#6B7A90" />
            </div>
          </div>
          )}
          <PayoutAccounts accounts={p.bank} />
          <div className="note"><Ic n="clock" s={18} c="#C98A00" /><span>Requests are reviewed by the admin before payout. You&apos;ll be notified in-app and by email.</span></div>
          <button type="submit" className="btn p l pbtn"><Ic n="upload" s={18} c="#FFFFFF" />Request withdrawal</button>
        </form>
      </div>
    </>
  );
}
