import type { Metadata } from "next";
import { Suspense } from "react";
import { Adaptive } from "@/components/device";
import { MChat, MChatList } from "@/components/mobile/customer/private";
import { Messages } from "@/components/site/messages";
import { WebPage } from "@/components/site/web-page";

export const metadata: Metadata = {
  title: "Messages",
  description: "Chat with your Alihome provider and review official quotations.",
  robots: { index: false, follow: false },
};

/** Frame 07 (desktop three-column chat) · mobile chat list and C08 conversation. */
export default async function Page({ searchParams }: { searchParams: Promise<{ with?: string }> }) {
  const sp = await searchParams;
  // Any well-formed id: providers approved on the admin desk are only known to the browser, not to this server render.
  const withId = sp.with && /^[a-z0-9-]{1,80}$/.test(sp.with) ? sp.with : undefined;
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
