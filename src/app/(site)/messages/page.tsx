import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { MChat, MChatList } from "@/components/mobile/customer/private";
import { Messages } from "@/components/site/messages";
import { WebPage } from "@/components/site/web-page";
import { providers } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Messages",
  description: "Chat with your Alihome provider and review official quotations.",
  robots: { index: false, follow: false },
};

/** Frame 07 (desktop three-column chat) · mobile chat list and C08 conversation. */
export default async function Page({ searchParams }: { searchParams: Promise<{ with?: string }> }) {
  const sp = await searchParams;
  const withId = providers.some((p) => p.id === sp.with) ? sp.with : undefined;
  return (
    <Adaptive
      mobile={withId ? <MChat key={withId} providerId={withId} /> : <MChatList />}
      desktop={
        <WebPage>
          <Suspense>
            <Messages />
          </Suspense>
        </WebPage>
      }
    />
  );
}
