import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dc10";

export const metadata: Metadata = { title: "Account" };

export default function Page() {
  return <Screen html={html} />;
}
