"use client";

import Link from "next/link";
import { Ic } from "@/components/design/ic";
import { ME, PRO, useStore } from "@/lib/store";
import type { Audience } from "@/lib/data/types";

/** Unread chat messages of the signed-in customer or provider. */
export function useUnreadMessages(side: Audience) {
  const { state } = useStore();
  const signedIn = side === "customer" ? state.signedIn : state.providerSignedIn;
  if (!state.hydrated || !signedIn) return 0;
  return state.db.threads.filter((t) => (side === "customer" ? t.customerId === ME : t.providerId === PRO)).reduce((n, t) => n + t.unread[side], 0);
}

/** The inbox button that sits next to the bell, with the number of unread messages. */
export function InboxLink({ side, guest = false }: { side: Audience; guest?: boolean }) {
  const unread = useUnreadMessages(side);
  const href = side === "provider" ? "/provider/messages" : guest ? "/welcome?next=/messages" : "/messages";
  return (
    <Link href={href} className="bell" aria-label={`Inbox${unread ? `, ${unread} unread ${unread === 1 ? "message" : "messages"}` : ""}`} title="Inbox">
      <Ic n="chat" s={20} c="#0B1F3A" />
      {unread ? <span className="n" aria-hidden="true">{unread > 9 ? "9+" : unread}</span> : null}
    </Link>
  );
}
