import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Ic } from "@/components/design/ic";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <main className="web" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 460, display: "flex", flexDirection: "column", alignItems: "center", gap: 18, textAlign: "center" }}>
        <Logo scale={1.3} />
        <div className="ibox" style={{ width: 64, height: 64, borderRadius: 20, marginTop: 12 }}>
          <Ic n="map" s={28} c="#00A896" />
        </div>
        <h1 className="wh2">That page is not on Alihome</h1>
        <p className="p" style={{ fontSize: 15 }}>The link may be from an old quotation. Head back home or browse cleaning services in Lagos.</p>
        <div style={{ display: "flex", gap: 12 }}>
          <Link href="/" className="btn p l pbtn" style={{ padding: "0 28px" }}>Go home</Link>
          <Link href="/services" className="btn o l" style={{ padding: "0 28px" }}>Browse services</Link>
        </div>
      </div>
    </main>
  );
}
