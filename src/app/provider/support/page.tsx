import type { Metadata } from "next";
import { Support } from "@/components/account/support";
import { Adaptive } from "@/components/device";
import { InDesk } from "@/components/provider/provider-shell";

export const metadata: Metadata = { title: "Support" };

export default function Page() {
  return <Adaptive mobile={<Support app="provider" />} desktop={<InDesk><Support app="provider" /></InDesk>} />;
}
