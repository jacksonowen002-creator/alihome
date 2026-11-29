import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dc09";

export const metadata: Metadata = { title: "Payment" };

export default function Page() {
  return <Screen html={html} />;
}
