import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/a04";

export const metadata: Metadata = { title: "Payments" };

export default function Page() {
  return <Screen html={html} />;
}
