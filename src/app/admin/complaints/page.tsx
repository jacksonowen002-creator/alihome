import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/a06";

export const metadata: Metadata = { title: "Complaints" };

export default function Page() {
  return <Screen html={html} />;
}
