import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/a05";

export const metadata: Metadata = { title: "Locations" };

export default function Page() {
  return <Screen html={html} />;
}
