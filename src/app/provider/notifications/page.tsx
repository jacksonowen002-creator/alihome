import type { Metadata } from "next";
import { Adaptive } from "@/components/device";
import { PNotifications } from "@/components/mobile/provider/screens";
import { InDesk } from "@/components/provider/provider-shell";

export const metadata: Metadata = { title: "Notifications" };

/** Provider notifications. */
export default function Page() {
  return (
    <Adaptive
      mobile={<PNotifications />}
      desktop={<InDesk><PNotifications /></InDesk>}
    />
  );
}
