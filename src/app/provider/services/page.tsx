import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { PServices } from "@/components/mobile/provider/screens";
import { AddService } from "@/components/provider/add-service";

export const metadata: Metadata = { title: "My services" };

/** Mobile services list · desktop add/edit service (frame 02). */
export default function Page() {
  return (
    <Suspense>
      <Adaptive
      mobile={<PServices />}
      desktop={<AddService />}
    />
    </Suspense>
  );
}
