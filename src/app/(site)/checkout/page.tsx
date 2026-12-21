import { PAY_NAME } from "@/lib/pay-provider";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { MPayment } from "@/components/mobile/customer/private";
import { Checkout } from "@/components/site/checkout";
import { WebPage } from "@/components/site/web-page";

export const metadata: Metadata = {
  title: "Payment",
  description: `Pay the approved quotation securely with ${PAY_NAME}. Alihome holds it until the job is done.`,
  robots: { index: false, follow: false },
};

/** Frame 09 / C12 — payment. */
export default async function Page({ searchParams }: { searchParams: Promise<{ booking?: string }> }) {
  const { booking = "" } = await searchParams;
  return (
    <Suspense>
      <Adaptive
        mobile={<MPayment id={booking} />}
        desktop={
          <WebPage>
            <Checkout />
          </WebPage>
        }
      />
    </Suspense>
  );
}
