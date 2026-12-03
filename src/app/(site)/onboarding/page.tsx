import type { Metadata } from "next";
import { Adaptive } from "@/components/device";
import { MOnboarding } from "@/components/mobile/customer/public";
import { ClientRedirect } from "@/components/redirect";

export const metadata: Metadata = {
  title: "Welcome",
  description: "Trusted, ID-verified cleaners in Lagos. Official quotations and payments held until the job is done.",
  alternates: { canonical: "/" },
};

/** C01 — mobile onboarding. Desktop has no onboarding frame, so it goes home. */
export default function Page() {
  return <Adaptive mobile={<MOnboarding />} desktop={<ClientRedirect to="/" />} />;
}
