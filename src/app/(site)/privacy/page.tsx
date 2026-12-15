import type { Metadata } from "next";
import { LegalPage } from "@/components/site/legal-page";
import { LEGAL } from "@/lib/legal";

const doc = LEGAL.find((l) => l.slug === "privacy")!;
export const metadata: Metadata = { title: doc.title, description: doc.description, alternates: { canonical: "/privacy" } };

export default function Page() {
  return <LegalPage slug="privacy" />;
}
