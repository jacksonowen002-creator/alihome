import type { Metadata } from "next";
import { Adaptive } from "@/components/device";
import { PWallet } from "@/components/mobile/provider/screens";
import { Payouts } from "@/components/provider/payouts";

export const metadata: Metadata = { title: "Earnings & wallet" };

/** P07 / desktop frame 04 — wallet. */
export default function Page() {
  return (
    <Adaptive
      mobile={<PWallet />}
      desktop={<Payouts />}
    />
  );
}
