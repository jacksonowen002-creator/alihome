import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { PJoin } from "@/components/mobile/provider/screens";
import { InDesk } from "@/components/provider/provider-shell";

export const metadata: Metadata = { title: "Become a provider" };

/** P01 — onboarding: about you, areas and documents. */
export default function Page() {
  return (
    <Suspense>
      <Adaptive
      mobile={<PJoin />}
      desktop={<InDesk><PJoin /></InDesk>}
    />
    </Suspense>
  );
}
