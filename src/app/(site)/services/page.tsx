import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dc04";

export const metadata: Metadata = { title: "Cleaning in Lagos" };

export default function Page() {
  return <Screen html={html} />;
}
