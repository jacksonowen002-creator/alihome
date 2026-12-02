import type { Metadata } from "next";
import { Adaptive } from "@/components/device";
import { MQuotation } from "@/components/mobile/customer/private";
import { WebPage } from "@/components/site/web-page";

export const metadata: Metadata = {
  title: "Quotation",
  description: "Review and accept the official quotation.",
  robots: { index: false, follow: false },
};

/** C09 — official quotation. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Adaptive
      mobile={<MQuotation id={id} />}
      desktop={
        <WebPage>
          <div className="in-desk">
            <MQuotation id={id} />
          </div>
        </WebPage>
      }
    />
  );
}
