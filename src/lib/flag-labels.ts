import { SERIOUS } from "@/lib/contact";

/** What the admin reads next to a flagged message. The keys are the reasons in lib/contact.ts. */
const LABEL: Record<string, string> = {
  phone: "Phone number", email: "Email", bank: "Bank account", pay_outside: "Paying outside Alihome", other_app: "Another app", link: "Link",
  contact_ask: "Asks for contact", evasion: "Hidden spelling", abuse: "Abuse or threat", review_deal: "Trading reviews", contact: "Contact details",
};
/** "watch:shop" is one of the admin's own watch words. */
export const flagLabel = (r: string) => (r.startsWith("watch:") ? `Watch word: ${r.slice(6)}` : (LABEL[r] ?? r));
/** Shown in red: money leaving Alihome, a word spelled to get past the checks, abuse. */
export const flagSerious = (r: string) => (SERIOUS as readonly string[]).includes(r);
