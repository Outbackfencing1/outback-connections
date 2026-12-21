// lib/sms-policy.ts
// Who may be texted, and the exact words. Pure, so tests cover every rule.
//
// Sending is OFF unless SMS_MODE is exactly "test", and even then a text only
// goes to a number listed in SMS_TEST_NUMBERS. There is deliberately no "live"
// setting: turning texts on for real people is a separate, later change that
// Josh signs off. Any other value of SMS_MODE, including "live", means off.
import { parseAuMobile } from "@/lib/au-mobile";
import { skillLabel } from "@/lib/fencers";
import { townFor } from "@/lib/postcode-coords";

type Env = Record<string, string | undefined>;

export type SmsMode = "off" | "test";
export type SmsKind = "code" | "job_to_fencer" | "followup";
export type SmsStatus = "off" | "blocked_not_test" | "blocked_cap" | "sent" | "failed";

/** Texts in any 24 hours, across the whole site. A runaway loop stops here. */
export const DAILY_CAP = 60;

export function smsMode(env: Env = process.env): SmsMode {
  // A preview can share production's settings; it must never text anyone.
  if (env.VERCEL_ENV === "preview") return "off";
  return env.SMS_MODE === "test" ? "test" : "off";
}

/** SMS_TEST_NUMBERS as +614... numbers. Anything that isn't a mobile is dropped. */
export function testNumbers(env: Env = process.env): Set<string> {
  const out = new Set<string>();
  for (const part of (env.SMS_TEST_NUMBERS ?? "").split(/[,;\n]/)) {
    const m = parseAuMobile(part);
    if (m) out.add(m.e164);
  }
  return out;
}

export function mayText(
  to: string,
  sentInLastDay: number,
  env: Env = process.env
): "send" | "off" | "blocked_not_test" | "blocked_cap" {
  if (smsMode(env) !== "test") return "off";
  const m = parseAuMobile(to);
  if (!m || !testNumbers(env).has(m.e164)) return "blocked_not_test";
  if (sentInLastDay >= DAILY_CAP) return "blocked_cap";
  return "send";
}

/**
 * Plain characters only. One emoji or curly quote switches a text to a
 * different encoding, which more than halves its length and doubles the cost.
 */
export function plainText(s: string): string {
  return s
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function codeText(code: string): string {
  return `Outback Connections: your code is ${code}. It works for 10 minutes. We will never ring you and ask for it.`;
}

export const maskCode = (body: string): string => body.replace(/\b\d{6}\b/g, "******");

export function jobToFencerText(a: {
  skill: string | null;
  details: string | null;
  postcode: string;
  distanceKm: number;
  farmerMobile: string;
  reference: string;
  stopUrl: string;
}): string {
  const town = townFor(a.postcode);
  const where = town ? `${town} ${a.postcode}` : a.postcode;
  const away = a.distanceKm < 10 ? "close to you" : `about ${Math.round(a.distanceKm / 5) * 5} km from you`;
  const words = plainText(a.details ?? "");
  const said = words ? ` They said: "${words.length > 140 ? `${words.slice(0, 137).trimEnd()}...` : words}"` : "";
  const mobile = parseAuMobile(a.farmerMobile)?.display ?? a.farmerMobile;
  return plainText(
    `Outback Connections: fencing job near ${where}, ${away}. ${a.skill ? skillLabel(a.skill) : "Not sure what fence yet"}.${said} Ring the farmer: ${mobile}. Ref ${a.reference}. Stop these texts: ${a.stopUrl}`
  );
}

export function followupText(a: { reference: string; url: string }): string {
  return plainText(
    `Outback Connections: did your fencing job get done? Tell us how many metres and what it cost. Takes a minute: ${a.url} (${a.reference}). This is the only follow-up we send.`
  );
}
