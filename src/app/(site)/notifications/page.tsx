import type { Metadata } from "next";

import { Adaptive } from "@/components/device";
import { MNotifications } from "@/components/mobile/customer/private";
import { WebPage } from "@/components/site/web-page";

export const metadata: Metadata = {
  title: "Notifications",
  description: "Quotations, booking updates and offers.",
  robots: { index: false, follow: false },
};

/** C15 — notifications. */
export default function Page() {
  return (
    <Adaptive
      mobile={<MNotifications />}
      desktop={
        <WebPage>
          <div className="in-desk">
            <MNotifications />
          </div>
        </WebPage>
      }
    />
  );
}
