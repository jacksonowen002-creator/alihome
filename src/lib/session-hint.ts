/**
 * A small first-party cookie saying which apps this browser is signed in to: "c" customer, "p" provider, "a" admin,
 * or "-" for none. It is a hint for page routing only (the middleware sends people to the right page before anything
 * is drawn, and the navbar doesn't flash the wrong buttons). It grants nothing: every request for data is checked by
 * the API against the real session, so editing the cookie only changes which page opens first.
 */
export const HINT_COOKIE = "ah_who";

export function hintFor(s: { signedIn: boolean; providerSignedIn: boolean; adminSignedIn: boolean }) {
  return `${s.signedIn ? "c" : ""}${s.providerSignedIn ? "p" : ""}${s.adminSignedIn ? "a" : ""}` || "-";
}

/** Browser only. */
export function writeHint(value: string) {
  if (typeof document === "undefined") return;
  if (document.cookie.split("; ").includes(`${HINT_COOKIE}=${value}`)) return;
  document.cookie = `${HINT_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
}
