import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { ProviderLogin } from "@/components/mobile/provider/become";

export const metadata: Metadata = { title: "Provider log in" };

export default function Page() {
  return (
    <Suspense>
      <Adaptive mobile={<ProviderLogin />} desktop={<ProviderLogin desktop />} />
    </Suspense>
  );
}
