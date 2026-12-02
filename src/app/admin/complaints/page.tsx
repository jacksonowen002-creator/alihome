import type { Metadata } from "next";
import { AdminComplaints } from "@/components/admin/complaints";

export const metadata: Metadata = { title: "Complaints, refunds & reviews" };

export default function Page() {
  return <AdminComplaints />;
}
