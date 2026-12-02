"use client";

import Link from "next/link";
import { Ic } from "@/components/design/ic";
import { useCategories } from "@/lib/live";

/** Category row on the landing page; live flags come from admin settings. */
export function LandingCategories() {
  const categories = useCategories();
  return (
    <ul style={{ display: "flex", gap: 16, listStyle: "none" }}>
      {categories.map((c) => {
        const card = (
          <>
            <div className={`tbox${c.live ? " a" : ""}`}>
              <Ic n={c.icon} s={26} c={c.live ? "#FFFFFF" : "#6B7A90"} />
            </div>
            <div className="tl" style={{ fontSize: 14, fontWeight: 600 }}>
              {c.name}
            </div>
            <span className={`tag ${c.live ? "t-live" : "t-soon"}`}>{c.live ? "Live now" : "Coming soon"}</span>
          </>
        );
        const style = { flex: 1, padding: "20px 12px", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 } as const;
        return (
          <li key={c.name} style={{ flex: 1, display: "flex" }}>
            {c.live ? (
              <Link href="/services" className="wcard shadow" style={style}>
                {card}
              </Link>
            ) : (
              <div className="wcard shadow" style={style} aria-disabled="true">
                {card}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
