import Link from "next/link";
import { CHAT_WARNING } from "@/lib/policy";

/** Security warning shown at the top of every customer-provider chat, to both parties. */
export function ChatWarning({ report }: { report?: string }) {
  return (
    <div className="chat-warn" role="note" aria-label="Payment safety">
      <span aria-hidden="true">⚠️</span>
      <span style={{ flex: 1 }}>{CHAT_WARNING}</span>
      {report ? <Link href={report}>Report</Link> : null}
    </div>
  );
}
