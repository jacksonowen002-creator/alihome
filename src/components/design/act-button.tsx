"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { useActions } from "@/lib/store";

/**
 * A button whose action has to be saved first. It can't be pressed twice meanwhile, and the success text (and `then`)
 * only come after the save worked; on failure the action itself shows the reason.
 */
export function ActButton({ act, done, then, className, style, autoFocus, children }: { act: () => Promise<boolean>; done?: string; then?: () => void; className?: string; style?: CSSProperties; autoFocus?: boolean; children: ReactNode }) {
  const { toast } = useActions();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await act())) return;
      if (done) toast(done);
      then?.();
    } finally {
      setBusy(false);
    }
  };
  return <button type="button" className={className} style={style} autoFocus={autoFocus} disabled={busy} aria-busy={busy || undefined} onClick={() => void run()}>{children}</button>;
}
