// lib/short-token.ts
// Random 12-character private links (/j/...). Short, because they sit inside a
// text message. 62^12 combinations: not guessable.
import "server-only";
import { randomInt } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export function newShortToken(length = 12): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

export const isShortToken = (v: string): boolean => /^[A-Za-z0-9]{12}$/.test(v);
