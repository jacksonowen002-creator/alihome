import { cn } from "@/lib/cn";
import Link from "next/link";

export function Logo({ tone = "teal", className }: { tone?: "teal" | "white"; className?: string }) {
  const word = tone === "white" ? "text-white" : "text-navy-900";
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2.5", className)} aria-label="Alihome home">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-500 text-white shadow-sm">
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
          <path fill="currentColor" d="M3.5 11.2 12 4.2l8.5 7V20a1.2 1.2 0 0 1-1.2 1.2h-4.6v-5.4H9.3v5.4H4.7A1.2 1.2 0 0 1 3.5 20v-8.8Z" />
        </svg>
      </span>
      <span className={cn("text-[20px] font-extrabold tracking-tight", word)}>
        ali<span className={tone === "white" ? "text-teal-300" : "text-teal-500"}>home</span>
      </span>
    </Link>
  );
}
