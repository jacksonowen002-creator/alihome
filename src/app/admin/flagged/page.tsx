import { redirect } from "next/navigation";

/** Moved: flagged messages are now part of chat monitoring. */
export default function Page() {
  redirect("/admin/chats");
}
