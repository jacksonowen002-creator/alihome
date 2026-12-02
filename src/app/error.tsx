"use client";

import { Ic } from "@/components/design/ic";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="web" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 440, display: "flex", flexDirection: "column", alignItems: "center", gap: 16, textAlign: "center" }}>
        <div className="ibox" style={{ width: 64, height: 64, borderRadius: 20, background: "#FDECEC" }}>
          <Ic n="alert" s={28} c="#D13438" />
        </div>
        <h1 className="wh2">Something went wrong</h1>
        <p className="p" style={{ fontSize: 15 }}>This screen could not load. Your requests and bookings are safe. Try again.</p>
        <button type="button" className="btn p l pbtn" style={{ padding: "0 28px" }} onClick={() => reset()}>
          <Ic n="refresh" s={18} c="#FFFFFF" />
          Try again
        </button>
      </div>
    </main>
  );
}
