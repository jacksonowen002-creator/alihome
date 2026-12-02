import type { Metadata } from "next";
import { Adaptive } from "@/components/device";
import { MBecomeProvider } from "@/components/mobile/provider/become";
import { BecomeProvider } from "@/components/site/become-provider";
import { JsonLd, WebPage } from "@/components/site/web-page";
import { FAQ } from "@/lib/provider-pitch";

export const metadata: Metadata = {
  title: "Become a cleaning provider in Lagos · Keep 90% of every job",
  description:
    "Join Alihome as a verified cleaner in Lagos. Get job requests from customers in Lekki, Ikoyi, V.I., Ikeja and more, send your own quotations and keep 90% of every job. Free to join.",
  alternates: { canonical: "/become-a-provider" },
  openGraph: {
    title: "Become a cleaning provider on Alihome",
    description: "Get job requests, quote your own price and keep 90% of every job. Free to join.",
    url: "/become-a-provider",
    images: [{ url: "/design/banner_cleaner.jpg", alt: "An Alihome cleaner at work" }],
  },
};

export default function Page() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
        }}
      />
      <Adaptive
        mobile={<MBecomeProvider />}
        desktop={
          <WebPage footer>
            <BecomeProvider />
          </WebPage>
        }
      />
    </>
  );
}
