import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { Photo } from "@/components/design/photo";
import { Adaptive } from "@/components/device";
import { BackButton, MScreen } from "@/components/mobile/kit";
import { AuthForm } from "@/components/site/auth-form";
import { LAGOS_AREAS } from "@/lib/catalog";

/** Rendered per request so filters/query from the URL are in the server HTML (crawlable). */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Log in or create an account",
  description: "Sign in to Alihome with your phone number or email to request trusted, ID-verified cleaners in Lagos.",
  alternates: { canonical: "/welcome" },
};

/** Design frame 02 — split screen: photo panel 620 wide, form column 440 wide. */
export default function Page() {
  return (
    <Adaptive
      mobile={
        <MScreen label="Log in">
          <div className="m-body" style={{ gap: 18, paddingTop: 8, paddingBottom: 32 }}>
            <BackButton fallback="/onboarding" />
            <Logo scale={1.5} href={null} mark />
            <Suspense>
              <AuthForm mobile />
            </Suspense>
          </div>
        </MScreen>
      }
      desktop={<Desktop />}
    />
  );
}

function Desktop() {
  return (
    <div className="web" style={{ height: "max(100vh, 1024px)" }}>
      <div style={{ display: "flex", height: "100%" }}>
        <aside style={{ width: 620, position: "relative", overflow: "hidden" }}>
          <Photo src="/design/banner_cleaner.jpg" alt="An Alihome cleaner at work in a Lagos home" className="ph" style={{ position: "absolute", inset: 0 }} sizes="620px" priority />
          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,rgba(11,31,58,.2) 0%,rgba(11,31,58,.1) 40%,rgba(11,31,58,.85) 100%)" }} />
          <div style={{ position: "absolute", left: 56, top: 48 }}>
            <Logo scale={1.3} word="#FFFFFF" accent="#9BF0E4" />
          </div>
          <div style={{ position: "absolute", left: 56, right: 56, bottom: 64, color: "#fff", display: "flex", flexDirection: "column", gap: 16 }}>
            <p style={{ font: "800 40px/48px Plus Jakarta Sans", letterSpacing: "-.03em" }}>Trusted cleaners across Lagos</p>
            <p style={{ font: "400 16px/26px Plus Jakarta Sans", color: "rgba(255,255,255,.8)" }}>
              ID-verified providers, official quotations and payments held until the job is done.
            </p>
            <ul style={{ display: "flex", gap: 10, listStyle: "none" }} aria-label="Areas we serve">
              {LAGOS_AREAS.map((a) => (
                <li key={a} className="tag" style={{ background: "rgba(255,255,255,.14)", color: "#fff", padding: "8px 12px", fontSize: 12 }}>
                  {a}
                </li>
              ))}
            </ul>
          </div>
        </aside>
        <main style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Suspense>
            <AuthForm />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
