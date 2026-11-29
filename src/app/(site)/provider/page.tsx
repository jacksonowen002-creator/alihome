import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dp01";

export const metadata: Metadata = { title: "Provider" };

export default function Page() {
  return <Screen html={html} />;
}
