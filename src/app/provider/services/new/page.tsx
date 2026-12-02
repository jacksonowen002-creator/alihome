import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { PAddService } from "@/components/mobile/provider/screens";
import { AddService } from "@/components/provider/add-service";

export const metadata: Metadata = { title: "Add a service" };

/** P04 — add a service (no price field). */
export default function Page() {
  return (
    <Suspense>
      <Adaptive
      mobile={<PAddService />}
      desktop={<AddService />}
    />
    </Suspense>
  );
}
