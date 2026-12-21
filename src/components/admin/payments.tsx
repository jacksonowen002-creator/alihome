"use client";

import { PAY_DASHBOARD, PAY_NAME } from "@/lib/pay-provider";
import { useState } from "react";
import { Verified } from "@/components/design/glyphs";
import { Ic, type IconName } from "@/components/design/ic";
import { AdminHead, Who, downloadCsv, matches, useAdminSearch } from "@/components/admin/admin-shell";
import { getProvider } from "@/lib/catalog";
import { PAYMENT_STATUS, customerOf, fmtAgo, fmtShort, fmtTime, naira, netPaid, providerNet } from "@/lib/data/view";
import { useAdminActions, useAdminDb, useAdminOverview, useAdminReady } from "@/lib/admin-store";
import { LIVE } from "@/lib/mode";

type Row = { id: string; ref?: string; name: string; avatar?: string; bank: string; account?: { bank: string; number: string; holder: string }; amount: number; status: "pending" | "approved" | "paid" | "rejected"; at: string };

/** Admin payments & withdrawals (frame A04): verified payments and the payout queue. */
/** Exact below a million: "₦0.01M" says nothing about a first month's commission. */
const compact = (n: number) => (n >= 1e6 ? `₦${(n / 1e6).toFixed(2)}M` : naira(n));

