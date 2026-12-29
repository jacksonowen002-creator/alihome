import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { MQuote } from "@/components/mobile/customer/private";
import { QuoteForm } from "@/components/site/quote-form";
import { CatalogSeed } from "@/components/site/catalog-seed";
import { WebPage } from "@/components/site/web-page";
import { getPublicListing } from "@/lib/catalog";
import { loadLiveService } from "@/lib/live-catalog";
import { LIVE } from "@/lib/mode";

export const metadata: Metadata = {
  title: "Request a quote",
  description: "Describe your cleaning job, add photos and pick a date. Requests are free and you get an official quotation in chat.",
  robots: { index: false, follow: true },
  alternates: { canonical: "/quote" },
};

export const dynamic = "force-dynamic";

/**
 * The service being asked about is given to the browser with the page. Without it, a reload of the form for a service
 * a provider added themselves showed another service until the catalog had loaded.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ service?: string }> }) {
  const { service } = await searchParams;
  const slug = typeof service === "string" ? service : "";
  const { listing: live, all } = await loadLiveService(slug || undefined);
  // Live mode: a quote is asked from a real provider. No service picked, or one that isn't offered (any more):
  // the visitor chooses one from the list.
  if (LIVE && !getPublicListing(slug)) redirect("/services");
  return (
    <CatalogSeed all={all} listing={live}>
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
    </CatalogSeed>
  );
}
