import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { MBookings } from "@/components/mobile/customer/private";
import { Bookings } from "@/components/site/bookings";
import { WebPage } from "@/components/site/web-page";

export const metadata: Metadata = {
  title: "My bookings",
  description: "Track your Alihome bookings, from quotation to payment.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <Suspense>
      <Adaptive
        mobile={<MBookings />}
        desktop={
          <WebPage>
            <Bookings />
          </WebPage>
        }
      />
    </Suspense>
  );
}