export function AdminPayments() {
  const q = useAdminSearch();
  const db = useAdminDb();
  const ready = useAdminReady();
  const { settleWithdrawal, toast } = useAdminActions();
  const [tab, setTab] = useState<"queue" | "history">("queue");

  const paid = db.bookings.filter((b) => b.payment).sort((a, b) => b.payment!.at.localeCompare(a.payment!.at));
  const rows = paid.filter((b) => matches(q, b.payment!.ref, b.id, customerOf(db, b).name, getProvider(b.providerId).name));
  // Demo: months before the demo data (keeps the figures realistic). Live: real payments only.
  const histGmv = LIVE ? 0 : db.admin.history.reduce((s, h) => s + h.gmv, 0) + 5_120_000;
  const gmv = histGmv + paid.reduce((s, b) => s + netPaid(b.payment), 0);
  const released = paid.filter((b) => b.payment!.status === "released");
  const held = paid.filter((b) => b.payment!.status === "held");
  const commission = histGmv * 0.1 + released.reduce((s, b) => s + b.payment!.commission, 0);
  const toProviders = histGmv * 0.9 + released.reduce((s, b) => s + providerNet(b.payment!), 0);

  // Emeka's withdrawals live in his wallet; other providers' in the admin queue.
  const emeka: Row[] = db.provider.wallet
    .filter((t) => t.kind === "withdrawal")
    .map((t) => ({ id: t.id, name: db.provider.name, avatar: db.provider.avatar, bank: t.title.replace("To ", ""), amount: -t.amount, status: t.status === "credited" ? "paid" : (t.status as Row["status"]), at: t.at }));
  const others: Row[] = db.admin.withdrawals.map((w) => ({ id: w.id, ref: w.ref, name: w.providerName, avatar: w.avatar, bank: w.bank, account: w.account, amount: w.amount, status: w.status, at: w.at }));
  const all = [...emeka, ...others].sort((a, b) => b.at.localeCompare(a.at));
  const queue = all.filter((w) => w.status === "pending" || w.status === "approved");
  const history = all.filter((w) => w.status === "paid" || w.status === "rejected");
  const pendingTotal = queue.reduce((s, w) => s + w.amount, 0);

  const stats: { label: string; value: string; sub: string; icon: IconName; bg: string; fg: string }[] = [
    { label: "Verified payments", value: compact(gmv), sub: `Latest ${paid.length} listed below`, icon: "card", bg: "#EAF1FC", fg: "#2D6CDF" },
    { label: "Held by Alihome", value: naira(held.reduce((s, b) => s + b.payment!.amount, 0)), sub: `${held.length} job${held.length === 1 ? "" : "s"} not confirmed yet`, icon: "lock", bg: "#FFF4D6", fg: "#C98A00" },
    { label: "Commission (10%)", value: compact(commission), sub: "Kept by Alihome", icon: "trend", bg: "#FFF4D6", fg: "#C98A00" },
    { label: "Released (90%)", value: compact(toProviders), sub: "Provider wallets", icon: "wallet", bg: "#E6F6F4", fg: "#00A896" },
    { label: "Withdrawals pending", value: naira(pendingTotal), sub: `${queue.length} request${queue.length === 1 ? "" : "s"}`, icon: "clock", bg: "#FDECEC", fg: "#D13438" },
  ];

  const [rejecting, setRejecting] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const act = async (w: Row, status: "approved" | "paid" | "rejected", note?: string) => {
    if (!(await settleWithdrawal(w.id, status, note))) return;
    toast(status === "approved" ? `Approved. Send ${naira(w.amount)} to ${w.bank}, then mark it paid.` : status === "paid" ? `Marked ${naira(w.amount)} to ${w.name} as paid` : `Rejected. ${naira(w.amount)} returns to ${w.name}'s wallet.`);
  };

  return (
    <>
      <AdminHead title="Payments & withdrawals" sub="Held payments, 10% commission and provider payouts.">
        <a className="sbtn o" style={{ height: 40, padding: "0 16px", fontSize: 13 }} href={PAY_DASHBOARD} target="_blank" rel="noopener noreferrer"><Ic n="card" s={16} c="#0B1F3A" />{PAY_NAME} dashboard</a>
        <button type="button" className="sbtn o" style={{ height: 40, padding: "0 16px", fontSize: 13 }} onClick={() => downloadCsv("alihome-payments.csv", [["Reference", "Booking", "Date", "Customer", "Provider", "Method", "Amount", "Refunded", "Commission", "Provider 90%", "Status"], ...paid.map((b) => [b.payment!.ref, b.id, b.payment!.at.slice(0, 16), customerOf(db, b).name, getProvider(b.providerId).name, b.payment!.method, b.payment!.amount, b.payment!.refunded ?? 0, b.payment!.commission, providerNet(b.payment!), b.payment!.status])])}>
          <Ic n="download" s={16} c="#0B1F3A" />
          Export
        </button>
      </AdminHead>
      <RefundIssues />
      <div style={{ display: "flex", gap: 16 }}>
        {stats.map((x) => (
          <div key={x.label} className="stat shadow">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="l">{x.label}</span>
              <div className="ibox" style={{ width: 36, height: 36, borderRadius: 12, background: x.bg }}><Ic n={x.icon} s={18} c={x.fg} /></div>
            </div>
            <div className="v">{ready ? x.value : "–"}</div>
            <div className="small">{x.sub}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 16, flex: 1, minHeight: 0 }}>
        <section className="panel shadow" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="pay-h">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 id="pay-h">Payments ({PAY_NAME})</h3>
            <div className="small">Server-side verified via webhook + verify API</div>
          </div>
          <table className="tight">
            <thead><tr><th>Reference</th><th>Customer</th><th>Provider</th><th>Amount</th><th>Fee 10%</th><th>Provider</th></tr></thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id}>
                  <td>
                    <b style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}><Verified s={14} />{b.payment!.ref}</b>
                    <div className="small">{b.ref ?? b.id} · {b.payment!.method}</div>
                    <div className="small">{fmtShort(b.payment!.at)}, {fmtTime(b.payment!.at)}</div>
                  </td>
                  <td>{customerOf(db, b).name}</td>
                  <td>{getProvider(b.providerId).name}</td>
                  <td><b>{naira(b.payment!.amount)}</b><div style={{ marginTop: 4 }}><span className={`badge ${PAYMENT_STATUS[b.payment!.status].badge}`}>{b.payment!.status === "held" ? "Held" : PAYMENT_STATUS[b.payment!.status].label}</span></div>{b.payment!.refunded && b.payment!.status === "released" ? <div className="small">Refund<br />−{naira(b.payment!.refunded)}</div> : null}</td>
                  <td>{naira(b.payment!.commission)}</td>
                  <td style={{ color: "#00877A", fontWeight: 600 }}>{naira(providerNet(b.payment!))}</td>
                </tr>
              ))}
              {rows.length === 0 ? <tr><td colSpan={6} className="p">No payments match.</td></tr> : null}
            </tbody>
          </table>
        </section>
        <section id="withdrawals" className="panel shadow" style={{ width: 420, flex: "none", display: "flex", flexDirection: "column", gap: 4, scrollMarginTop: 24 }} aria-labelledby="wd-h">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <h3 id="wd-h">Withdrawal requests</h3>
            <div className="seg" style={{ padding: 3 }} role="tablist">
              <div role="tab" tabIndex={0} aria-selected={tab === "queue"} className={tab === "queue" ? "a" : ""} style={{ height: 28, padding: "0 12px" }} onClick={() => setTab("queue")}>Queue ({queue.length})</div>
              <div role="tab" tabIndex={0} aria-selected={tab === "history"} className={tab === "history" ? "a" : ""} style={{ height: 28, padding: "0 12px" }} onClick={() => setTab("history")}>History</div>
            </div>
          </div>
          {(tab === "queue" ? queue : history).map((w) => (
            <div key={w.id} style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, padding: "12px 0", borderBottom: "1px solid #EEF2F6" }}>
              <Who name={w.name} src={w.avatar} size={36} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <b style={{ font: "600 13px/18px Plus Jakarta Sans" }}>{w.name}</b>
                <div className="small">{w.bank} · {w.ref ?? w.id} · {fmtShort(w.at)}</div>
              </div>
              <b style={{ font: "700 14px/18px Plus Jakarta Sans", marginRight: 4 }}>{naira(w.amount)}</b>
              {w.status === "pending" ? (
                <>
                  <button type="button" className="sbtn o" style={{ padding: "0 10px" }} aria-label={`Reject ${w.name}'s withdrawal`} onClick={() => { setWhy(""); setRejecting(rejecting === w.id ? null : w.id); }}><Ic n="close" s={14} c="#0B1F3A" w={2} /></button>
                  {LIVE ? (
                    <button type="button" className="sbtn p" title={`Send ${naira(w.amount)} to ${w.bank} first`} onClick={() => void act(w, "paid")}>Mark paid</button>
                  ) : (
                    <button type="button" className="sbtn p" onClick={() => void act(w, db.admin.withdrawals.some((x) => x.id === w.id) ? "approved" : "paid")}>{db.admin.withdrawals.some((x) => x.id === w.id) ? "Approve" : "Pay"}</button>
                  )}
                </>
              ) : w.status === "approved" ? (
                <button type="button" className="sbtn s" onClick={() => void act(w, "paid")}>Mark paid</button>
              ) : (
                <span className={`badge ${w.status === "paid" ? "b-gray" : "b-red"}`}>{w.status === "paid" ? "Paid" : "Rejected"}</span>
              )}
              {w.account && w.status === "pending" ? (
                <button type="button" title="Copy the account number" onClick={() => void navigator.clipboard?.writeText(w.account!.number).then(() => toast("Account number copied"))} style={{ width: "100%", textAlign: "left", background: "#F7F9FB", borderRadius: 10, padding: "8px 12px", font: "400 13px/19px Plus Jakarta Sans" }}>
                  Send to <b>{w.account.number}</b> · {w.account.bank} · {w.account.holder}
                </button>
              ) : null}
              {rejecting === w.id && w.status === "pending" ? (
                <form style={{ width: "100%", display: "flex", gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (why.trim().length < 5) return toast("Tell the provider why"); setRejecting(null); void act(w, "rejected", why.trim()); }}>
                  <label className="inp" style={{ flex: 1, height: 38 }}><span className="sr-only">Reason for the provider</span><input autoFocus value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Reason for the provider" maxLength={300} /></label>
                  <button type="submit" className="sbtn d" style={{ height: 38 }}>Reject</button>
                </form>
              ) : null}
            </div>
          ))}
          {(tab === "queue" ? queue : history).length === 0 ? <p className="small" style={{ padding: "14px 0" }}>{tab === "queue" ? "No withdrawals waiting." : "No settled withdrawals yet."}</p> : null}
          <div className="note" style={{ marginTop: 12 }}>
            <Ic n="info" s={18} c="#C98A00" />
            <span>{LIVE ? "Send the transfer to the provider's bank first, then mark it paid here: they are notified. Rejected amounts return to the provider's wallet." : "Approving marks the request for payout. Send the transfer, then mark it as paid. Rejected amounts return to the provider's wallet."}</span>
          </div>
        </section>
      </div>
    </>
  );
}

