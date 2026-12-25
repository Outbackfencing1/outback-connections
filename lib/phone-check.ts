// lib/phone-check.ts
// Proves a mobile belongs to the person adding themselves: a 6-number code by
// text, typed back in. OFF unless PHONE_CHECK=on and the Twilio settings are
// there, because each text costs money. Never runs on a draft preview.
//
// Nobody can use it to pester a number or run up the bill: one a minute and
// three a day to a mobile, five a day from a connection, 100 a day all up, five
// tries at a code, and it dies after ten minutes.
import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuMobile } from "@/lib/au-mobile";
import { isPracticeMode } from "@/lib/practice-mode";

type Env = Record<string, string | undefined>;

export const MINUTES = 10;
export const TRIES = 5;
export const CAPS = { mobileDay: 3, ipDay: 5, everyoneDay: 100, gapSeconds: 60 } as const;

export function phoneCheckOn(env: Env = process.env): boolean {
  return !isPracticeMode(env) && env.PHONE_CHECK === "on" && !!env.TWILIO_ACCOUNT_SID && !!env.TWILIO_AUTH_TOKEN && !!env.TWILIO_FROM;
}

export const hashCode = (listingId: string, code: string): string => createHash("sha256").update(`${listingId}:${code}`).digest("hex");

const TROUBLE = "We couldn't send a code just now. We'll have a look at your page ourselves instead.";
type Done = { ok: true } | { ok: false; error: string };
const no = (error: string): Done => ({ ok: false, error });
const ago = (seconds: number): string => new Date(Date.now() - seconds * 1000).toISOString();

async function sendText(to: string, body: string): Promise<boolean> {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: key, TWILIO_FROM: from } = process.env;
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { authorization: `Basic ${Buffer.from(`${sid}:${key}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ To: to, From: from!, Body: body }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error("[phone-check] text refused:", res.status);
    return res.ok;
  } catch (e) {
    console.error("[phone-check] text failed:", e instanceof Error ? e.message : e);
    return false;
  }
}

export async function sendCode(admin: SupabaseClient, listingId: string, mobile: AuMobile, ip: string | null): Promise<Done> {
  if (!phoneCheckOn()) return no(TROUBLE);
  const day = ago(86_400);
  const count = (since: string) => admin.from("phone_checks").select("id", { count: "exact", head: true }).gte("created_at", since);
  const [justNow, mobileToday, ipToday, everyone] = await Promise.all([
    count(ago(CAPS.gapSeconds)).eq("mobile", mobile.e164),
    count(day).eq("mobile", mobile.e164),
    ip ? count(day).eq("created_ip", ip) : Promise.resolve({ count: 0, error: null }),
    count(day),
  ]);
  // If we can't count, we don't spend.
  if (justNow.error || mobileToday.error || ipToday.error || everyone.error) return no(TROUBLE);
  if ((justNow.count ?? 0) > 0) return no("We just sent one. Give it a minute.");
  if ((mobileToday.count ?? 0) >= CAPS.mobileDay || (ipToday.count ?? 0) >= CAPS.ipDay || (everyone.count ?? 0) >= CAPS.everyoneDay) return no(TROUBLE);

  const code = String(randomInt(1_000_000)).padStart(6, "0");
  // Saved first, so a text can never go uncounted.
  const { error } = await admin.from("phone_checks").insert({
    listing_id: listingId,
    mobile: mobile.e164,
    code_hash: hashCode(listingId, code),
    created_ip: ip,
    expires_at: new Date(Date.now() + MINUTES * 60_000).toISOString(),
  });
  if (error) {
    console.error("[phone-check] not saved:", error.message);
    return no(TROUBLE);
  }
  const sent = await sendText(mobile.e164, `${code} is your Outback Connections code. It lasts ${MINUTES} minutes. Didn't ask for it? Ignore this.`);
  return sent ? { ok: true } : no(TROUBLE);
}

/** Right code, right listing, right mobile, in time. */
export async function checkCode(admin: SupabaseClient, listingId: string, mobile: AuMobile, typed: string): Promise<Done> {
  const code = typed.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return no("It's six numbers.");
  const { data: row, error } = await admin
    .from("phone_checks")
    .select("id, code_hash, tries")
    .eq("listing_id", listingId)
    .eq("mobile", mobile.e164)
    .is("passed_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !row) return no("That code has run out. Get a new one.");
  if (row.tries >= TRIES) return no("Too many tries. Get a new code.");
  // Counted before it's compared, and only if nobody else used this try.
  const { data: counted } = await admin.from("phone_checks").update({ tries: row.tries + 1 }).eq("id", row.id).eq("tries", row.tries).select("id");
  if (!counted?.length) return no("Try that again.");
  if (!timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hashCode(listingId, code)))) return no("That's not the code. Check it and try again.");
  await admin.from("phone_checks").update({ passed_at: new Date().toISOString() }).eq("id", row.id);
  return { ok: true };
}
