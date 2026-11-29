import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/a01";

export const metadata: Metadata = { title: "Dashboard" };

export default function Page() {
  return <Screen html={html} />;
}
