import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dc01";

export const metadata: Metadata = { title: { absolute: "Alihome" } };

export default function Page() {
  return <Screen html={html} />;
}
