import type { Metadata } from "next";
import { LegalPage } from "@/components/site/legal-page";
import { LEGAL } from "@/lib/legal";

const doc = LEGAL.find((l) => l.slug === "refunds")!;
export const metadata: Metadata = { title: doc.title, description: doc.description, alternates: { canonical: "/refunds" } };

export default function Page() {
  return <LegalPage slug="refunds" />;
}
