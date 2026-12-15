import type { Metadata } from "next";
import { Support } from "@/components/account/support";
import { Adaptive } from "@/components/device";
import { WebPage } from "@/components/site/web-page";

export const metadata: Metadata = {
  title: "Contact support",
  description: "Write to the Alihome team about your account, a payment or the app.",
  alternates: { canonical: "/support" },
};

export default function Page() {
  return <Adaptive mobile={<Support app="customer" />} desktop={<WebPage footer><div className="in-desk"><Support app="customer" /></div></WebPage>} />;
}
