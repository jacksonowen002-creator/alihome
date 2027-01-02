import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { DeviceProvider } from "@/components/device";
import { MessageBanner } from "@/components/design/message-banner";
import { PixelPages } from "@/components/pixel-pages";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { WhoProvider } from "@/components/who";
import { HINT_COOKIE } from "@/lib/session-hint";
import "./globals.css";
import "@/styles/design.css";
import "@/styles/mobile.css";
import { StoreProvider } from "@/lib/store";
import { SITE } from "@/lib/catalog";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: "Alihome · Trusted home cleaners in Lagos",
    template: "%s · Alihome",
  },
  description: SITE.description,
  applicationName: SITE.name,
  keywords: ["home cleaning Lagos", "cleaners in Lekki", "deep cleaning Lagos", "office cleaning Victoria Island", "verified cleaners Nigeria", "Alihome"],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: SITE.name,
    locale: "en_NG",
    url: "/",
    title: "Alihome · Trusted home cleaners in Lagos",
    description: SITE.description,
    images: [{ url: "/design/banner_couple.jpg", width: 1200, height: 630, alt: "A couple relaxing in a freshly cleaned Lagos home" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Alihome · Trusted home cleaners in Lagos",
    description: SITE.description,
    images: ["/design/banner_couple.jpg"],
  },
  icons: {
    icon: [
      { url: "/brand/favicon.svg", type: "image/svg+xml" },
      { url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/brand/apple-icon.png",
  },
  formatDetection: { telephone: false },
  appleWebApp: { capable: true, title: "Alihome", statusBarStyle: "default" },
};

/** Phones get the 390-wide PWA frames; desktops get the 1440 frames (scaled down below 1440). */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F7F9FB",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const ua = (await headers()).get("user-agent") ?? "";
  const isMobile = /Mobi|Android|iPhone|iPod|Opera Mini|IEMobile/i.test(ua) && !/iPad|Tablet/i.test(ua);
  const hint = (await cookies()).get(HINT_COOKIE)?.value ?? "";
  const who = /^[cpa]{1,3}$/.test(hint) ? hint : "";
  return (
    <html lang="en-NG">
      <head>
        <link rel="preload" href="/fonts/pjs-3.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>
        <StoreProvider>
          <WhoProvider who={who}>
            <DeviceProvider initialMobile={isMobile}>{children}<MessageBanner /></DeviceProvider>
          </WhoProvider>
          <ServiceWorkerRegister />
          <PixelPages />
        </StoreProvider>
      </body>
    </html>
  );
}
