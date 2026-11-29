import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dp03";

export const metadata: Metadata = { title: "Job request" };

export default function Page() {
  return <Screen html={html} />;
}
