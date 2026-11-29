import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dp02";

export const metadata: Metadata = { title: "Add a service" };

export default function Page() {
  return <Screen html={html} />;
}
