import type { Metadata } from "next";
import { ProviderGate } from "@/components/provider/provider-shell";

export const metadata: Metadata = {
  title: { default: "Provider dashboard", template: "%s · Alihome Provider" },
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <ProviderGate>{children}</ProviderGate>;
}
