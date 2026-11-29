import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dc02";

export const metadata: Metadata = { title: "Welcome" };

export default function Page() {
  return <Screen html={html} />;
}
