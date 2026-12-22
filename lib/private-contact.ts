// Scraped phone/email live ONLY in listing_sources.raw_payload (AGENTS.md
// rule 2). These helpers read them back out for staff-only and server-only
// uses: forwarding an enquiry, and comparing a claimant's details to what we
// hold. Never pass the result to a public page or to a farmer, with one
// exception written into rule 2: a farmer who has posted a fencing job gets the
// mobile of the three fencers picked for it (lib/fencer-store.ts).
import { parseAuMobile, type AuMobile } from "@/lib/au-mobile";

const PHONE_KEYS = [
  "phone",
  "phone_1",
  "phone_number",
  "formatted_phone_number",
  "international_phone_number",
] as const;

const EMAIL_KEYS = ["email", "email_1"] as const;

export interface PrivateContact {
  phone: string | null;
  email: string | null;
}

function firstText(payload: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return null;
}

/** Reads the contact out of one listing_sources.raw_payload value. */
export function contactFromRawPayload(payload: unknown): PrivateContact {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { phone: null, email: null };
  }
  const record = payload as Record<string, unknown>;
  return {
    phone: firstText(record, PHONE_KEYS),
    email: firstText(record, EMAIL_KEYS),
  };
}

/** The first Australian mobile in any of the payloads. Landlines can't get a text. */
export function mobileFromRawPayloads(payloads: readonly unknown[]): AuMobile | null {
  for (const payload of payloads) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) continue;
    for (const key of PHONE_KEYS) {
      const mobile = parseAuMobile((payload as Record<string, unknown>)[key]);
      if (mobile) return mobile;
    }
  }
  return null;
}

/** Folds several payloads into one contact; the first non-empty value wins. */
export function contactFromRawPayloads(payloads: readonly unknown[]): PrivateContact {
  const out: PrivateContact = { phone: null, email: null };
  for (const payload of payloads) {
    const c = contactFromRawPayload(payload);
    out.phone = out.phone ?? c.phone;
    out.email = out.email ?? c.email;
    if (out.phone && out.email) break;
  }
  return out;
}
