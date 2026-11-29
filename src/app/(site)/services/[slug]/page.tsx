import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dc05";

export const metadata: Metadata = { title: "Standard home cleaning" };

export default function Page() {
  return <Screen html={html} />;
}
