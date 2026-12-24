"use client";

import Link from "next/link";
import { Ic } from "@/components/design/ic";
import { LIVE } from "@/lib/mode";
import { useStore } from "@/lib/store";

/**
 * The one step a newly approved provider still has to do: describe their service, add photos of their work and send
 * it for review. Until a service is live, customers can't find them. Shown on the dashboard; gone once one is live.
 */
export function ServiceSetup({ mobile = false }: { mobile?: boolean }) {
  const { state } = useStore();
  // Live: the provider's own services arrive with the first load. Until then the catalog's demo copy is in place.
  if (!state.hydrated || (LIVE && state.liveProviders == null)) return null;
  const list = state.db.provider.services;
  if (list.some((s) => s.status === "live" || s.status === "paused")) return null;
  const edit = (id?: string) => (mobile ? `/provider/services/new${id ? `?id=${id}` : ""}` : `/provider/services${id ? `?id=${id}` : ""}`);
  const review = list.find((s) => s.status === "review");
  const rejected = list.find((s) => s.status === "rejected");
  const draft = list.find((s) => s.status === "draft");

  if (review)
    return (
      <section className="setup ok" aria-label="Your service">
        <Ic n="clock" s={22} c="#00877A" />
        <div>
          <b>Your service is being reviewed</b>
          <p>We check every new service before customers see it. You&apos;ll get a notification as soon as &ldquo;{review.title}&rdquo; is live.</p>
        </div>
        <Link href={edit(review.id)} className="btn o" style={{ height: 40 }}>View service</Link>
      </section>
    );
  if (rejected)
    return (
      <section className="setup" aria-label="Your service">
        <Ic n="info" s={22} c="#C98A00" />
        <div>
          <b>Your service needs a change</b>
          <p>{rejected.reviewNote ? `Our team wrote: ${rejected.reviewNote}` : "Our team sent it back."} Fix it and send it for review again.</p>
        </div>
        <Link href={edit(rejected.id)} className="btn p pbtn" style={{ height: 40 }}>Fix my service</Link>
      </section>
    );
  return (
    <section className="setup" aria-label="Set up your service">
      <Ic n="sparkles" s={22} c="#C98A00" />
      <div>
        <b>One step left: set up your service</b>
        <p>Customers can&apos;t find you yet. Say what you offer, add photos of your work (before and after photos help most) and send it for review.</p>
      </div>
      <Link href={edit(draft?.id)} className="btn p pbtn" style={{ height: 40 }}>Set up my service</Link>
    </section>
  );
}
