import type { Metadata } from "next";
import { AdminLocations } from "@/components/admin/locations";

export const metadata: Metadata = { title: "Locations, categories & banners" };

export default function Page() {
  return <AdminLocations />;
}
