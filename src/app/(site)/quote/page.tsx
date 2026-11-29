import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dc06";

export const metadata: Metadata = { title: "Request a quote" };

export default function Page() {
  return <Screen html={html} />;
}
