import type { Metadata } from "next";
import { Screen } from "@/components/design/screen";
import { html } from "@/design/dc07";

export const metadata: Metadata = { title: "Messages" };

export default function Page() {
  return <Screen html={html} />;
}
