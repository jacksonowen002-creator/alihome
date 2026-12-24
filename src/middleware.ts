import { NextResponse, type NextRequest } from "next/server";
import { LIVE } from "@/lib/mode";
import { HINT_COOKIE } from "@/lib/session-hint";

/**
 * Sends people to the right page before anything is drawn: signed-out visitors opening an account, provider or admin
 * page go straight to that app's sign-in (and come back afterwards), and a signed-in provider opening the home page
 * or a customer's page (bookings, quote form, checkout) goes to their dashboard: the two accounts are separate, and a
 * provider books nothing. Without it the page first loads empty and then jumps.
 *
 * This is routing, not protection. It reads the hint cookie the site writes about who is signed in; the data itself is
 * guarded by the API on every request. A browser that has never written the hint is left to the pages' own checks, so
 * nothing changes for a first visit or with cookies switched off.
 */
const CUSTOMER_ONLY = /^\/(account|bookings|checkout|messages|notifications|quote|help)(\/|$)/;
const PROVIDER_PUBLIC = /^\/provider\/(login|join|verification)(\/|$)/;

export function middleware(req: NextRequest) {
  if (!LIVE) return NextResponse.next();
  const who = req.cookies.get(HINT_COOKIE)?.value;
  if (who === undefined || !/^(-|[cpa]{1,3})$/.test(who)) return NextResponse.next();

  const { pathname, search } = req.nextUrl;
  const to = (path: string, next?: string) => {
    const url = req.nextUrl.clone();
    url.pathname = path;
    url.search = next ? (next.startsWith("?") ? next : `?next=${encodeURIComponent(next)}`) : "";
    const res = NextResponse.redirect(url);
    // Depends on who is asking: never kept by a shared cache.
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  };

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (pathname !== "/admin/login" && !who.includes("a")) return to("/admin/login", pathname);
  } else if (pathname === "/provider" || pathname.startsWith("/provider/")) {
    if (!PROVIDER_PUBLIC.test(pathname) && !who.includes("p")) return to("/provider/login", pathname + search);
  } else if (CUSTOMER_ONLY.test(pathname)) {
    // The dashboard says why they landed there.
    if (!who.includes("c")) return who.includes("p") ? to("/provider", "?notice=customer") : to("/welcome", pathname + search);
  } else if (pathname === "/" && who === "p") {
    return to("/provider");
  }
  return NextResponse.next();
}

export const config = {
  // Pages only: not the API (forwarded as is), Next.js files, or anything with a file extension.
  matcher: ["/((?!v1/|realtime|docs|_next/|design/|brand/|fonts/|photos/|.*\\.[a-zA-Z0-9]+$).*)"],
};
