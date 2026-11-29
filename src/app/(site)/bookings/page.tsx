import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dc08";

export const metadata: Metadata = { title: "Bookings" };

export default function Page() {
  return <Screen html={html} />;
}
