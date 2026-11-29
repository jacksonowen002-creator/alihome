import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dp04";

export const metadata: Metadata = { title: "Earnings" };

export default function Page() {
  return <Screen html={html} />;
}
