import type { Metadata } from "next";
import { Adaptive } from "@/components/device";
import { MReview } from "@/components/mobile/customer/private";
import { WebPage } from "@/components/site/web-page";

export const metadata: Metadata = {
  title: "Rate your service",
  description: "Rate your provider and help other customers choose.",
  robots: { index: false, follow: false },
};

/** C13 — rate the provider. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Adaptive
      mobile={<MReview id={id} />}
      desktop={
        <WebPage>
          <div className="in-desk">
            <MReview id={id} />
          </div>
        </WebPage>
      }
    />
  );
}
