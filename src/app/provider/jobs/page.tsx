import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { PJobs } from "@/components/mobile/provider/screens";
import { InDesk } from "@/components/provider/provider-shell";

export const metadata: Metadata = { title: "My jobs" };

/** P06 — my jobs. */
export default function Page() {
  return (
    <Suspense>
      <Adaptive
      mobile={<PJobs />}
      desktop={<InDesk><PJobs /></InDesk>}
    />
    </Suspense>
  );
}
