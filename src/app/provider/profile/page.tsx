import type { Metadata } from "next";
import { Adaptive } from "@/components/device";
import { PProfile } from "@/components/mobile/provider/screens";
import { InDesk } from "@/components/provider/provider-shell";

export const metadata: Metadata = { title: "Profile & areas" };

/** Provider profile, availability and documents. */
export default function Page() {
  return (
    <Adaptive
      mobile={<PProfile />}
      desktop={<InDesk><PProfile /></InDesk>}
    />
  );
}
