import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { MBooking } from "@/components/mobile/customer/private";
import { Bookings } from "@/components/site/bookings";
import { WebPage } from "@/components/site/web-page";

export const metadata: Metadata = {
  title: "Booking",
  description: "Booking status, timeline and provider details.",
  robots: { index: false, follow: false },
};

/** C11 — booking tracker. Desktop shows the bookings screen with this booking selected. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <Adaptive
        mobile={<MBooking id={id} />}
        desktop={
          <WebPage>
            <Bookings initialId={id} />
          </WebPage>
        }
      />
    </Suspense>
  );
}
