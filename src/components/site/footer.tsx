import { PAY_NAME } from "@/lib/pay-provider";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";

const COLS: { title: string; links: [string, string][] }[] = [
  { title: "Customers", links: [["Browse services", "/services"], ["How it works", "/#how-it-works"], ["Protected payments", "/#how-it-works"], ["Refund policy", "/refunds"], ["Help centre", "/support"]] },
  { title: "Providers", links: [["Become a provider", "/become-a-provider"], ["Provider log in", "/provider/login"], ["Verification", "/become-a-provider#bp-req"], ["Earnings", "/become-a-provider#bp-earn"]] },
  { title: "Company", links: [["About Alihome", "/#how-it-works"], ["Contact", "/support"]] },
  { title: "Legal", links: [["Terms", "/terms"], ["Privacy & cookies", "/privacy"], ["Refunds", "/refunds"]] },
];

export function SiteFooter() {
  return (
    <footer className="foot2">
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <div style={{ width: 340 }}>
          <Logo scale={1.3} word="#FFFFFF" accent="#2DD4BF" />
          <p style={{ font: "400 14px/22px Plus Jakarta Sans", color: "rgba(255,255,255,.65)", marginTop: 16 }}>
            Trusted home services across Nigeria. Launching with cleaning in Lagos.
          </p>
        </div>
        <nav className="cols" aria-label="Footer">
          {COLS.map((c) => (
            <div key={c.title}>
              <h5>{c.title}</h5>
              {c.links.map(([label, href]) => (
                <div key={label}>
                  <Link href={href}>{label}</Link>
                </div>
              ))}
            </div>
          ))}
        </nav>
      </div>
      <div style={{ height: 1, background: "rgba(255,255,255,.12)" }} />
      <div style={{ display: "flex", justifyContent: "space-between", font: "400 13px/18px Plus Jakarta Sans", color: "rgba(255,255,255,.5)" }}>
        <span>© 2026 Alihome. All rights reserved.</span>
        <span>Lagos, Nigeria · Payments secured by {PAY_NAME}</span>
      </div>
    </footer>
  );
}
