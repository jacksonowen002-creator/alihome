"use client";

import { useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useActions } from "@/lib/store";

/** "Decline" on a request: asks first, because the customer is told straight away and it can't be undone. */
export function DeclineButton({ id, title, customer, done, then, className, style, children }: { id: string; title: string; customer: string; done: string; then?: () => void; className?: string; style?: CSSProperties; children: ReactNode }) {
  const { declineRequest, toast } = useActions();
  const box = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const heading = useId();
  const decline = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await declineRequest(id);
      // Closed first either way: a message would be hidden behind an open dialog.
      box.current?.close();
      if (!ok) return;
      toast(done);
      then?.();
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className={className} style={style} onClick={() => { box.current?.showModal(); keep.current?.focus(); }}>{children}</button>
      <dialog ref={box} className="ask" aria-labelledby={heading}>
        <h1 id={heading}>Decline this request?</h1>
        <p>{customer} will be told you can&apos;t take “{title}”. You can&apos;t undo this.</p>
        <div className="ask-b">
          <button ref={keep} type="button" className="btn o" disabled={busy} onClick={() => box.current?.close()}>Keep request</button>
          <button type="button" className="btn" style={{ background: "#D13438", color: "#fff" }} disabled={busy} aria-busy={busy || undefined} onClick={() => void decline()}>Yes, decline</button>
        </div>
      </dialog>
    </>
  );
}
