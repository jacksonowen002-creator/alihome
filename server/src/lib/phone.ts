/**
 * Normalises a Nigerian mobile number to E.164 (+234XXXXXXXXXX).
 * Accepts 08034127790, 8034127790, 2348034127790 and +234 803 412 7790. Returns null for anything else.
 */
export function normalizeNgPhone(input: string): string | null {
  const digits = input.replace(/[\s\-()]/g, "").replace(/^\+/, "");
  let local: string;
  if (/^234\d{10}$/.test(digits)) local = digits.slice(3);
  else if (/^0\d{10}$/.test(digits)) local = digits.slice(1);
  else if (/^\d{10}$/.test(digits)) local = digits;
  else return null;
  // Nigerian mobile numbers start with 7, 8 or 9 after the trunk prefix.
  if (!/^[789][01]\d{8}$/.test(local)) return null;
  return `+234${local}`;
}

/** +2348034127790 → +234 803 ••• 7790, for logs and messages. */
export const maskPhone = (e164: string) => `${e164.slice(0, 4)} ${e164.slice(4, 7)} ••• ${e164.slice(-4)}`;
