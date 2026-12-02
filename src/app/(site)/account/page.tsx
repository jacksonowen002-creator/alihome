import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { MProfile } from "@/components/mobile/customer/private";
import { Account } from "@/components/site/account";
import { WebPage } from "@/components/site/web-page";

export const metadata: Metadata = {
  title: "Account",
  description: "Manage your Alihome profile, saved addresses and notifications.",
  robots: { index: false, follow: false },
};

/** Frame 10 / C16 — profile. */
export default function Page() {
  return (
    <Suspense>
      <Adaptive
        mobile={<MProfile />}
        desktop={
          <WebPage>
            <Account />
          </WebPage>
        }
      />
    </Suspense>
  );
}
