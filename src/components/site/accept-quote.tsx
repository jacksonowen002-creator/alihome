"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/mobile/kit";
import { FirstAddress } from "@/components/site/first-address";
import type { Booking } from "@/lib/data/types";
import { useActions, useStore } from "@/lib/store";

/** An offer sent from chat before the customer had any saved address: the job address is still to be chosen. */
export const needsAddress = (b: Booking) => !b.address.line;

/**
 * Accepting a quotation (or an offer from chat), then opening checkout once the answer is saved.
 * An offer without an address uses the customer's primary address; with none saved, it asks for one first.
 * Render `addressSheet` once in the screen.
 */
export function useAcceptQuote() {
  const { state } = useStore();
  const { respondQuote } = useActions();
  const router = useRouter();
  const [waiting, setWaiting] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);
  const addresses = state.db.addresses;
  const home = addresses.find((a) => a.primary) ?? addresses[0];

  const accept = (b: Booking) => {
    if (busy) return;
    if (needsAddress(b) && !home) return setWaiting(b);
    setBusy(true);
    void Promise.resolve(respondQuote(b.id, true, needsAddress(b) ? home!.id : undefined))
      .then((saved: unknown) => {
        // Live mode resolves null when the API refused it (the reason is already shown).
        if (saved !== null) router.push(`/checkout?booking=${b.id}`);
      })
      .finally(() => setBusy(false));
  };

  // The address was just added: carry on with the acceptance.
  useEffect(() => {
    if (waiting && home) {
      const b = waiting;
      setWaiting(null);
      accept(b);
    }
  }, [waiting, home?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const addressSheet = (
    <Sheet open={!!waiting} onClose={() => setWaiting(null)} title="Add the job address">
      <FirstAddress mobile />
    </Sheet>
  );
  return { accept, busy, addressSheet };
}
