import type { Metadata } from "next";
import { DemoHub } from "@/components/demo-hub";

export const metadata: Metadata = { title: "Demo guide", robots: { index: false, follow: false } };

/** Presentation hub: every screen, demo scripts and account switches. Not linked from the product. */
export default function Page() {
  return <DemoHub />;
}
