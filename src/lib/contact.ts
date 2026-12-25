// A copy of server/src/lib/contact.ts, so the admin sees the same marks in a chat as chat monitoring. Change both (a server test compares them).
/** Nigerian phone numbers, emails and 10-digit (NUBAN) account numbers: how people try to take a job off Alihome. */
export const CONTACT = /(\+?234|\b0)[789][01]\d[\s.-]?\d{3}[\s.-]?\d{4}\b|\b\d{10}\b|[\w.+-]+@[\w-]+\.[\w.]+/;

/**
 * Why a chat message was flagged, shown to the admin. A word from the admin's own watch list is stored as
 * "watch:<word>". Nothing here blocks a message: it is delivered, and the admin decides.
 */
export const FLAG_REASONS = ["phone", "email", "bank", "pay_outside", "other_app", "link", "contact_ask", "evasion", "abuse", "review_deal"] as const;
export type FlagReason = (typeof FLAG_REASONS)[number];
/** These go to the admins at once: money leaving Alihome, a word spelled to get past the checks, abuse. */
export const SERIOUS: readonly FlagReason[] = ["bank", "pay_outside", "evasion", "abuse"];

/* ---------- reading the text the way a person would ---------- */

/** Letters from other alphabets that look or sound like Latin ones, and Latin letters with hooks (Hausa, Ewe, Igbo). */
const LOOKALIKE: Record<string, string> = {
  а: "a", в: "b", с: "c", е: "e", н: "h", і: "i", к: "k", м: "m", о: "o", р: "p", ѕ: "s", т: "t", х: "x", у: "y",
  α: "a", ε: "e", ι: "i", κ: "k", ο: "o", ρ: "p", τ: "t", υ: "u", ν: "v",
  ɓ: "b", ɗ: "d", ƙ: "k", ƴ: "y", ŋ: "n", ɛ: "e", ɔ: "o", ø: "o", đ: "d", ı: "i", ł: "l", ß: "ss", "’": "'", "‘": "'", "`": "'", "´": "'", "ʼ": "'",
};

/** Digits of any script (Arabic, N'Ko, Adlam, Devanagari…) as 0-9. Every script's digits sit in order, zero first. */
function asciiDigits(s: string) {
  return s.replace(/\p{Nd}/gu, (d) => {
    const cp = d.codePointAt(0)!;
    if (cp < 128) return d;
    let zero = cp;
    while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--;
    return String((cp - zero) % 10);
  });
}

/**
 * The same text in plain lower-case letters: no accents or tone marks (owó, kuɗi, espèces), no invisible characters,
 * no look-alike letters, and "caaaash" as "cash". Words are compared in this form, whatever language they are in.
 */
