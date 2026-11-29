"use client";

import { Logo } from "@/components/site/logo";
import { Button } from "@/components/ui/button";
import { currentCustomer } from "@/lib/mock/data";
import { cn } from "@/lib/cn";
import { MapPin, Menu, MessageCircle, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const customerLinks = [
  { href: "/", label: "Home" },
  { href: "/services", label: "Services" },
  { href: "/bookings", label: "Bookings" },
  { href: "/messages", label: "Messages" },
];

const providerLinks = [
  { href: "/provider", label: "Today" },
  { href: "/provider/requests", label: "Requests" },
  { href: "/provider/jobs/bk2", label: "Active job" },
  { href: "/provider/payouts", label: "Payouts" },
];

export function Header({ variant = "customer" }: { variant?: "customer" | "provider" | "marketing" }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const links = variant === "provider" ? providerLinks : customerLinks;

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 shadow-header backdrop-blur">
      <div className="mx-auto flex h-[72px] max-w-[1180px] items-center gap-4 px-4 md:px-6">
        <Logo />
        <nav className="ml-4 hidden items-center gap-1 md:flex">
          {links.map((link) => {
            const matches = links.filter((item) =>
              item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`),
            );
            const active = matches.sort((a, b) => b.href.length - a.href.length)[0]?.href === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "rounded-full px-3.5 py-2 text-sm font-semibold",
                  active ? "bg-teal-50 text-teal-700" : "text-ink-soft hover:bg-mist hover:text-ink",
                )}
              >
                {link.label}
              </Link>
            );
          })}
          {variant !== "provider" ? (
            <Link href="/#steps" className="rounded-full px-3.5 py-2 text-sm font-semibold text-ink-soft hover:bg-mist hover:text-ink">
              How it works
            </Link>
          ) : null}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link
            href="/location"
            className="hidden items-center gap-1.5 rounded-full border border-line bg-mist px-3 py-2 text-sm font-semibold text-ink sm:inline-flex"
          >
            <MapPin className="h-4 w-4 text-teal-600" />
            Lagos
          </Link>
          {variant === "provider" ? (
            <Button size="sm" variant="secondary" className="hidden sm:inline-flex" onClick={() => (window.location.href = "/")}>
              Customer view
            </Button>
          ) : (
            <Link href="/quote" className="hidden sm:block">
              <Button size="sm">Get a quote</Button>
            </Link>
          )}
          <Link href="/messages" className="grid h-10 w-10 place-items-center rounded-full text-ink-soft hover:bg-mist" aria-label="Messages">
            <MessageCircle className="h-5 w-5" />
          </Link>
          <Link href={variant === "provider" ? "/provider" : "/account"} className="relative h-10 w-10 overflow-hidden rounded-full ring-2 ring-teal-100">
            <Image src={variant === "provider" ? "/photos/p1.jpg" : currentCustomer.photo} alt="" fill className="object-cover" />
          </Link>
          <button
            type="button"
            className="grid h-10 w-10 place-items-center rounded-full border border-line md:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {open ? (
        <div className="border-t border-line bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {links.map((link) => (
              <Link key={link.href} href={link.href} onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 text-sm font-semibold text-ink">
                {link.label}
              </Link>
            ))}
            <Link href="/location" onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 text-sm font-semibold text-ink">
              Change area · Lagos
            </Link>
            <Link href={variant === "provider" ? "/provider/payouts" : "/quote"} onClick={() => setOpen(false)} className="mt-1">
              <Button className="w-full">{variant === "provider" ? "Payouts" : "Get a quote"}</Button>
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}
