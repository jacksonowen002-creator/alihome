"use client";

import { PAY_NAME } from "@/lib/pay-provider";
import { useId } from "react";
import { LIVE } from "@/lib/api/client";

/** The payment provider needs an address for the receipt. Shown only when the account has none. */
export const needsReceiptEmail = (email?: string) => LIVE && !email;
export const goodEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

export function ReceiptEmail({ value, onChange, error }: { value: string; onChange: (v: string) => void; error: boolean }) {
  const id = useId();
  return (
    <div>
      <label className="lbl" htmlFor={id}>Email for your receipt</label>
      <div className={`inp ${error ? "err" : ""}`}>
        <input id={id} type="email" autoComplete="email" inputMode="email" value={value} onChange={(e) => onChange(e.target.value)} placeholder="you@example.com" maxLength={254} aria-invalid={error} aria-describedby={error ? `${id}-e` : undefined} />
      </div>
      {error ? <p id={`${id}-e`} className="err-text" role="alert">Enter your email address. {PAY_NAME} sends the receipt there.</p> : null}
    </div>
  );
}
