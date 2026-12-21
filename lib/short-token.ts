// lib/short-token.ts
// Random 12-character links for texts (/j/... and /s/...). Short, because every
// character in a text costs money. 62^12 combinations: not guessable.
import "server-only";
import { createHmac, randomInt } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export function newShortToken(length = 12): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

export const isShortToken = (v: string): boolean => /^[A-Za-z0-9]{12}$/.test(v);

export const newCode = (): string => String(randomInt(1_000_000)).padStart(6, "0");

/**
 * What we store instead of the code. Keyed and tied to one job, so a copy of
 * the table doesn't give the codes away. Null when the key isn't set.
 */
export function hashCode(jobId: string, code: string): string | null {
  const secret = process.env.URL_SIGNING_SECRET;
  if (!secret) return null;
  return createHmac("sha256", secret).update(`fencing-job:${jobId}:${code}`).digest("hex");
}
