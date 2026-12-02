import type { Metadata } from "next";
import { AdminPayments } from "@/components/admin/payments";

export const metadata: Metadata = { title: "Payments & withdrawals" };

export default function Page() {
  return <AdminPayments />;
}
