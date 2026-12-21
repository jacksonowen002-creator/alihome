// A copy of server/src/lib/contact.ts, so the admin sees the same marks in a chat as chat monitoring. Change both (a server test compares them).
/** Nigerian phone numbers, emails and 10-digit (NUBAN) account numbers: how people try to take a job off Alihome. */
export const CONTACT = /(\+?234|\b0)[789][01]\d[\s.-]?\d{3}[\s.-]?\d{4}\b|\b\d{10}\b|[\w.+-]+@[\w-]+\.[\w.]+/;

/** Why a chat message was flagged, shown to the admin. */
export const FLAG_REASONS = ["phone", "email", "bank", "pay_outside", "other_app", "link"] as const;
export type FlagReason = (typeof FLAG_REASONS)[number];
/** These point at money leaving Alihome, not only at a phone number. */
export const SERIOUS: readonly FlagReason[] = ["bank", "pay_outside"];

const WORDS: Record<string, string> = { zero: "0", oh: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9" };
const BANKS = /\b(opay|palmpay|kuda|moniepoint|gt ?bank|access bank|zenith|first bank|uba|fcmb|sterling|wema|fidelity|union bank|polaris|stanbic|account (number|no\b|details)|acct|aza)\b/i;
const OTHER_APP = /\b(whats ?app|watsapp|telegram|wa\.me|t\.me|instagram|insta dm|facebook messenger|snapchat)\b/i;
const PAY_OUTSIDE = [
  /\b(pay|paid|send|transfer|give)\b[^.!?\n]{0,30}\b(in cash|by cash|with cash|me cash|cash in hand|to my (account|bank)|into my (account|bank))\b/i,
  /\b(pay|paid|transfer|payment)\b[^.!?\n]{0,20}\b(directly|direct|outside)\b/i,
  /\b(outside|off|without|avoid|bypass|skip)\s+(of\s+)?(the\s+)?(app|alihome|platform|site)\b/i,
  /\b(cash|direct (payment|transfer))\s+(only|is (better|fine|ok|okay|cheaper))\b/i,
  /\b(cheaper|discount|less|lower price)\b[^.!?\n]{0,30}\b(cash|direct|outside)\b/i,
];
/** "I can't accept cash", "never pay outside Alihome": the opposite of asking for it. */
const REFUSAL = /\b(can't|cannot|can not|can’t|don't|don’t|do not|never|won't|won’t|not allowed|no cash|shouldn't|must not)\b/i;

/** Phone numbers with the digits spaced out or spelled in words ("o eight zero three…", "0 8 0 3 4 1 2 …"). */
function hiddenPhone(text: string) {
  const s = text
    .toLowerCase()
    .replace(/\b(zero|oh|one|two|three|four|five|six|seven|eight|nine)\b/g, (w) => WORDS[w]!)
    .replace(/(?<=[\d\s.,-])o(?=[\s.,-]*\d)|^o(?=[\s.,-]*\d)/g, "0");
  return /(?<!\d)(?:\+?2[\s.,_*-]*3[\s.,_*-]*4|0)[\s.,_*-]*[789](?:[\s.,_*-]*\d){9}(?!\d)/.test(s);
}

/** Everything in a message that breaks the stay-in-Alihome rule. Empty: nothing to see. */
export function inspect(text: string): FlagReason[] {
  const out = new Set<FlagReason>();
  if (!text) return [];
  if (hiddenPhone(text) || /(\+?234|\b0)[789][01]\d[\s.-]?\d{3}[\s.-]?\d{4}\b/.test(text)) out.add("phone");
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(text) || /\b[\w.+-]+\s*(\(at\)|\[at\])\s*[\w-]+/i.test(text)) out.add("email");
  // Ten digits on their own are an account number; a bank's name counts only next to a long number or "account".
  if (/(?<!\d)\d{10}(?!\d)/.test(text) || (BANKS.test(text) && /\d{6,}/.test(text))) out.add("bank");
  if (text.split(/(?<=[.!?\n])\s*/).some((s) => PAY_OUTSIDE.some((r) => r.test(s)) && !REFUSAL.test(s))) out.add("pay_outside");
  if (OTHER_APP.test(text)) out.add("other_app");
  if (/\bhttps?:\/\/(?!(www\.)?alihome\.ng\b)\S+/i.test(text)) out.add("link");
  return FLAG_REASONS.filter((r) => out.has(r));
}

/** A number sent in pieces ("0803", "412", "7790"): the digit-only messages just before this one, oldest first. */
export function splitPhone(parts: string[]) {
  return parts.length > 1 && parts.every((p) => /^[\d\s.,+-]{1,14}$/.test(p)) && hiddenPhone(parts.join(""));
}
