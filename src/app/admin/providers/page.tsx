import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/a02";

export const metadata: Metadata = { title: "Providers" };

export default function Page() {
  return <Screen html={html} />;
}
