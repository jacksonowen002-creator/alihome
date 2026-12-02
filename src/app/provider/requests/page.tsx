import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { PRequest } from "@/components/mobile/provider/screens";
import { JobRequest } from "@/components/provider/job-request";

export const metadata: Metadata = { title: "Job request" };

/** P05 — job request and official quotation. */
export default function Page() {
  return (
    <Suspense>
      <Adaptive
      mobile={<PRequest />}
      desktop={<JobRequest />}
    />
    </Suspense>
  );
}
