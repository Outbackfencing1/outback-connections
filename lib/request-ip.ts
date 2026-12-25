// lib/request-ip.ts
// The caller's IP for the no-account post's per-IP limit and consent record
// (guest_post_contacts.consent_ip, a Postgres inet column). Anything that
// isn't a plain IPv4/IPv6 address is dropped: an invalid value would make
// the private insert fail and lose the farmer's post. A dropped IP only
// skips the per-IP limit; the per-mobile limit and Turnstile still apply.
import "server-only";
import { isIP } from "node:net";

/** A value Postgres inet accepts, or null. Node accepts zone ids ("fe80::1%eth0"); inet doesn't. */
export function inetSafeIp(raw: string | null | undefined): string | null {
  const ip = (raw ?? "").trim();
  if (!ip || ip.includes("%")) return null;
  return isIP(ip) !== 0 ? ip : null;
}

/** First hop of x-forwarded-for, else x-real-ip; Vercel sets both. */
export function clientIpFromHeaders(h: { get(name: string): string | null }): string | null {
  const xff = h.get("x-forwarded-for");
  return inetSafeIp((xff ? xff.split(",")[0]?.trim() : null) || h.get("x-real-ip"));
}
