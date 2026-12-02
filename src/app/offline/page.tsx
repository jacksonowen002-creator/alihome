import type { Metadata } from "next";

export const metadata: Metadata = { title: "You're offline", robots: { index: false } };

/** Served by the service worker when a page can't load. Inline styles so it renders without network CSS. */
export default function Offline() {
  return (
    <main style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "#F7F9FB", fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", color: "#0B1F3A" }}>
      <div style={{ maxWidth: 380, display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/icon-192.png" alt="Alihome" width={64} height={64} style={{ borderRadius: 18 }} />
        <h1 style={{ font: "800 24px/32px inherit", fontWeight: 800, fontSize: 24, margin: 0 }}>You&apos;re offline</h1>
        <p style={{ fontSize: 15, lineHeight: "22px", color: "#6B7A90", margin: 0 }}>
          Check your connection. Your bookings, chats and quotations are saved and will be here when you&apos;re back online.
        </p>
        {/* A full reload is intended here: it retries the network instead of client routing. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" style={{ marginTop: 6, height: 48, padding: "0 28px", borderRadius: 14, background: "#00A896", color: "#fff", display: "inline-flex", alignItems: "center", fontWeight: 600, textDecoration: "none" }}>
          Try again
        </a>
      </div>
    </main>
  );
}
