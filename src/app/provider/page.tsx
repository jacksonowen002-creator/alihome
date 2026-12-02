import type { Metadata } from "next";
import { Adaptive } from "@/components/device";
import { PHome } from "@/components/mobile/provider/screens";
import { ProviderDashboard } from "@/components/provider/dashboard";

export const metadata: Metadata = { title: "Dashboard" };

/** P03 / desktop provider dashboard. */
export default function Page() {
  return (
    <Adaptive
      mobile={<PHome />}
      desktop={<ProviderDashboard />}
    />
  );
}
