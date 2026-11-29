"use client";

import { bookings, customers, providers } from "@/lib/mock/data";
import { Bell, Menu, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

export function Topbar({ title, onMenu }: { title: string; onMenu: () => void }) {
  const [query, setQuery] = useState("");
  const [openNotes, setOpenNotes] = useState(false);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const people = [
      ...providers.map((item) => ({ label: item.name, hint: "Provider", href: "/admin/providers" })),
      ...customers.map((item) => ({ label: item.name, hint: "Customer", href: "/admin/customers" })),
      ...bookings.map((item) => ({ label: item.code, hint: item.area, href: "/admin/bookings" })),
    ];
    return people.filter((item) => item.label.toLowerCase().includes(q)).slice(0, 6);
  }, [query]);

  return (
    <header className="flex h-16 items-center gap-3 border-b border-line bg-white px-4 md:px-6">
      <button type="button" className="grid h-10 w-10 place-items-center rounded-xl border border-line lg:hidden" onClick={onMenu} aria-label="Open navigation">
        <Menu className="h-5 w-5" />
      </button>
      <div>
        <p className="text-sm font-extrabold text-ink">{title}</p>
      </div>
      <div className="relative ml-auto hidden w-full max-w-md md:block">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search bookings, providers, customers"
          className="h-10 w-full rounded-full border border-line bg-mist pl-9 pr-3 text-sm outline-none focus:border-teal-500"
        />
        {query.trim().length >= 2 ? (
          <div className="absolute left-0 right-0 top-12 z-20 overflow-hidden rounded-2xl border border-line bg-white shadow-pop">
            {results.length === 0 ? <p className="px-4 py-3 text-sm text-ink-soft">No matches for “{query}”.</p> : null}
            {results.map((item) => (
              <Link key={item.label} href={item.href} onClick={() => setQuery("")} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-mist">
                <span className="font-semibold">{item.label}</span>
                <span className="text-xs text-ink-faint">{item.hint}</span>
              </Link>
            ))}
          </div>
        ) : null}
      </div>
      <button type="button" className="relative grid h-10 w-10 place-items-center rounded-full hover:bg-mist" aria-label="Notifications" onClick={() => setOpenNotes((value) => !value)}>
        <Bell className="h-5 w-5 text-ink-soft" />
        <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber-500" />
      </button>
      {openNotes ? (
        <div className="absolute right-4 top-16 z-20 w-72 rounded-2xl border border-line bg-white p-3 text-sm shadow-pop">
          <p className="font-bold">Needs you</p>
          <p className="mt-1 text-ink-soft">8 open complaints and 2 provider files waiting on a decision.</p>
          <Link href="/admin/complaints" className="mt-2 inline-block font-semibold text-teal-700" onClick={() => setOpenNotes(false)}>Open complaints</Link>
        </div>
      ) : null}
    </header>
  );
}
