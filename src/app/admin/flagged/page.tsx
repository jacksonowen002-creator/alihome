import type { Metadata } from "next";
import { AdminFlagged } from "@/components/admin/support";

export const metadata: Metadata = { title: "Flagged messages" };

export default function Page() {
  return <AdminFlagged />;
}
