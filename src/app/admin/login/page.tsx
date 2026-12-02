import type { Metadata } from "next";
import { AdminLogin } from "@/components/admin/admin-shell";

export const metadata: Metadata = { title: "Sign in" };

export default function Page() {
  return <AdminLogin />;
}
