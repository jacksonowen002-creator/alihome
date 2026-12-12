import type { Metadata } from "next";
import { Adaptive } from "@/components/device";
import { PChat, PChatList } from "@/components/mobile/provider/screens";
import { ProviderDeskMessages } from "@/components/provider/desk-messages";

export const metadata: Metadata = { title: "Messages" };

/** Provider chat list and conversation. */
export default async function Page({ searchParams }: { searchParams: Promise<{ with?: string }> }) {
  const { with: withId } = await searchParams;
  const el = withId ? <PChat key={withId} customerId={withId} /> : <PChatList />;
  return <Adaptive mobile={el} desktop={<ProviderDeskMessages withId={withId} />} />;
}
