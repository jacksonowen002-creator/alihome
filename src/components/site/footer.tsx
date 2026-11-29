import { Logo } from "@/components/site/logo";
import Link from "next/link";

const columns = [
  {
    title: "Services",
    links: [
      ["/services", "Cleaning in Lagos"],
      ["/services/deep-home-cleaning", "Deep home cleaning"],
      ["/services/office-cleaning", "Office cleaning"],
      ["/services/ac-service", "AC service"],
    ],
  },
  {
    title: "Company",
    links: [
      ["/provider", "Work as a pro"],
      ["/#steps", "How Alihome works"],
      ["/welcome", "Log in"],
      ["/account", "Your account"],
    ],
  },
  {
    title: "Support",
    links: [
      ["/messages", "Message a pro"],
      ["/bookings", "Track a booking"],
      ["/admin", "Admin desk"],
      ["/account", "Account help"],
    ],
  },
] as const;

export function Footer() {
  return (
    <footer className="mt-16 bg-navy-900 text-white">
      <div className="mx-auto grid max-w-[1180px] gap-10 px-6 py-12 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo tone="white" />
          <p className="mt-4 max-w-xs text-sm leading-6 text-white/70">
            Vetted home pros across Lagos. The price is agreed before anyone arrives, and you pay when the work is done.
          </p>
        </div>
        {columns.map((column) => (
          <div key={column.title}>
            <p className="text-sm font-bold">{column.title}</p>
            <ul className="mt-3 space-y-2">
              {column.links.map(([href, label]) => (
                <li key={label}>
                  <Link href={href} className="text-sm text-white/70 hover:text-white">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-[1180px] flex-col gap-2 px-6 py-4 text-xs text-white/50 sm:flex-row sm:justify-between">
          <p>© 2026 Alihome. Lagos, Nigeria.</p>
          <p>Prices in naira. Commission on settled jobs is 10%.</p>
        </div>
      </div>
    </footer>
  );
}
