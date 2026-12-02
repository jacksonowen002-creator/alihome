import type { Metadata } from "next";
import { Adaptive } from "@/components/device";
import { PChat, PChatList } from "@/components/mobile/provider/screens";
import { InDesk } from "@/components/provider/provider-shell";

export const metadata: Metadata = { title: "Messages" };

/** Provider chat list and conversation. */
export default async function Page({ searchParams }: { searchParams: Promise<{ with?: string }> }) {
  const { with: withId } = await searchParams;
  const el = withId ? <PChat key={withId} customerId={withId} /> : <PChatList />;
  return <Adaptive mobile={el} desktop={<InDesk>{el}</InDesk>} />;
}
