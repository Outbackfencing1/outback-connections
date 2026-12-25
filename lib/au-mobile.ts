// lib/au-mobile.ts
// Australian mobile numbers, as farmers type them. Pure, importable anywhere
// (the no-login job forms check on the server; tests run it directly).
//
// Accepted: 04xx xxx xxx in any spacing or punctuation, and the
// international forms +61 4xx xxx xxx / 61 4xx xxx xxx / +61 (0)4xx ...
// Rejected: landlines (02/03/07/08), 1300/1800, short or long numbers,
// letters. Stored as "0412 345 678" (how people read it out); the E.164 form
// is for tel: and sms: links.

export type AuMobile = {
  /** "0412 345 678" */
  display: string;
  /** "+61412345678" */
  e164: string;
  /** "0412345678": the comparison key (see phoneKey). */
  national: string;
};

export const AU_MOBILE_ERROR =
  "Enter an Australian mobile number, like 0412 345 678.";

export function parseAuMobile(input: unknown): AuMobile | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw || raw.length > 30) return null;
  // Only digits, spaces, and the punctuation people actually use.
  if (!/^[0-9+()\-.\s]+$/.test(raw)) return null;
  // A "+" is only allowed at the very start.
  if (raw.indexOf("+") > 0) return null;

  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+") || digits.startsWith("61")) {
    if (!digits.startsWith("61")) return null; // +44..., +1... etc.
    digits = digits.slice(2);
    // "+61 (0)4..." or "610412...": drop the trunk 0 people sometimes keep.
    if (digits.startsWith("0")) digits = digits.slice(1);
    digits = `0${digits}`;
  }
  if (!/^04\d{8}$/.test(digits)) return null;

  const national = digits;
  return {
    national,
    display: `${national.slice(0, 4)} ${national.slice(4, 7)} ${national.slice(7)}`,
    e164: `+61${national.slice(1)}`,
  };
}

/**
 * Digits-only comparison key for ANY Australian phone number (mobile or
 * landline): "+61 2 6365 2247", "(02) 6365 2247" and "0263652247" all give
 * "0263652247". Null when there aren't enough digits to mean anything.
 * Mirrors public.phone_key() in the database (see the migration that adds
 * it); keep the two in step.
 */
export function phoneKey(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let d = input.replace(/\D/g, "");
  if (d.startsWith("0061")) d = d.slice(2); // international dialling prefix
  if (d.startsWith("61") && d.length >= 11) d = `0${d.slice(2)}`;
  if (d.startsWith("00")) d = d.slice(1); // "+61 (0)2 ...": the kept trunk 0 becomes "00..."
  // Australian numbers are 10 digits with the leading 0. 13xx/1300/1800 are
  // business lines and stay in the key; the database duplicate-phone guard
  // (contractor_phone_guard migration) ignores them, because franchises share them.
  if (d.length < 6 || d.length > 12) return null;
  return d;
}

export type AuLandline = { display: string; e164: string; national: string };

/**
 * A number a farmer can ring but not text: a landline, or a 1300, 1800 or 13
 * number. Null for a mobile and for anything we can't be sure of.
 */
export function parseAuLandline(input: unknown): AuLandline | null {
  if (typeof input !== "string" || input.length > 30 || !/^[0-9+()\-.\s]+$/.test(input.trim())) return null;
  const n = phoneKey(input);
  if (!n) return null;
  if (/^0[2378]\d{8}$/.test(n)) {
    return { national: n, display: `(${n.slice(0, 2)}) ${n.slice(2, 6)} ${n.slice(6)}`, e164: `+61${n.slice(1)}` };
  }
  if (/^1[38]00\d{6}$/.test(n)) return { national: n, display: `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`, e164: n };
  return null;
}
