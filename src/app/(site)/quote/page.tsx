import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { MQuote } from "@/components/mobile/customer/private";
import { QuoteForm } from "@/components/site/quote-form";
import { WebPage } from "@/components/site/web-page";

export const metadata: Metadata = {
  title: "Request a quote",
  description: "Describe your cleaning job, add photos and pick a date. Requests are free and you get an official quotation in chat.",
  robots: { index: false, follow: true },
  alternates: { canonical: "/quote" },
};

export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <Suspense>
      <Adaptive
        mobile={<MQuote />}
        desktop={
          <WebPage>
            <QuoteForm />
          </WebPage>
        }
      />
    </Suspense>
  );
}
