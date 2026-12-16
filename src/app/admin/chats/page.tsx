import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminChats } from "@/components/admin/chats";

export const metadata: Metadata = { title: "Chat monitoring" };

export default function Page() {
  return (
    <Suspense>
      <AdminChats />
    </Suspense>
  );
}
