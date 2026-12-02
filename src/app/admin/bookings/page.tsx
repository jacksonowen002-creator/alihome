import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminBookings } from "@/components/admin/bookings";

export const metadata: Metadata = { title: "Bookings & quotations" };

export default function Page() {
  return (
    <Suspense>
      <AdminBookings />
    </Suspense>
  );
}
