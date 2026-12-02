import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { MHelp } from "@/components/mobile/customer/private";
import { WebPage } from "@/components/site/web-page";

export const metadata: Metadata = {
  title: "Get help",
  description: "Cancel a booking or submit a complaint to Alihome support.",
  robots: { index: false, follow: false },
};

/** C14 — cancel a booking or submit a complaint. */
export default function Page() {
  return (
    <Suspense>
      <Adaptive
      mobile={<MHelp />}
      desktop={
        <WebPage>
          <div className="in-desk">
            <MHelp />
          </div>
        </WebPage>
      }
    />
    </Suspense>
  );
}
