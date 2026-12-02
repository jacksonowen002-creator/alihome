import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { MLocation } from "@/components/mobile/customer/public";
import { Landing } from "@/components/site/landing";
import { WebPage } from "@/components/site/web-page";

export const metadata: Metadata = {
  title: "Choose your location",
  description: "Alihome is live in Lagos: Lekki, Ikoyi, Victoria Island, Ikeja, Yaba and Surulere. Abuja, Rivers, Oyo and Ogun are coming soon.",
  // Same content as the home page with the picker open, so it defers to "/".
  alternates: { canonical: "/" },
};

/** Frame 03: the landing with "Where do you need help?" open. The nav opens the picker on this path. */
export default function Page() {
  return (
    <Adaptive
      mobile={
        <Suspense>
          <MLocation />
        </Suspense>
      }
      desktop={
        <WebPage footer>
          <Landing />
        </WebPage>
      }
    />
  );
}