export function plain(text: string) {
  return asciiDigits(text.normalize("NFKC").replace(/[­​-‏⁠-⁤﻿]/g, ""))
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\x00-\x7F]/g, (c) => LOOKALIKE[c] ?? c)
    .replace(/([a-z])\1{2,}/g, (m, c: string) => (m === "www" ? m : c))
    .replace(/\b(e[- ]mail|o-pay|palm[- ]pay|whats? app|what'?s app)\b/g, (m) => m.replace(/[^a-z]/g, ""));
}

/** Words people hide from a filter. Spelled apart or with symbols ("c a s h", "c-a-sh", "c4$h") they count as hidden. */
const HIDDEN = ["cash", "kash", "bank", "account", "acct", "transfer", "whatsapp", "telegram", "instagram", "facebook", "number", "phone", "opay", "palmpay", "kuda", "aza", "direct", "outside", "commission", "email", "gmail"];
const LEET: Record<string, string> = { a: "a4@", b: "b8", e: "e3", g: "g9", i: "i1!|", l: "l1|", o: "o0", s: "s5$", t: "t7", z: "z2" };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const spreadCache = new Map<string, RegExp>();
/** Finds a word however it is spread out: letters repeated, swapped for look-alike symbols, or kept apart by up to three other characters. */
function spread(word: string) {
  let r = spreadCache.get(word);
  if (!r) {
    // Short words get no symbol swaps: "42a" is a flat number, not "aza".
    const letters = [...word].map((c) => `[${esc(word.length > 3 ? (LEET[c] ?? c) : c)}]+`);
    r = new RegExp(`(?<![a-z0-9])${letters.join("[^a-z0-9\\n]{0,3}")}(?![a-z0-9])`, "g");
    spreadCache.set(word, r);
  }
  r.lastIndex = 0;
  return r;
}
/**
 * Puts hidden words back together. Counts as hiding when a symbol stands in for a letter, when the letters are kept
 * apart in two or more places, or in one place by a joining mark ("ca-sh", "ca*sh"). One plain space between two
 * halves is a typing slip, and a full stop is the end of a sentence ("o. Pay me now").
 */
function unhide(p: string, words: readonly string[]) {
  let hidden = false;
  let out = p;
  for (const w of words) {
    if (w.length < 3 || !/^[a-z]+$/.test(w)) continue;
    out = out.replace(spread(w), (m) => {
      if (m === w || !/[a-z]/.test(m)) return m;
      const gaps = m.match(/[^a-z0-9@$!|]+/g) ?? [];
      const swapped = /[0-9@$!|]/.test(m);
      if (swapped || gaps.length >= 2 || (gaps.length === 1 && /^[-_*~^+=#/\\]+$/.test(gaps[0]!))) hidden = true;
      // One gap: "ca sh" is put back together without calling it hiding; "o. Pay me" and "o pay" are left alone.
      else if (gaps.length && (gaps[0] !== " " || w === "opay" || w === "aza")) return m;
      return w;
    });
  }
  return { text: out, hidden };
}

/* ---------- what the rules look for ---------- */

const WORDS: Record<string, string> = { zero: "0", oh: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9" };
const NUMBER_WORD = /zero|oh|one|two|three|four|five|six|seven|eight|nine/g;
const BANK_NAMES = /\b(opay|palmpay|kuda|moniepoint|gt ?bank|gtb|access bank|zenith|first bank|uba|fcmb|sterling|wema|fidelity|union bank|polaris|stanbic|ecobank|providus|keystone|jaiz|globus|unity bank|fairmoney|carbon|paga)\b/;
const BANK_ASK = /\b(account (number|no\b|details|name)|acct|aza|nuban|sort code|iban|bank(ing)? details|akanti|akaunti|akauntu|asusun? banki|compte bancaire|conta bancaria|numero de compte)\b/;
const OTHER_APP = /\b(whats?app|watsapp|whatapp|wassap|wazzap|wa\.me|telegram|t\.me|instagram|insta|ig handle|my ig|on ig|facebook|fb|messenger|snapchat|tiktok|wechat|viber|skype|on signal|signal app|linkedin|twitter|discord)\b|(^|\s)@[a-z0-9_.]{3,}/;

/** A sentence that goes on to say "in the app" is about paying the right way ("pay by transfer in the app"). */
const IN_APP = /^\W*(to you\s+|for it\s+|it\s+)?(here\b|(in|on|through|via|inside|using|with)\s+(the\s+|this\s+)?(alihome|app|platform)\b)/;
/**
 * Money outside Alihome. English and Nigerian Pidgin first, then the same ideas in other languages spoken in Africa.
 * `soft` rules are dropped when the sentence goes on to say it happens in the app.
 */
const PAY_OUTSIDE: { r: RegExp; soft?: boolean }[] = [
  { r: /\b(cash|kash|pos|p\.o\.s|mobile money|momo|m-?pesa|orange money|airtel money|cash ?app|paypal|zelle|western union|bitcoin|btc|usdt|crypto)\b/ },
  { r: /\b(bank|direct|do|make|by|via|through) transfers?\b/, soft: true },
  { r: /\b(pay|paid|give|collect|payment|money|cash)\b[^.!?\n]{0,25}\b(in|for|by) hand\b|\bhand to hand\b/ },
  { r: /\b(pay|paid|send|transfer|give|payment|money)\b[^.!?\n]{0,30}\b(to|into|in|inside|for) my (account|acct|bank|aza|number|wallet)\b/ },
  { r: /\b(pay|paid|transfer|payment|deal|settle|sort|book|arrange)\b[^.!?\n]{0,25}\b(directly|direct|privately|offline)\b/, soft: true },
  { r: /\b(pay|paid|transfer|payment|deal|settle|sort|book|arrange|do (it|am)|meet)\b[^.!?\n]{0,25}\b(outside|off app|off the app|off platform)\b/ },
  { r: /\b(outside|off|avoid|bypass|skip|leave|forget|ignore|dodge|comot for|no use|without)\s+(of\s+)?(the\s+|this\s+)?(app|alihome|platform)\b/ },
  { r: /\b(avoid|save|dodge|skip|without|no)\s+(the\s+|their\s+|alihome'?s?\s+)?commission\b|\b(avoid|dodge|skip|save)\s+(the\s+|their\s+)?(service fee|platform fee|fees?)\b/ },
  { r: /\b(cheaper|discount|lower price|reduce)\b[^.!?\n]{0,30}\b(direct|directly|outside|privately|offline)\b/ },
  { r: /\bcancel\b[^.!?\n]{0,25}\b(booking|order|request|job)\b[^.!?\n]{0,40}\b(and|then|so)\b[^.!?\n]{0,30}\b(pay me|call me|deal|i will do it|i'?ll do it|we do it|come anyway|still come)\b/ },
  { r: /\b((just|keep it|stays?) between (us|you and me)|our secret|don'?t tell (alihome|them|admin)|nobody (will|go) know|they won'?t know|admin won'?t (know|see))\b/ },
  { r: /\b(direct|private|side|personal) (deal|arrangement|payment|booking)\b/, soft: true },
  { r: /\bpay\s+me\b[^.!?\n]{0,20}\b(deposit|advance|upfront|half)\b/, soft: true },
  // Yoruba, Igbo, Hausa
  { r: /\b(owo l'?owo|sanwo l'?owo|san taara|ego n'?aka|tsabar kudi|kudi a hannu|biya[^.!?\n]{0,15}(a hannu|kai tsaye))\b/ },
  // Swahili, French, Portuguese, Afrikaans, Zulu, Somali
  { r: /\b(taslimu|pesa mkononi|nje ya (app|mfumo)|especes|en liquide|argent liquide|en main propre|de la main a la main|hors (de )?l'?appli(cation)?|en dehors de (l'?appli(cation)?|la plateforme|alihome)|virement direct|dinheiro vivo|em maos|em especie|por fora|fora do (app|aplicativo)|kontant|ukheshi|lacag caddaan)\b/ },
  // Arabic, Amharic
  { r: /كاش|نقدا|نقدي|خارج التطبيق|ጥሬ ገንዘብ|በእጅ/ },
];
/** "I can't accept cash", "never pay outside Alihome": saying no to it, right before the words. */
const REFUSED = /\b(?:can'?t|cannot|can not|won'?t|will not|don'?t|do not|never|not allowed to|shouldn'?t|must not|mustn'?t)\s+(?:ever\s+|even\s+|really\s+)?(?:(?:accept|take|collect|pay|do|use|allow|send|make|request|ask for)\b([^.,;:!?\n]{0,22}))?$|\bno\s+$/;
const NOT_A_REFUSAL = /\b(pay|send|transfer|give|use|but|so|just|rather|instead|worry|need)\b/;
/** "…asks for cash, don't pay", "cash is not allowed": saying no to it after the words. Not "don't pay in the app". */
const REFUSED_AFTER = /\b(don'?t|do not|never)\s+(pay|accept|agree)\b(?!\s+(in|on|through|via|with|inside|using|to|for|alihome|the app|them|online|here)\b)|\b(not|isn'?t|aren'?t|never)\s+(allowed|protected|permitted|possible|accepted)\b/;

const NOT_THAT_NUMBER = "(?<!\\b(house|flat|booking|order|room|plot|block|street|reference|ref|gate|invoice|quote|job)\\s)";
const CONTACT_ASK: RegExp[] = [
  /\b(call|ring|phone|text|sms|flash|beep|buzz|dm|inbox|ping)\s+(me|us)\b(?!\s+(through|in|on|via|inside|using|with)\s+(the\s+|this\s+)?(app|alihome)|\s+here\b)/,
  /\b(reach|contact|message|msg|chat)\s+(me|us)\s+(on|at|via|through)\b(?!\s+(alihome|here|the app|this app))/,
  /\b(my|your|ur)\s+(phone\s+|mobile\s+|whatsapp\s+)?(number|digits|line|contact|cell)\b/,
  new RegExp(`\\b(drop|send|share|give|what'?s|whats)\\b[^.!?\\n]{0,15}${NOT_THAT_NUMBER}\\b(number|digits|contact|line|handle)\\b`),
  /\b(phone|mobile|cell|tel)\s*(number|no\b|#|:)/,
  // Yoruba, Igbo, Hausa, Swahili, French, Portuguese, Afrikaans, Zulu, Somali
  /\b(pe mi|nomba|kpoo m|kira ni|lamba ta|lambar|nipigie|namba yangu|namba yako|appelle[- ]moi|appelez[- ]moi|(mon|ton|votre) numero|me liga|liga[- ]me|(meu|seu) numero|bel my|my nommer|ngishayele|inombolo|i soo wac|lambarkayga)\b/,
  /اتصل بي|كلمني|رقمي|رقم هاتف|ደውልልኝ|ስልክ ቁጥር/,
];

/** Insults at the other person, threats, and sexual talk. English, Pidgin, Yoruba, Hausa, Igbo. */
const ABUSE: RegExp[] = [
  /\b(fool|foolish|idiot|stupid|bastard|bitch|fuck (you|u|off)|asshole|dumbass|moron|scammer|fraudster|thief|mumu|olodo|werey|ashawo|oloshi|oloriburuku|barawo|shege|dan iska|banza|onye oshi|anuofia|onye ara)\b/,
  /\b(thunder fire you|god punish you|useless (man|woman|person|girl|boy|cleaner|customer|human))\b/,
  /\b(kill|beat|slap|destroy|hurt) you\b|\bi (will|go) deal with you\b|\byou will regret\b|\bi know where you (live|stay)\b|\bwatch your back\b|\bi will find you\b/,
  /\b(send nudes|nudes|sexy|sleep with (me|you)|come to my bed|kiss you)\b/,
];

const REVIEW = /\b((5|five)[\s-]?stars?|(good|great|positive|nice|bad|negative) review|rate me (well|high|5|five)|(1|one)[\s-]?star)\b/;
const REVIEW_DEAL = /\b(discount|free|refund|money|pay|give you|reduce|or else|if you|i will|i'll|unless)\b/;
const REVIEW_CHANGE = /\b(remove|delete|change|edit)\b[^.!?\n]{0,15}\breview\b/;

const NG_PHONE = /(\+?234|\b0)[789][01]\d[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const NG_SPREAD = /(?<!\d)(?:\+?2[\s.,_*-]*3[\s.,_*-]*4|0)[\s.,_*-]*[789](?:[\s.,_*-]*\d){9}(?!\d)/;
/** Number words as digits ("oh eight zero…", "0803-four12-7790"), and a letter o standing in for a zero. */
const spelled = (s: string) => s.replace(NUMBER_WORD, (w) => WORDS[w]!).replace(/(?<=[\d\s.,-])o(?=[\s.,-]*\d)|^o(?=[\s.,-]*\d)/g, "0");
/** Phone numbers with the digits spaced out or spelled in words ("o eight zero three…", "0 8 0 3 4 1 2 …"). */
function hiddenPhone(text: string) {
  return NG_SPREAD.test(spelled(text.toLowerCase()));
}
/** Prices and booking numbers are not phone numbers. */
const noPrices = (p: string) =>
  p
    .replace(/(₦|\bngn|\bn|#|\$)\s?\d[\d,]*(\.\d+)?/g, " ")
    .replace(/\b\d{1,3}(,\d{3})+(\.\d+)?\b/g, " ")
    .replace(/\bah-[a-z]{2}-\d+\b/g, " ");
/** Any other long number (nine digits or more, however it is spaced): a phone number from somewhere. Ten in a row are an account number. */
const longNumber = (s: string) => (s.match(/\d(?:[\s.,_*()+-]{0,2}\d){8,}/g) ?? []).some((m) => !/^\d{10}$/.test(m));

/** Everything found in one message: the reasons, and which of the admin's watch words are in it. */
export function scan(text: string, watch: readonly string[] = []): { reasons: FlagReason[]; words: string[] } {
  if (!text) return { reasons: [], words: [] };
  const out = new Set<FlagReason>();
  const p = plain(text);
  const listed = [...new Set(watch.map((w) => plain(w).trim()).filter((w) => w.length >= 2))];
  const { text: u, hidden } = unhide(p, [...HIDDEN, ...listed]);
  if (hidden) out.add("evasion");

  const bare = noPrices(p);
  const openly = NG_PHONE.test(p) || NG_SPREAD.test(p) || longNumber(bare);
  if (openly || hiddenPhone(p) || longNumber(spelled(bare))) out.add("phone");
  // A number spelled in words, or typed one digit at a time, is written that way to get past a filter.
  if ((out.has("phone") && !openly) || /(?<!\d)(?:\d[\s.,_*-]+){7,}\d(?!\d)/.test(bare)) out.add("evasion");
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(p) || /\b[\w.+-]+\s*(\(at\)|\[at\])\s*[\w-]+/.test(p) || /\b(gmail|yahoo ?mail|hotmail|outlook|icloud)\b/.test(u)) out.add("email");
  // Ten digits on their own are an account number; a bank's name counts only next to a long number.
  if (/(?<!\d)\d{10}(?!\d)/.test(p) || BANK_ASK.test(u) || (BANK_NAMES.test(u) && /\d{6,}/.test(p))) out.add("bank");
  for (const s of u.split(/(?<=[.!?\n])\s*/)) {
    for (const { r, soft } of PAY_OUTSIDE) {
      const m = r.exec(s);
      if (!m) continue;
      const after = s.slice(m.index + m[0].length);
      if (soft && IN_APP.test(after)) continue;
      const no = REFUSED.exec(s.slice(0, m.index));
      if ((no && !NOT_A_REFUSAL.test(no[1] ?? "")) || REFUSED_AFTER.test(after)) continue;
      out.add("pay_outside");
      break;
    }
  }
  if (OTHER_APP.test(u)) out.add("other_app");
  const links = [...(u.match(/\bhttps?:\/\/\S+/g) ?? []), ...(u.match(/(?<![@\w.-])(?:www\.)?[a-z0-9-]{2,}\.(?:com|ng|net|org|link|ly|io|xyz|info|africa|co\.[a-z]{2})\b/g) ?? [])];
  if (links.some((l) => !/^(https?:\/\/)?(www\.)?alihome\.ng\b/.test(l))) out.add("link");
  if (CONTACT_ASK.some((r) => r.test(u))) out.add("contact_ask");
  if (ABUSE.some((r) => r.test(u))) out.add("abuse");
  if ((REVIEW.test(u) && REVIEW_DEAL.test(u)) || REVIEW_CHANGE.test(u)) out.add("review_deal");

  const words = listed.filter((w) => (/^[a-z0-9 ]+$/.test(w) ? new RegExp(`(?<![a-z0-9])${esc(w)}(?![a-z0-9])`).test(u) : u.includes(w)));
  return { reasons: FLAG_REASONS.filter((r) => out.has(r)), words };
}

/** Everything in a message that breaks the stay-in-Alihome rules. Empty: nothing to see. */
export function inspect(text: string): FlagReason[] {
  return scan(text).reasons;
}

/** A number sent in pieces ("0803", "412", "7790"): the digit-only messages just before this one, oldest first. */
export function splitPhone(parts: string[]) {
  return parts.length > 1 && parts.every((p) => /^[\d\s.,+-]{1,14}$/.test(p)) && hiddenPhone(parts.join(""));
}
