"use client";

import { useState } from "react";
import { ActButton } from "@/components/design/act-button";
import { Ic } from "@/components/design/ic";
import { getProvider } from "@/lib/catalog";
import type { Booking } from "@/lib/data/types";
import { naira } from "@/lib/data/view";
import { useActions } from "@/lib/store";

/** "Confirm job completed" in two steps, because it releases the held money and can't be undone. */
export function ConfirmRelease({ b, onDone }: { b: Booking; onDone: () => void }) {
  const { confirmCompletion } = useActions();
  const [sure, setSure] = useState(false);
  const name = getProvider(b.providerId).name.split(" ")[0];
  const amount = naira(b.payment?.amount ?? 0);
  if (!sure) {
    return (
      <button type="button" className="btn p l pbtn" style={{ width: "100%" }} onClick={() => setSure(true)}>
        <Ic n="check" s={18} c="#FFFFFF" />
        Confirm job completed
      </button>
    );
  }
  return (
    <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 10 }} role="group" aria-label="Release payment">
      <p className="small" style={{ fontSize: 13, textAlign: "center" }}>Happy with the work? This releases {amount} and can&apos;t be undone.</p>
      <div style={{ display: "flex", gap: 10 }}>
        <button type="button" className="btn o l" style={{ flex: 1 }} onClick={() => setSure(false)}>Not yet</button>
        <ActButton className="btn p l pbtn" style={{ flex: 1.6 }} autoFocus act={() => confirmCompletion(b.id)} done={`${amount} released for ${name}. Thank you!`} then={onDone}>Yes, release</ActButton>
      </div>
    </div>
  );
}
