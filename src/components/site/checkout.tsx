"use client";

import { PAY_MARK, PAY_NAME, PAY_TINT } from "@/lib/pay-provider";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Ic, type IconName } from "@/components/design/ic";
import { ReceiptEmail, goodEmail, needsReceiptEmail } from "@/components/site/receipt-email";
import { getProvider } from "@/lib/catalog";
import { PAYMENT_STATUS, fmtShort, fmtTime, naira } from "@/lib/data/view";
import { CUSTOMER_PAY_RULE, HOLD_RULE, REFUND_RULE, reportHref } from "@/lib/policy";
import { LIVE } from "@/lib/api/client";
import { usePaymentReturn } from "@/lib/api/payment-return";
import { ME, useActions, useRequireUser, useStore } from "@/lib/store";

const METHODS: { id: "card" | "transfer" | "ussd"; label: string; icon: IconName }[] = [
  { id: "card", label: "Card", icon: "card" },
  { id: "transfer", label: "Transfer", icon: "building" },
  { id: "ussd", label: "USSD", icon: "phone" },
];

/** Desktop frame 09 — pay the approved quotation. */
export function Checkout() {
  const me = useRequireUser();
  const { state } = useStore();
  const { pay, toast } = useActions();
  const params = useSearchParams();
  const [method, setMethod] = useState<"card" | "transfer" | "ussd">("card");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [bad, setBad] = useState(false);
  const returning = usePaymentReturn();
  if (!state.hydrated || !me || returning) return <div style={{ height: 700 }} />;

  const mine = state.db.bookings.filter((b) => b.customerId === ME);
  // A link to one booking never opens another one's payment.
  const asked = params.get("booking");
  const b = asked ? mine.find((x) => x.id === asked) : mine.find((x) => x.status === "awaiting_payment");
  if (!b || !b.quotation || (b.status !== "awaiting_payment" && !b.payment)) {
    return (
      <div style={{ display: "flex", justifyContent: "center", paddingTop: 96, paddingBottom: 96 }}>
        <div className="wcard shadow" style={{ width: 560, padding: 40, display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center" }}>
          <div className="ibox" style={{ width: 60, height: 60, borderRadius: "50%" }}><Ic n="shieldClock" s={26} c="#00A896" /></div>
          <h1 className="h2" style={{ fontSize: 24 }}>Nothing to pay yet</h1>
          <p className="p">You pay when you accept a quotation. Alihome holds the money until you confirm the job is done.</p>
          <Link href="/bookings" className="btn p l pbtn" style={{ padding: "0 28px", marginTop: 6 }}>Go to My bookings</Link>
        </div>
      </div>
    );
  }
  const p = getProvider(b.providerId);
  const paid = Boolean(b.payment);
  const amount = b.quotation.amount;

  return (
    <div style={{ display: "flex", justifyContent: "center", paddingTop: 96, paddingBottom: 96 }}>
      <div style={{ width: 960, display: "flex", flexDirection: "column", gap: 24 }}>
        <nav className="crumb" aria-label="Breadcrumb">
          <Link href="/bookings">My bookings</Link>
          <Ic n="chevronRight" s={14} c="#98A4B5" />
          <Link href={`/bookings/${b.id}`}>{b.ref ?? b.id}</Link>
          <Ic n="chevronRight" s={14} c="#98A4B5" />
          <b aria-current="page">Payment</b>
        </nav>
        <div style={{ display: "flex", gap: 28, alignItems: "flex-start" }}>
          <section className="wcard shadow" style={{ flex: 1, padding: 32, display: "flex", flexDirection: "column", gap: 18 }} aria-labelledby="co-h">
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
              <div style={{ width: 60, height: 60, flex: "none", borderRadius: "50%", background: "#E6F6F4", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 0 8px rgba(0,168,150,.08)" }}>
                <Ic n={paid ? "check" : "lock"} s={28} c="#00A896" w={2.6} />
              </div>
              <div>
                <h1 id="co-h" className="h2" style={{ fontSize: 24 }}>{paid ? "Payment received" : "Pay to book your job"}</h1>
                <p className="p" style={{ fontSize: 14 }}>
                  {paid ? (b.payment?.status === "held" ? `Your job is booked. ${HOLD_RULE}` : `Paid via ${PAY_NAME}. Reference ${b.payment?.ref}.`) : `You accepted the quotation. ${HOLD_RULE}`}
                </p>
              </div>
            </div>
            <div className="hr" />
            <div className="kv"><span>Service</span><b>{b.title}</b></div>
            <div className="kv"><span>Provider</span><b>{p.name}</b></div>
            <div className="kv"><span>Quotation</span><b>{b.quotation.ref}</b></div>
            <div className="kv"><span>Booking</span><b>{b.ref ?? b.id}</b></div>
            <div className="kv"><span>Address</span><b>{b.address.line}</b></div>
            <div className="hr" />
            <div className="kv">
              <span style={{ color: "#0B1F3A", fontWeight: 700, fontSize: 16 }}>{paid ? "Total paid" : "Total to pay"}</span>
              <b style={{ font: "800 30px/36px Plus Jakarta Sans" }}>{naira(amount)}</b>
            </div>
          </section>
          <section className="wcard shadow" style={{ width: 380, flex: "none", padding: 28, display: "flex", flexDirection: "column", gap: 16 }} aria-label="Payment method">
            {paid ? (
              <>
                <b style={{ font: "700 16px/22px Plus Jakarta Sans" }}>Receipt</b>
                <div className="kv" style={{ fontSize: 13 }}><span>Reference</span><b>{b.payment?.ref}</b></div>
                <div className="kv" style={{ fontSize: 13 }}><span>Method</span><b style={{ textTransform: "capitalize" }}>{PAY_NAME} · {b.payment?.method}</b></div>
                <div className="kv" style={{ fontSize: 13 }}><span>Date</span><b>{b.payment ? `${fmtShort(b.payment.at)}, ${fmtTime(b.payment.at)}` : ""}</b></div>
                <div className="kv" style={{ fontSize: 13 }}><span>Status</span><span className={`badge ${PAYMENT_STATUS[b.payment!.status].badge}`}><i />{PAYMENT_STATUS[b.payment!.status].label}</span></div>
                {b.payment?.refunded ? <div className="kv" style={{ fontSize: 13 }}><span>Refunded</span><b>{naira(b.payment.refunded)}</b></div> : null}
                <button type="button" className="btn o l" onClick={() => window.print()}><Ic n="download" s={18} c="#0B1F3A" />Download receipt</button>
                <Link href={`/bookings/${b.id}`} className="btn p l pbtn">View booking</Link>
              </>
            ) : (
              <>
                <b style={{ font: "700 16px/22px Plus Jakarta Sans" }}>Pay with</b>
                <div className="inp f" style={{ height: 68 }}>
                  <div style={{ width: 42, height: 42, borderRadius: 12, background: PAY_TINT, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", font: "800 13px/16px Plus Jakarta Sans" }} aria-hidden="true">{PAY_MARK}</div>
                  <div style={{ flex: 1, lineHeight: "18px" }}><b style={{ fontWeight: 700 }}>{PAY_NAME}</b><div className="small">Card, bank transfer or USSD</div></div>
                  <div className="radio2 a" aria-hidden="true" />
                </div>
                <div style={{ display: "flex", gap: 8 }} role="radiogroup" aria-label="Payment method">
                  {METHODS.map((m) => (
                    <button key={m.id} type="button" role="radio" aria-checked={method === m.id} className={`fchip${method === m.id ? " t" : ""}`} style={{ flex: 1, justifyContent: "center", height: 40 }} onClick={() => setMethod(m.id)}>
                      <Ic n={m.icon} s={16} c={method === m.id ? "#00877A" : "#0B1F3A"} />
                      {m.label}
                    </button>
                  ))}
                </div>
                <div className="note"><Ic n="shield" s={18} c="#C98A00" /><span>{CUSTOMER_PAY_RULE} <Link href={reportHref(b.id)} style={{ fontWeight: 700, textDecoration: "underline" }}>Report</Link></span></div>
                <div className="note t"><Ic n="lock" s={18} c="#00A896" /><span>Processed securely by {PAY_NAME}. {REFUND_RULE}</span></div>
                {needsReceiptEmail(me.email) ? <ReceiptEmail value={email} onChange={(v) => { setEmail(v); setBad(false); }} error={bad} /> : null}
                <button
                  type="button"
                  className="btn p l pbtn"
                  disabled={busy}
                  aria-busy={busy}
                  onClick={() => {
                    if (needsReceiptEmail(me.email) && !goodEmail(email)) return setBad(true);
                    setBusy(true);
                    // Live: the API starts the payment and the page goes to the provider's page (the button frees itself again for people who come back).
                    if (LIVE) return void Promise.resolve(pay(b.id, method, email)).then((went) => void setTimeout(() => setBusy(false), went ? 6000 : 0));
                    setTimeout(() => {
                      pay(b.id, method);
                      setBusy(false);
                      toast("Payment successful. Your job is booked.");
                    }, 1500);
                  }}
                >
                  <Ic n={busy ? "refresh" : "lock"} s={18} c="#FFFFFF" />
                  {busy ? "Processing…" : `Pay ${naira(amount)} with ${PAY_NAME}`}
                </button>
                <div className="small" style={{ textAlign: "center" }}>Secured by <b style={{ color: "#0B1F3A" }}>{PAY_NAME}</b> · A receipt is sent to your email</div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
