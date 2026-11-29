"use client";

import { Logo } from "@/components/site/logo";
import { adminUser } from "@/lib/mock/data";
import { cn } from "@/lib/cn";
import {
  BadgeAlert,
  CalendarCheck,
  LayoutDashboard,
  MapPinned,
  Megaphone,
  Receipt,
  Star,
  Tags,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/customers", label: "Customers", icon: Users },
  { href: "/admin/providers", label: "Providers", icon: Wrench },
  { href: "/admin/locations", label: "Services & categories", icon: Tags },
  { href: "/admin/locations#areas", label: "Locations", icon: MapPinned },
  { href: "/admin/bookings", label: "Bookings", icon: CalendarCheck },
  { href: "/admin/bookings?tab=quoted", label: "Quotations", icon: Receipt },
  { href: "/admin/payments", label: "Payments", icon: Wallet },
  { href: "/admin/payments#withdrawals", label: "Withdrawals", icon: Wallet },
  { href: "/admin/complaints", label: "Complaints", icon: BadgeAlert },
  { href: "/admin/complaints#reviews", label: "Reviews", icon: Star },
  { href: "/admin/locations#banners", label: "Promo banners", icon: Megaphone },
];

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <div className="flex h-full flex-col bg-navy-900 text-white">
      <div className="px-5 pb-4 pt-5">
        <Logo tone="white" />
        <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">Admin desk</p>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        {items.map((item) => {
          const path = item.href.split("?")[0].split("#")[0];
          const active = item.exact ? pathname === path : pathname === path && item.href === path;
          return (
            <Link
              key={item.label}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-semibold",
                active ? "bg-teal-500 text-white" : "text-white/70 hover:bg-white/5 hover:text-white",
              )}
            >
              <item.icon className="h-[18px] w-[18px]" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="flex items-center gap-3 border-t border-white/10 px-4 py-4">
        <span className="relative h-10 w-10 overflow-hidden rounded-full">
          <Image src={adminUser.photo} alt="" fill className="object-cover" />
        </span>
        <span>
          <span className="block text-sm font-bold">{adminUser.name}</span>
          <span className="block text-xs text-white/50">{adminUser.role}</span>
        </span>
      </div>
    </div>
  );
}
