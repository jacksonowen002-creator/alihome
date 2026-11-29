"use client";

import { useRouter } from "next/navigation";

const TEXT: Record<string, string> = {
  "Get started": "/welcome",
  "Log in": "/welcome",
  Continue: "/",
  Confirm: "/",
  "Send request": "/messages",
  "Request a quote": "/quote",
  "Request quote": "/quote",
  Accept: "/bookings",
  "Confirm job completed": "/checkout",
  "Pay ₦45,000 with Paystack": "/bookings",
  "Add service": "/provider/services",
  "Publish service": "/provider",
  "View & quote": "/provider/requests",
  "Send quotation": "/provider",
  "Request withdrawal": "/provider/payouts",
  "Join as a provider": "/provider",
  "View full quotation": "/bookings",
};

const NAV: Record<string, string> = {
  Services: "/services",
  "How it works": "/",
  "Become a provider": "/provider",
  Dashboard: "/provider",
  "Job requests": "/provider/requests",
  "My jobs": "/provider",
  "My services": "/provider/services",
  Messages: "/messages",
  "Earnings & wallet": "/provider/payouts",
  "Reviews": "/provider",
  "Profile & areas": "/provider",
};

const ADMIN: Record<string, string> = {
  Dashboard: "/admin",
  Customers: "/admin/customers",
  Providers: "/admin/providers",
  "Services & categories": "/admin/locations",
  Locations: "/admin/locations",
  Bookings: "/admin/bookings",
  Quotations: "/admin/bookings",
  Payments: "/admin/payments",
  Withdrawals: "/admin/payments",
  Complaints: "/admin/complaints",
  Reviews: "/admin/complaints",
  "Promo banners": "/admin/locations",
};

export function Screen({ html }: { html: string }) {
  const router = useRouter();

  return (
    <div
      style={{ display: "contents" }}
      onClick={(event) => {
        const target = event.target as HTMLElement | null;
        if (!target) return;
        const logo = target.closest(".logo");
        if (logo) {
          router.push(logo.closest(".adm") ? "/admin" : "/");
          return;
        }
        const nav = target.closest(".nav, .pnav, .links > div") as HTMLElement | null;
        if (nav) {
          const label = nav.innerText.replace(/\s+/g, " ").trim();
          const inAdmin = Boolean(nav.closest(".adm"));
          const href = (inAdmin ? ADMIN : nav.classList.contains("pnav") ? NAV : TEXT)[label] || NAV[label] || TEXT[label];
          if (nav.classList.contains("links") || nav.parentElement?.classList.contains("links")) {
            const link = (nav.innerText || "").trim();
            const map: Record<string, string> = {
              Services: "/services",
              "How it works": "/",
              "Become a provider": "/provider",
            };
            if (map[link]) router.push(map[link]);
            return;
          }
          if (href) router.push(href);
          return;
        }
        const button = target.closest(".btn, .sbtn") as HTMLElement | null;
        if (button) {
          const label = button.innerText.replace(/\s+/g, " ").trim();
          if (TEXT[label]) router.push(TEXT[label]);
          return;
        }
        const chip = target.closest(".wnav .chip");
        if (chip) router.push("/location");
        const card = target.closest(".scard");
        if (card) router.push("/services/standard-home-cleaning");
        if (target.closest(".wnav .cbtn")) router.push("/messages");
        const who = target.closest(".wnav");
        if (who && target.closest("b")?.textContent?.trim() === "Ada") router.push("/account");
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
