import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dc03";

export const metadata: Metadata = { title: "Location" };

export default function Page() {
  return <Screen html={html} />;
}