/** Live mode: refunds the payment provider refused or that stopped retrying. The customer is still waiting, so they come first. */
function RefundIssues() {
  const list = useAdminOverview()?.refunds ?? [];
  const { refund, toast } = useAdminActions();
  const [busy, setBusy] = useState<string | null>(null);
  if (!list.length) return null;
  const go = async (id: string, action: "retry" | "done_by_hand") => {
    setBusy(id);
    const ok = await refund(id, action);
    setBusy(null);
    if (ok) toast(action === "retry" ? `Refund sent to ${PAY_NAME} again` : "Refund marked as done by hand");
  };
  return (
    <section className="panel shadow" style={{ border: "1px solid #F3C9C9", display: "flex", flexDirection: "column", gap: 10 }} aria-labelledby="rf-h">
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Ic n="alert" s={20} c="#D13438" />
        <h3 id="rf-h">Refunds that need you ({list.length})</h3>
      </div>
      <p className="small">{PAY_NAME} refused these, or they kept failing. The customer hasn&apos;t got the money back yet. Check the reason in the {PAY_NAME} dashboard, then send it again, or refund by hand and mark it done.</p>
      <table>
        <thead><tr><th>Booking</th><th>Customer</th><th>Amount</th><th>Payment ref</th><th>Problem</th><th>Since</th><th>Action</th></tr></thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id}>
              <td><b>{r.bookingRef}</b><div className="small">{r.title}</div></td>
              <td>{r.customer}</td>
              <td><b>{naira(r.amount)}</b></td>
              <td className="small">{r.reference}</td>
              <td><span className={`badge ${r.state === "failed" ? "b-red" : "b-amber"}`}><i />{r.state === "failed" ? `Refused by ${PAY_NAME}` : `Failed ${r.attempts} times`}</span></td>
              <td className="small">{fmtAgo(r.at)}</td>
              <td>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" className="sbtn p" disabled={busy === r.id} onClick={() => void go(r.id, "retry")}>Send again</button>
                  <button type="button" className="sbtn o" disabled={busy === r.id} onClick={() => void go(r.id, "done_by_hand")}>Refunded by hand</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
