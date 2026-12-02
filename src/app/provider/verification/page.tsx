import type { Metadata } from "next";
import { Adaptive } from "@/components/device";
import { PVerification } from "@/components/mobile/provider/screens";
import { InDesk } from "@/components/provider/provider-shell";

export const metadata: Metadata = { title: "Verification" };

/** P02 — verification status. */
export default function Page() {
  return (
    <Adaptive
      mobile={<PVerification />}
      desktop={<InDesk><PVerification /></InDesk>}
    />
  );
}
